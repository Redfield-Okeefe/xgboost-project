using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Playwright;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace SalestraLab;

public partial class BrowserWindow : Window
{
    record Plan(string Name,string[] Steps,string File);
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
    bool closed,pending,busy;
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
        Mode.SelectionChanged+=(_,_)=>{
            bool live=Mode.SelectedIndex==1;
            View.Visibility=Visibility.Hidden;
            Empty.Text="Klik Hubungkan untuk berpindah mode.";
            State.Text="Menunggu koneksi";
            Watch.IsChecked=false;
            Watch.IsEnabled=!live && project!=null;
            Product.Visibility=live?Visibility.Visible:Visibility.Collapsed;
            Hint.Text=live?"Masuk manual dengan akun uji. Nama produk di atas boleh kosong untuk produk pertama. Pelatihan menyimpan hasil ke API.":
                "Data simulasi 180 hari. API dan database tidak digunakan.";
        };
    }

    void Log(string message)
    {
        if(closed)return;
        var line=$"{DateTime.Now:HH:mm:ss}   {message}";
        history.Add(line);
        Events.AppendText(line+Environment.NewLine);
        Events.ScrollToEnd();
        if(smoke) File.AppendAllText(SmokeLog,line+Environment.NewLine);
    }
    void Fail(Exception ex)
    {
        State.Text="Gagal";
        Log(api.Error ?? ex.Message.Split('\n')[0]);
        if(smoke) File.AppendAllText(SmokeLog,ex+Environment.NewLine);
    }
    void Controls(bool enable)
    {
        Link.IsEnabled=Mode.IsEnabled=Address.IsEnabled=Run.IsEnabled=Scripts.IsEnabled=Folder.IsEnabled=Product.IsEnabled=enable;
        Stop.IsEnabled=!enable && cancel!=null;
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
                await Execute();
                if(Passed) {
                    Scripts.SelectedItem=Scripts.Items.OfType<Plan>().First(x=>x.Steps.Contains("forecast:30"));
                    await Execute();
                }
                if(Passed) {
                    Scripts.SelectedItem=Scripts.Items.OfType<Plan>().First(x=>x.Steps[0]=="mobile");
                    await Execute();
                }
            }
        }catch(Exception ex){
            Fail(ex); Passed=false;
            Empty.Text="Pastikan WebView2 terpasang dan frontend sudah berjalan. "+ex.Message.Split('\n')[0];
            busy=false;
            Controls(page!=null);
        }finally{if(smoke && !closed)Close();}
    }

    void SetProject(string? path)
    {
        if(path!=null && (!File.Exists(Path.Combine(path,"backend","ml","forecast.py")) ||
            !File.Exists(Path.Combine(path,"frontend","package.json"))))
            throw new InvalidDataException("Pilih ulang folder Salestra yang berisi frontend dan backend.");
        project=path;
        Project.Text=path??"Model bawaan · pilih proyek untuk sinkronisasi";
        Project.ToolTip=Project.Text;
        api.Model=Path.Combine(path??Path.Combine(AppContext.BaseDirectory,"engine"),"backend","ml","forecast.py");
        Watch.IsEnabled=path!=null && Mode.SelectedIndex==0;
    }
    void Pick(object sender,RoutedEventArgs args)
    {
        var picker=new OpenFolderDialog{Title="Pilih folder Salestra tepercaya. Python dari folder ini akan dijalankan."};
        if(picker.ShowDialog(this)!=true)return;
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
        await page!.GotoAsync("about:blank");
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

        State.Text=api.Live?"Masuk dengan akun uji":"Browser terhubung";
        Log(State.Text);
    }
    async void Connect(object sender,RoutedEventArgs args)
    {
        if(busy || cancel!=null)return;
        Controls(false);busy=true;
        try{Plans();await Open();}
        catch(Exception e){Fail(e);Log("Jalankan npm run dev di frontend lalu hubungkan ulang.");}
        finally{busy=false;Controls(true);}
    }
    async void RunClick(object sender,RoutedEventArgs args)=>await Execute();
    async Task Execute()
    {
        if(busy || cancel!=null || closed)return;
        Passed=false;
        string folder=Path.Combine(results,DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..6]);
        string current="persiapan",status="Gagal";
        string? source=null;
        var clock=Stopwatch.StartNew();
        cancel=new();
        var token=cancel.Token;
        Controls(false);
        history.Clear(); Events.Clear();
        Bar.Value=0;
        try{
            Directory.CreateDirectory(folder);
            var plan=Read(((Plan?)Scripts.SelectedItem)?.File??throw new InvalidDataException("Pilih skenario."));
            var steps=plan.Steps.Where(x=>x!="mobile").ToArray();
            Bar.Maximum=steps.Length;
            bool mobile=plan.Steps[0]=="mobile";
            View.Width=mobile?390:double.NaN;
            View.HorizontalAlignment=mobile?HorizontalAlignment.Center:HorizontalAlignment.Stretch;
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
                    MessageBox.Show(this,"Pelatihan akan menyimpan hasil di backend akun yang aktif. Lanjutkan?",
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
                State.Text=$"{++i} / {steps.Length}    {step}";
                await bot.Step(step).WaitAsync(token);
                if(step!="login" && !api.Live)
                    await page.ScreenshotAsync(new(){Path=Path.Combine(folder,$"{i:00}-{step.Replace(':','-')}.png")});
                Bar.Value=i;
                Log("Lulus · "+step);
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
            State.Text=$"{status}  ·  {clock.Elapsed.TotalSeconds:0.0} detik";
            Log(State.Text);
            try{
                File.WriteAllText(Path.Combine(folder,"hasil.json"),JsonSerializer.Serialize(new{
                    status,current,mode=api.Live?"api":"simulation",modelSha256=source,elapsedMs=clock.ElapsedMilliseconds,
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
    void Back(object sender,RoutedEventArgs args)=>Close();
    void Finish(object? sender,EventArgs args)
    {
        closed=true;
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
