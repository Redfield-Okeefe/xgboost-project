using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using System.Windows;
using System.Windows.Threading;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Path = System.IO.Path;
using Microsoft.Playwright;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace SalestraLab;

public partial class BrowserWindow : UserControl
{
    record Plan(string Name,string[] Steps,string File) {
        public string Key=>Path.GetFileName(File);
        public string Title=>Key switch{
            "01-jelajah.json"=>"Jelajah Salestra","02-horizon.json"=>"Prediksi XGBoost",
            "03-ui.json"=>"Antarmuka","04-mobile.json"=>"Tampilan ponsel",_=>Name};
        public string Summary=>Key switch{
            "01-jelajah.json"=>"Dari login hingga prediksi 7 hari","02-horizon.json"=>"Bandingkan 7, 14, dan 30 hari",
            "03-ui.json"=>"Periksa tampilan tanpa melatih model","04-mobile.json"=>"Uji di lebar 390 piksel",_=>"Skenario kustom"};
        public string Glyph=>Key switch{
            "02-horizon.json"=>"\uE9D2","03-ui.json"=>"\uE8A7","04-mobile.json"=>"\uE8EA",_=>"\uE7F8"};
    }
    readonly string root,profile,settings,results;
    readonly bool smoke;
    readonly LocalApi api=new();
    readonly DispatcherTimer debounce=new(){Interval=TimeSpan.FromSeconds(2)};
    readonly List<FileSystemWatcher> watchers=[];
    readonly List<string> history=[];
    IPlaywright? driver;
    IPage? page;
    CancellationTokenSource? cancel;
    string? project;
    bool closed,pending,busy,exploring;
    public bool Passed {get;private set;}
    string SmokeLog=>Path.Combine(Path.GetTempPath(),"salestra-browser.log");
    public BrowserWindow(string folder,bool verify)
    {
        root=folder;
        smoke=verify;
        profile=Path.Combine(root,"profiles",Guid.NewGuid().ToString("N"));
        settings=Path.Combine(root,"project.txt");
        results=Path.Combine(root,"browser");
        InitializeComponent();
        View.Visibility=Visibility.Hidden;
        debounce.Tick+=async (_,_)=>{
            debounce.Stop();
            if(Watch.IsChecked!=true || closed)return;
            if(busy || cancel!=null){pending=true;return;}
            await Execute();
        };
        Mode.SelectionChanged+=(_,_)=>ModeChanged();
        Address.TextChanged+=(_,_)=>{if(IsLoaded)Connected(false);};
        timer.Tick+=(_,_)=>Elapsed.Text=clock.Elapsed.ToString(@"mm\:ss");
    }

    void Log(string message)
    {
        if(closed)return;
        if(cancel!=null && !message.StartsWith("Lulus"))State.Text=message;
        var line=$"{DateTime.Now:HH:mm:ss}   {message}";
        history.Add(line);
        Events.AppendText(line+Environment.NewLine);
        Events.ScrollToEnd();
        if(smoke) File.AppendAllText(SmokeLog,line+Environment.NewLine);
    }
    void Fail(Exception ex)
    {
        problem=api.Error ?? ex.Message.Split('\n')[0];
        if(problem.Contains("ERR_CONNECTION") || problem.Contains("ERR_NAME_NOT")) {
            Connected(false);
            problem="Frontend belum terhubung. Jalankan npm run dev di folder frontend, lalu coba lagi.";
        }
        Log(problem);
        SetupMessage.Text=problem;
        if(Choose.IsVisible)Hint.Text=problem;
        if(smoke) File.AppendAllText(SmokeLog,ex+Environment.NewLine);
    }
    void Controls(bool enable)
    {
        Link.IsEnabled=Mode.IsEnabled=Address.IsEnabled=Run.IsEnabled=Scripts.IsEnabled=Folder.IsEnabled=Product.IsEnabled=enable;
        Stop.IsEnabled=!enable && cancel!=null;
        Run.IsEnabled=enable && Scripts.SelectedItem!=null && page!=null;
        ExploreNav.IsEnabled=ExploreTop.IsEnabled=enable && page!=null;
        foreach(var action in new[]{Gear,Change,ModelNav,PastNav,TestsNav}){
            action.IsHitTestVisible=action.Focusable=enable;
        }
        Arrows.IsEnabled=Desktop.IsEnabled=Phone.IsEnabled=enable;
        Expand.Visibility=exploring?Visibility.Collapsed:Visibility.Visible;
        Elapsed.Visibility=exploring?Visibility.Collapsed:Visibility.Visible;
        Stop.Visibility=Stop.IsEnabled?Visibility.Visible:Visibility.Collapsed;
        Again.Visibility=Return.Visibility=enable?Visibility.Visible:Visibility.Collapsed;
        Proof.IsEnabled=enable && latest!=null;
        MiniStop.Visibility=collapsed && Stop.IsEnabled?Visibility.Visible:Visibility.Collapsed;
    }
    static Plan Read(string file)
    {
        using var json=JsonDocument.Parse(File.ReadAllText(file));
        var name=json.RootElement.GetProperty("name").GetString();
        var steps=json.RootElement.GetProperty("steps").EnumerateArray().Select(x=>x.GetString()??"").ToArray();
        var actions=steps.Skip(steps.FirstOrDefault()=="mobile"?1:0).ToArray();
        if(string.IsNullOrWhiteSpace(name) || actions.FirstOrDefault()!="login" || actions.Length>24 ||
            actions.Skip(1).Contains("login") || actions.Any(x=>!BrowserBot.Actions.Contains(x)))
            throw new InvalidDataException("Skenario tidak valid. "+Path.GetFileName(file));
        return new(name,steps,file);
    }
    void Plans()
    {
        var selected=(Scripts.SelectedItem as Plan)?.File;
        var plans=new List<Plan>();
        foreach(var file in Directory.GetFiles(Path.Combine(AppContext.BaseDirectory,"scenarios"),"*.json").Order()) {
            try{plans.Add(Read(file));}catch(Exception e){Log(e.Message);}
        }
        Scripts.ItemsSource=plans;
        Scripts.SelectedItem=plans.FirstOrDefault(p=>p.File==selected)??plans.FirstOrDefault();
    }
    async void Start(object sender,RoutedEventArgs args)
    {
        if(started)return;
        started=true;
        Controls(false);
        busy=true;
        try {
            Directory.CreateDirectory(results);
            if(smoke)File.WriteAllText(SmokeLog,"");
            Plans();
            var path=smoke?Environment.CurrentDirectory:File.Exists(settings)?File.ReadAllText(settings):null;
            try { SetProject(path); }
            catch(InvalidDataException ex) when(!smoke) {Log(ex.Message);SetProject(null);}
            using var listener=new TcpListener(IPAddress.Loopback,0);
            listener.Start();
            int port=((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            var env=await CoreWebView2Environment.CreateAsync(null,profile,
                new CoreWebView2EnvironmentOptions($"--remote-debugging-port={port} --remote-debugging-address=127.0.0.1 --disable-background-networking"));
            await View.EnsureCoreWebView2Async(env);
            var web=View.CoreWebView2;
            web.SourceChanged+=(_,_)=>{
                if(Uri.TryCreate(web.Source,UriKind.Absolute,out var url))Location.Text=url.Authority+url.AbsolutePath;
            };
            web.Settings.IsPasswordAutosaveEnabled=false;
            web.Settings.IsGeneralAutofillEnabled=false;
            web.NewWindowRequested+=(_,e)=>e.Handled=true;
            web.DownloadStarting+=(_,e)=>e.Cancel=true;
            web.NavigationStarting+=(_,e)=>{
                if(e.Uri!="about:blank" && (!Uri.TryCreate(e.Uri,UriKind.Absolute,out var uri) ||
                  !LocalApi.Local(uri) || uri.Authority!=api.Site?.Authority)) e.Cancel=true;
            };
            driver=await Playwright.CreateAsync();
            var browser=await driver.Chromium.ConnectOverCDPAsync("http://127.0.0.1:"+port,new(){Timeout=15000});
            var context=browser.Contexts.First();
            for(int i=0;i<30 && !context.Pages.Any();i++)await Task.Delay(100);
            page=context.Pages.First();
            page.SetDefaultTimeout(10000);
            await page.RouteAsync("**/*",api.Route);
            await Open();
            busy=false;
            Controls(true);
            if(smoke) {
                if(Scripts.Items.Count<4 || !Choose.IsVisible || !Run.IsEnabled)throw new Exception("Pemilih skenario gagal.");
                ShowSettings(this,args);
                if(!SettingsPage.IsVisible)throw new Exception("Pengaturan tidak tampil.");
                Home(this,args);
                await Task.Delay(250);
                await Capture("pilih");
                Back(this,args);
                if(IsVisible)throw new Exception("Eksperimen tidak tampil.");
                Shell.OpenBrowser(this,args);
                await Explore();
                await page!.GetByLabel("Alamat email").WaitForAsync();
                if(!exploring || !Runner.IsVisible || !collapsed || Watch.IsChecked==true)
                    throw new Exception("Eksplorasi web tidak tampil.");
                await new BrowserBot(page!,api,"",Log,CancellationToken.None).Step("login");
                await new BrowserBot(page!,api,"",Log,CancellationToken.None).Step("products");
                Home(this,args);
                if(exploring || !Choose.IsVisible)throw new Exception("Kembali dari eksplorasi gagal.");
                await Execute();
                if(Passed) {
                    ShowHistory(this,args);
                    if(Past.Children.Count<1 || Past.Children[0] is not Button)throw new Exception("Riwayat belum tersimpan.");
                    Home(this,args);
                    Scripts.SelectedItem=Scripts.Items.OfType<Plan>().First(x=>x.Steps.Contains("forecast:30"));
                    await Execute();
                }
                if(Passed) {
                    Home(this,args);
                    Scripts.SelectedItem=Scripts.Items.OfType<Plan>().First(x=>x.Steps[^1]=="prediction");
                    await Execute();
                }
                if(Passed) {
                    Home(this,args);
                    Scripts.SelectedItem=Scripts.Items.OfType<Plan>().First(x=>x.Steps[0]=="mobile");
                    await Execute();
                }
            }
        }catch(Exception ex){
            Fail(ex); Passed=false;
            Empty.Text="Pastikan WebView2 terpasang dan frontend sudah berjalan. "+ex.Message.Split('\n')[0];
            busy=false;
            Controls(true);
        }finally{if(smoke && !closed)Application.Current.Shutdown(Passed?0:4);}
    }

    void SetProject(string? path)
    {
        if(path!=null && (!File.Exists(Path.Combine(path,"backend","ml","forecast.py")) ||
            !File.Exists(Path.Combine(path,"frontend","package.json"))))
            throw new InvalidDataException("Pilih ulang folder Salestra yang berisi frontend dan backend.");
        project=path;
        Project.Text=path==null?"Model bawaan":Path.GetFileName(path);
        Project.ToolTip=path??"Model yang disertakan dalam aplikasi";
        Folder.Content=path==null?"Pilih proyek":"Ubah proyek";
        WatchHint.Visibility=path==null && Mode.SelectedIndex==0?Visibility.Visible:Visibility.Collapsed;
        api.Model=Path.Combine(path??Path.Combine(AppContext.BaseDirectory,"engine"),"backend","ml","forecast.py");
        Watch.IsEnabled=path!=null && Mode.SelectedIndex==0;
    }
    void Pick(object sender,RoutedEventArgs args)
    {
        var picker=new OpenFolderDialog{Title="Pilih folder Salestra tepercaya. Python dari folder ini akan dijalankan."};
        if(picker.ShowDialog(Window.GetWindow(this))!=true)return;
        try{
            Watch.IsChecked=false;
            SetProject(picker.FolderName);
            File.WriteAllText(settings,project);
            Log("Proyek terhubung. Pastikan Vite memakai folder yang sama.");
        }catch(Exception e){Fail(e);}
    }
    async Task Open()
    {
        if(!Uri.TryCreate(Address.Text.Trim(),UriKind.Absolute,out var site) || !LocalApi.Local(site) ||
            site.PathAndQuery!="/" || site.Fragment!="") throw new InvalidDataException("Gunakan alamat Vite seperti http://localhost:5173");
        if(page==null)throw new InvalidOperationException("Browser belum siap. Periksa WebView2 dan buka ulang aplikasi.");
        Connected(false);
        await page.GotoAsync("about:blank");
        await page.Context.ClearCookiesAsync();
        api.Site=site;
        api.Live=Mode.SelectedIndex==1;
        api.Error=null;
        api.Token=CancellationToken.None;
        View.Visibility=Visibility.Visible;
        var session=await page.Context.NewCDPSessionAsync(page);
        try { await session.SendAsync("Storage.clearDataForOrigin",new Dictionary<string,object>{
            ["origin"]=site.GetLeftPart(UriPartial.Authority),["storageTypes"]="all"
        }); } finally { await session.DetachAsync(); }
        await page.GotoAsync(site.AbsoluteUri,new(){WaitUntil=WaitUntilState.DOMContentLoaded,Timeout=20000});

        Connected(true);
        State.Text=api.Live?"Masuk dengan akun uji":"Browser terhubung";
        Log(State.Text);
    }
    async void Connect(object sender,RoutedEventArgs args)
    {
        if(busy || cancel!=null)return;
        Controls(false);busy=true;
        try{
            Plans();await Open();
            Present(Choose);
            if(api.Live) ReadyForLogin();
        }
        catch(Exception e){Fail(e);Log("Jalankan npm run dev di frontend lalu hubungkan ulang.");}
        finally{busy=false;Controls(true);}
    }
    async void ExploreClick(object sender,RoutedEventArgs args)=>await Explore();

    internal async Task Explore()
    {
        if(busy || cancel!=null || closed || page==null)return;
        if(Mode.SelectedIndex==1 && MessageBox.Show(Window.GetWindow(this),
            "Eksplorasi memakai API dan data akun uji. Tindakan manual dapat menyimpan perubahan. Lanjutkan?",
            "Eksplorasi API lokal",MessageBoxButton.YesNo,MessageBoxImage.Warning,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
        Watch.IsChecked=false;
        exploring=true;
        busy=true;
        Controls(false);
        Landing.Visibility=Visibility.Hidden;
        Runner.Visibility=Visibility.Visible;
        Events.Visibility=Visibility.Collapsed;
        SetRail(true);
        SetWidth(false);
        State.Text="Membuka eksplorasi web…";
        try {
            await Open();
            State.Text=api.Live?"Eksplorasi manual · API lokal (akun uji)":"Eksplorasi manual · simulasi lokal. Login: lab@example.test / Simulasi-123!";
            Log("Eksplorasi manual dimulai.");
        } catch(Exception ex) {
            Fail(ex);
            State.Text=problem;
        } finally {
            busy=false;Controls(true);
        }
    }

    async void RunClick(object sender,RoutedEventArgs args){
        if(Mode.SelectedIndex==1 && (!Runner.IsVisible || !connected)) {
            Connect(sender,args);
            return;
        }
        await Execute();
    }
    async Task Execute()
    {
        if(busy || cancel!=null || closed || exploring)return;
        Passed=false;
        string folder=Path.Combine(results,DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..6]);
        string current="persiapan",status="Gagal";
        string? source=null;
        Again.Content="Uji ulang";
        clock.Restart();timer.Start();problem="";
        int completed=0;
        latest=folder;
        Landing.Visibility=Visibility.Hidden;
        Runner.Visibility=Visibility.Visible;
        SetRail(false);
        Elapsed.Text="00:00";State.Text="Menyiapkan pengujian…";
        cancel=new();
        var token=cancel.Token;
        Controls(false);
        history.Clear(); Events.Clear();
        DrawSteps([],0,"");
        try{
            Directory.CreateDirectory(folder);
            var plan=Read(((Plan?)Scripts.SelectedItem)?.File??throw new InvalidDataException("Pilih skenario."));
            var steps=plan.Steps.Where(x=>x!="mobile").ToArray();
            DrawSteps(steps,0,"");
            bool mobile=plan.Steps[0]=="mobile";
            SetWidth(mobile);
            View.ZoomFactor=1;
            await Task.Delay(220,token);
            if(Mode.SelectedIndex==0) {
                await Open();
                source=Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(api.Model)));
                Log((project==null?"Bawaan":"Proyek")+" · "+source[..10]);
            } else {
                if(View.Visibility!=Visibility.Visible || !api.Live || api.Site!=new Uri(Address.Text.Trim()) || !Uri.TryCreate(page!.Url,UriKind.Absolute,out var at) ||
                    at.Authority!=api.Site.Authority)throw new InvalidOperationException("Klik Hubungkan, lalu masuk manual.");
                if(steps.Any(x=>x.StartsWith("forecast:")) &&
                    MessageBox.Show(Window.GetWindow(this),"Pelatihan akan menyimpan hasil di backend akun yang aktif. Lanjutkan?",
                    "API lokal",MessageBoxButton.YesNo,MessageBoxImage.Warning,MessageBoxResult.No)!=MessageBoxResult.Yes)
                    throw new OperationCanceledException();
            }
            api.Token=token;
            var bot=new BrowserBot(page!,api,api.Live?Product.Text.Trim():"",Log,token);
            // The Windows CI desktop can be narrower than Salestra's sidebar breakpoint.
            if(smoke)await page!.SetViewportSizeAsync(mobile?390:1280,800);
            int width=await page!.EvaluateAsync<int>("innerWidth");
            Log(plan.Name+" · "+width+" px");
            if(smoke && (mobile ? width!=390 : width<1024))throw new InvalidDataException("Lebar uji tidak sesuai.");
            if(mobile && width!=390)throw new InvalidDataException("Lebar berbeda. Atur ulang zoom browser.");
            int i=0;
            foreach(var step in steps) {
                current=step;
                DrawSteps(steps,i++,"");
                State.Text="Memeriksa "+Label(step);

                await bot.Step(step).WaitAsync(token);
                if(smoke && step=="transaction" && !mobile)await Capture("pantau");
                if(step!="login" && !api.Live)
                    await page.ScreenshotAsync(new(){Path=Path.Combine(folder,$"{i:00}-{step.Replace(':','-')}.png")});
                completed=i;
                Log("Lulus · "+Label(step));
            }
            token.ThrowIfCancellationRequested();
            if(source!=null && source!=Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(api.Model))))
                throw new InvalidDataException("Model berubah selama pengujian. Jalankan ulang.");
            Passed=true;
            status="Lulus";
        }catch(OperationCanceledException){
            status="Dihentikan";
            if(!closed && page!=null)try{await page.GotoAsync("about:blank");}catch{}
        }catch(Exception ex){
            Fail(ex);
            if(!api.Live && current is not ("login" or "persiapan") && !closed)
                try{await page!.ScreenshotAsync(new(){Path=Path.Combine(folder,"gagal.png"),Timeout=3000});}catch{}
        }finally{
            timer.Stop();clock.Stop();Elapsed.Text=clock.Elapsed.ToString(@"mm\:ss");
            DrawSteps(activeSteps,completed,status);
            Log($"{status}  ·  {clock.Elapsed.TotalSeconds:0.0} detik");
            State.Text=Passed?$"Semua {completed} langkah lulus.":status=="Gagal"?"Gagal · "+Label(current)+" · "+problem:"Pengujian dihentikan.";
            try{
                File.WriteAllText(Path.Combine(folder,"hasil.json"),JsonSerializer.Serialize(new{
                    status,current,scenario=(Scripts.SelectedItem as Plan)?.Title,mode=api.Live?"api":"simulation",modelSha256=source,elapsedMs=clock.ElapsedMilliseconds,
                    finishedAt=DateTimeOffset.Now,events=history
                },new JsonSerializerOptions{WriteIndented=true}));
            }catch(Exception e){Fail(e);Passed=false;}
            cancel.Cancel();cancel.Dispose();cancel=null;
            Controls(true);
            if(pending && !closed){pending=false;debounce.Start();}
        }
    }
    void ToggleWatch(object sender,RoutedEventArgs args)
    {
        ClearWatch();
        if(Watch.IsChecked!=true || project==null || Mode.SelectedIndex!=0)return;
        try{
            foreach(var sub in new[]{"frontend/src","backend/src","backend/ml"}) {
                var path=Path.Combine(project,sub);
                if(!Directory.Exists(path))continue;
                var watcher=new FileSystemWatcher(path){IncludeSubdirectories=true,NotifyFilter=NotifyFilters.LastWrite|NotifyFilters.FileName};
                watcher.Changed+=Changed; watcher.Created+=Changed; watcher.Deleted+=Changed; watcher.Renamed+=Changed;
                watchers.Add(watcher);
                watcher.EnableRaisingEvents=true;
            }
            Log("Pemantauan aktif. Simulasi melewati Express. Uji API secara manual.");
        }catch(Exception e){Watch.IsChecked=false;Fail(e);}
    }
    void Changed(object sender,FileSystemEventArgs args)
    {
        if(Path.GetExtension(args.FullPath).ToLowerInvariant() is not (".js" or ".jsx" or ".ts" or ".tsx" or ".css" or ".py" or ".json"))return;
        Dispatcher.InvokeAsync(()=>{
            if(closed || Watch.IsChecked!=true)return;
            debounce.Stop(); debounce.Start();
        });
    }
    void ClearWatch()
    {
        foreach(var watcher in watchers)watcher.Dispose();
        watchers.Clear(); debounce.Stop();pending=false;
    }
    void StopClick(object sender,RoutedEventArgs args){Watch.IsChecked=false;cancel?.Cancel();}
    void Evidence(object sender,RoutedEventArgs args)=>Process.Start(new ProcessStartInfo(results){UseShellExecute=true});
    internal void Finish()
    {
        closed=true;
        timer.Stop();
        ClearWatch();cancel?.Cancel();
        driver?.Dispose();View.Dispose();
        _=Task.Run(async ()=>{
            for(int i=0;i<12;i++) {
                await Task.Delay(500);
                try{Directory.Delete(profile,true);break;}catch(IOException){}catch(UnauthorizedAccessException){}
            }
        });
    }
}
