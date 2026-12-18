using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Data.Sqlite;
using Microsoft.Win32;
using Path = System.IO.Path;

namespace SalestraLab;

public partial class MainWindow : Window
{
    readonly bool smoke = Environment.GetCommandLineArgs().Contains("--smoke");
    readonly string root;
    readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(1) };
    readonly string[] patterns = ["stable","growth","decline","seasonal","spike","irregular"];
    Process? child;
    CancellationTokenSource? cancel;
    string? csv, active;
    RunConfig? last;
    JsonElement[] cases = [];
    TimeSpan lastCpu;
    DateTime lastTick;
    bool dark;
    BrowserWindow? browser;
    record RunConfig(int Mode, string Pattern, int Days, int Horizon, int Seed, int Minutes, string? Csv);
    record Entry(string Folder, string Label);

    public MainWindow()
    {
        root = smoke ? Path.Combine(Path.GetTempPath(),"SalestraSmoke-"+Guid.NewGuid().ToString("N"))
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SalestraLab");
        InitializeComponent();
        Pattern.ItemsSource = new[]{"Stabil","Meningkat","Menurun","Musiman","Lonjakan","Tidak teratur"};
        Days.ItemsSource = new[]{90,180,365};
        Horizon.ItemsSource = new[]{7,14,30};
        Seed.ItemsSource = new[]{11,42,73,101,202,303};
        Limit.ItemsSource = new[]{5,15,30,60};
        Pattern.SelectedIndex=Horizon.SelectedIndex=0;
        Days.SelectedIndex=Seed.SelectedIndex=Limit.SelectedIndex=1;
        Mode.ItemsSource = new[]{"Cepat  ·  6 skenario","Lengkap  ·  162 skenario","Kustom  ·  satu skenario","Impor CSV  ·  satu produk"};
        Mode.SelectedIndex=0;
        Days.SelectionChanged+=(_,_)=>UpdateScope();
        Horizon.SelectionChanged+=(_,_)=>UpdateScope();
        timer.Tick += Monitor;
        SelectPage(0);
    }

    async void OnLoaded(object sender,RoutedEventArgs args)
    {
        try {
            Directory.CreateDirectory(root);
            SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_winsqlite3());
            using var db=Database();
            using var cmd=db.CreateCommand();
            cmd.CommandText="CREATE TABLE IF NOT EXISTS runs (folder TEXT PRIMARY KEY, label TEXT NOT NULL)";
            cmd.ExecuteNonQuery();
            ReloadHistory();
            ApplyTheme(File.Exists(Path.Combine(root,"dark")));
            if(!smoke) {
                var verify=Environment.GetCommandLineArgs().Contains("--browser-smoke");
                browser=new BrowserWindow(root,verify);
                Host.Children.Add(browser);
                Lab.Visibility=Visibility.Collapsed;
            }
            if(smoke) {
                Mode.SelectedIndex=1;
                if(ScopeCount.Text!="162" || Custom.Visibility!=Visibility.Collapsed)throw new Exception("Konfigurasi lengkap gagal.");
                Mode.SelectedIndex=2;
                Days.SelectedIndex=2;Horizon.SelectedIndex=2;
                if(ScopeCount.Text!="1" || !ScopeDetail.Text.Contains("365") || !ScopeDetail.Text.Contains("30") ||
                    Custom.Visibility!=Visibility.Visible)throw new Exception("Konfigurasi kustom gagal.");
                Mode.SelectedIndex=3;
                if(CsvPane.Visibility!=Visibility.Visible || Custom.Visibility!=Visibility.Collapsed)throw new Exception("Konfigurasi CSV gagal.");
                Days.SelectedIndex=1;Horizon.SelectedIndex=0;Mode.SelectedIndex=0;
                if(ScopeCount.Text!="6")throw new Exception("Konfigurasi cepat gagal.");
                await Execute(Config());
                var good=active!=null && cases.Length==6 && History.Items.Count==1 && Chart.Children.Count>0;
                Application.Current.Shutdown(good?0:2);
            }
        } catch(Exception ex) {
            if(smoke) { Console.Error.WriteLine(ex); Application.Current.Shutdown(3); return; }
            Status.Text="Penyimpanan lokal gagal dibuka. "+ex.Message;
            RunButton.IsEnabled=false;
        }
    }

    internal void OpenBrowser(object sender,RoutedEventArgs e) {
        if(browser==null)return;
        Lab.Visibility=Visibility.Collapsed;
        browser.Visibility=Visibility.Visible;
        browser.Home(sender,e);
    }
    async void OpenExplorer(object sender,RoutedEventArgs e) {
        if(browser==null)return;
        OpenBrowser(sender,e);
        await browser.Explore();
    }
    internal void ShowLab(int index) {
        if(browser==null)return;
        browser.Visibility=Visibility.Hidden;
        Lab.Visibility=Visibility.Visible;
        SelectPage(index);
    }

    SqliteConnection Database()
    {
        var db=new SqliteConnection(new SqliteConnectionStringBuilder{DataSource=Path.Combine(root,"history.db")}.ToString());
        db.Open();
        return db;
    }
    void ReloadHistory()
    {
        using var db=Database();
        using var cmd=db.CreateCommand();
        cmd.CommandText="SELECT folder,label FROM runs ORDER BY rowid DESC";
        using var rows=cmd.ExecuteReader();
        var entries=new List<Entry>();
        while(rows.Read())entries.Add(new Entry(rows.GetString(0),rows.GetString(1)));
        History.ItemsSource=entries;
        if(entries.Count>0)History.SelectedIndex=0;
    }
    void SaveHistory(string folder,string label)
    {
        using var db=Database();
        using var cmd=db.CreateCommand();
        cmd.CommandText="INSERT INTO runs VALUES ($folder,$label)";
        cmd.Parameters.AddWithValue("$folder",folder);
        cmd.Parameters.AddWithValue("$label",label);
        cmd.ExecuteNonQuery();
        ReloadHistory();
    }
    void SelectPage(int index)
    {
        for(int i=0;i<Pages.Children.Count;i++) {
            Pages.Children[i].Visibility=i==index?Visibility.Visible:Visibility.Collapsed;
            var b=(Button)Nav.Children[i];
            if(i==index) {
                b.SetResourceReference(Control.BackgroundProperty,"Selected");
                b.SetResourceReference(Control.ForegroundProperty,"Jade");
                TitleText.Text=new[]{"Eksperimen","Hasil & grafik","Riwayat","Laporan"}[index];
            } else {
                b.Background=Brushes.Transparent;
                b.SetResourceReference(Control.ForegroundProperty,"Ink");
            }
        }
        Scroll.ScrollToTop();
    }
    void Navigate(object sender,RoutedEventArgs e)=>SelectPage(int.Parse((string)((Button)sender).Tag));
    static SolidColorBrush Brush(string hex)=>new((Color)ColorConverter.ConvertFromString(hex));
    void ApplyTheme(bool night)
    {
        dark=night;
        var resources=Application.Current.Resources;
        foreach(var (key,light,deep) in new[]{("Bg","#F4F6F8","#132126"),("Paper","#FFFFFF","#1D3036"),
          ("Ink","#182C30","#EEF4F6"),("Muted","#51656C","#C1D2D7"),("Edge","#DDE4E7","#365056"),
          ("Wash","#EFF5F6","#172D34"),("Selected","#C9F0E4","#224C44"),
          ("Mint","#E8F8F2","#183E37"),("Jade","#006F50","#73E3BD"),("Line","#C2CED1","#49656C")})
            resources[key]=Brush(night?deep:light);
        Theme.Content=night?"Mode terang":"Mode malam";
        Draw();
    }
    internal string ThemeName=>dark?"Mode terang":"Mode malam";
    internal void ToggleTheme(object sender,RoutedEventArgs e)
    {
        ApplyTheme(!dark);
        try { var path=Path.Combine(root,"dark"); if(dark)File.WriteAllText(path,"1"); else File.Delete(path); }
        catch(Exception ex) { Status.Text=ex.Message; }
    }
    void ModeChanged(object sender,SelectionChangedEventArgs e)
    {
        int m=Mode.SelectedIndex;
        if(m<0)return;
        Custom.Visibility=m==2?Visibility.Visible:Visibility.Collapsed;
        CsvPane.Visibility=m==3?Visibility.Visible:Visibility.Collapsed;
        Period.Visibility=m>=2?Visibility.Visible:Visibility.Collapsed;
        ModeInfo.Text=m switch {
            0=>"Enam pola sintetis, histori 90 hari, horizon 7 hari dan seed 42.",
            1=>"Enam pola × tiga periode histori × tiga horizon × tiga seed. Data sintetis.",
            2=>"Tentukan satu kombinasi untuk menguji ulang pola penjualan sintetis.",
            _=>"CSV satu produk dengan kolom date,quantity. Sisihkan hari terakhir sesuai horizon. Minimal 90 hari pelatihan ditambah horizon. Maksimal 1.800 hari."
        };
        UpdateScope();
    }
    void UpdateScope() {
        if(ScopeCount==null || Mode.SelectedIndex<0)return;
        int m=Mode.SelectedIndex;
        ScopeCount.Text=m==0?"6":m==1?"162":"1";
        ScopeDetail.Text=m switch {
            0=>"90 hari histori · 7 hari prediksi",
            1=>"90 / 180 / 365 hari histori · horizon 7 / 14 / 30 hari",
            2=>$"{Days.SelectedItem} hari histori · {Horizon.SelectedItem} hari prediksi",
            _=>$"File CSV · {Horizon.SelectedItem} hari prediksi"
        };
    }
    void ResizeExperiment(object sender,SizeChangedEventArgs e) {
        if(SummaryCard==null)return;
        bool stacked=e.NewSize.Width<740;
        SummaryGap.Width=new GridLength(stacked?0:16);
        SummaryColumn.Width=stacked?new GridLength(0):new GridLength(1,GridUnitType.Star);
        Grid.SetColumn(SummaryCard,stacked?0:2);
        Grid.SetRow(SummaryCard,stacked?1:0);
        SummaryCard.Margin=stacked?new Thickness(0,14,0,0):new Thickness(0);
    }
    void PickCsv(object sender,RoutedEventArgs e)
    {
        var dialog=new OpenFileDialog{Filter="CSV (*.csv)|*.csv"};
        if(dialog.ShowDialog()==true) { csv=dialog.FileName; FileText.Text=csv; }
    }
    void TemplateCsv(object sender,RoutedEventArgs e)
    {
        var dialog=new SaveFileDialog{FileName="contoh-sintetis.csv",Filter="CSV (*.csv)|*.csv"};
        if(dialog.ShowDialog()!=true)return;
        try { File.WriteAllLines(dialog.FileName,new[]{"date,quantity"}.Concat(Enumerable.Range(0,150).Select(i=>
            $"{new DateTime(2025,1,1).AddDays(i):yyyy-MM-dd},{15+i%7+i/14}"))); }
        catch(Exception ex) { Status.Text=ex.Message; }
    }

    RunConfig Config()=>new(Mode.SelectedIndex,patterns[Pattern.SelectedIndex],(int)Days.SelectedItem,
        (int)Horizon.SelectedItem,(int)Seed.SelectedItem,(int)Limit.SelectedItem,Mode.SelectedIndex==3?csv:null);
    async void Start(object sender,RoutedEventArgs args)=>await Execute(Config());
    async void Replay(object sender,RoutedEventArgs args) { if(last!=null)await Execute(last); }
    void Stop(object sender,RoutedEventArgs e)=>cancel?.Cancel();
    void OnClosing(object? sender, CancelEventArgs e)
    {
        browser?.Finish();
        if(child==null)return;
        cancel?.Cancel();
        try { if(!child.HasExited)child.Kill(true); } catch(InvalidOperationException) {}
    }
    void Monitor(object? sender,EventArgs e)
    {
        try {
            if(child==null || child.HasExited)return;
            child.Refresh();
            var now=DateTime.UtcNow;
            var cpu=child.TotalProcessorTime;
            double fraction=(cpu-lastCpu).TotalSeconds/Math.Max(.01,(now-lastTick).TotalSeconds)/Environment.ProcessorCount;
            ResourcesText.Text=$"CPU {Math.Clamp(fraction,0,1):P0}   RAM {child.WorkingSet64/1048576} MB";
            lastTick=now;lastCpu=cpu;
        } catch(InvalidOperationException) {}
    }
    void Append(string message) { LogEmpty.Visibility=Visibility.Collapsed;Log.Visibility=Visibility.Visible;Log.AppendText(message+Environment.NewLine);Log.ScrollToEnd(); }
    async Task Execute(RunConfig config)
    {
        if(child!=null)return;
        if(config.Mode==3&&!File.Exists(config.Csv)) { Status.Text="Pilih dahulu file CSV yang tersedia.";return; }
        string folder=Path.Combine(root,DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..8]);
        var engine=Path.Combine(AppContext.BaseDirectory,"engine");
        var python=Path.Combine(AppContext.BaseDirectory,"python","python.exe");
        if(!File.Exists(python))python=Environment.GetEnvironmentVariable("SALESTRA_PYTHON")??"python.exe";
        var start=new ProcessStartInfo(python) {
            WorkingDirectory=engine,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
        };
        var settings=Path.Combine(root,"project.txt");
        string? project=null;
        try {
            if(!smoke && File.Exists(settings))project=File.ReadAllText(settings);
            if(project!=null && !File.Exists(Path.Combine(project,"backend","ml","forecast.py"))) {
                Status.Text="Folder proyek tidak tersedia. Pilih ulang proyek di Browser uji.";return;
            }
        }catch(Exception ex){Status.Text=ex.Message;return;}
        foreach(var arg in new[]{"-X","utf8","-B","-m",project==null?"testing_lab.desktop":"testing_lab.live"})
            start.ArgumentList.Add(arg);
        if(project!=null)start.ArgumentList.Add(project);
        foreach(var arg in new[]{"--out",folder,"--mode",
            config.Mode==0?"quick":config.Mode==1?"full":"custom","--pattern",config.Pattern,
            "--days",config.Days.ToString(),"--seed",config.Seed.ToString(),"--horizon",config.Horizon.ToString()})
            start.ArgumentList.Add(arg);
        if(config.Csv!=null) { start.ArgumentList.Add("--csv"); start.ArgumentList.Add(config.Csv); }
        cancel=new CancellationTokenSource();
        using var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(config.Minutes));
        using var linked=CancellationTokenSource.CreateLinkedTokenSource(cancel.Token,timeout.Token);
        Options.IsEnabled=RunButton.IsEnabled=Repeat.IsEnabled=false;
        StopButton.IsEnabled=true;
        last=config;
        Log.Clear(); Progress.Value=0;Progress.Maximum=1;Progress.Visibility=Visibility.Visible;ActivityState.Text="Berjalan";Status.Text="Menyiapkan Python dan XGBoost…";
        Append(project==null?"Model bawaan":"Model proyek · "+project);
        Append(Status.Text);
        child=new Process{StartInfo=start};
        try {
            child.Start(); lastTick=DateTime.UtcNow;lastCpu=TimeSpan.Zero;timer.Start();
            var stderr=child.StandardError.ReadToEndAsync();
            while(await child.StandardOutput.ReadLineAsync(linked.Token) is string line) {
                if(!line.StartsWith('{')){Append(line);continue;}
                using var doc=JsonDocument.Parse(line);
                var r=doc.RootElement;
                int done=r.GetProperty("done").GetInt32(), total=r.GetProperty("total").GetInt32();
                Progress.Maximum=total;Progress.Value=done;
                Status.Text=done==total?"Memeriksa validasi dan menulis laporan…":$"Menjalankan simulasi  ·  {done}/{total}";
                Append($"[{done}/{total}] {r.GetProperty("id")}  {r.GetProperty("status")}  {r.GetProperty("error")}");
            }
            await child.WaitForExitAsync(linked.Token);
            string error=await stderr;
            if(child.ExitCode!=0)throw new Exception(string.IsNullOrWhiteSpace(error)?"Ada skenario atau validasi yang gagal. Periksa log.":error.Trim());
            string label=$"{DateTime.Now:dd MMM yyyy HH:mm:ss}   ·   {Mode.Items[config.Mode]}";
            SaveHistory(folder,label);
            LoadResult(folder);
            Append("Selesai. "+folder);
            Status.Text="Pengujian selesai. Hasil tersimpan di riwayat.";ActivityState.Text="Selesai";
            SelectPage(1);
            UpdateLayout();Draw();
        } catch(OperationCanceledException) {
            Status.Text=timeout.IsCancellationRequested?"Batas waktu terlampaui.":"Pengujian dihentikan.";ActivityState.Text=timeout.IsCancellationRequested?"Timeout":"Dihentikan";
            Append(Status.Text);
        } catch(Exception ex) {
            ActivityState.Text="Gagal";Status.Text="Pengujian gagal. "+ex.Message.Split('\n').Last();Append(ex.ToString());
            if(smoke)Console.Error.WriteLine(ex);
        } finally {
            timer.Stop();
            try { if(!child.HasExited){child.Kill(true);await child.WaitForExitAsync();} } catch(InvalidOperationException) {}
            child.Dispose();child=null;cancel.Dispose();cancel=null;
            ResourcesText.Text="Siap";
            Options.IsEnabled=RunButton.IsEnabled=Repeat.IsEnabled=true;StopButton.IsEnabled=false;
        }
    }

    static double Mae(JsonElement c,string method)=>c.GetProperty("external").GetProperty(method).GetProperty("mae").GetDouble();
    void LoadResult(string path)
    {
        using var data=JsonDocument.Parse(File.ReadAllText(Path.Combine(path,"results.json")));
        var json=data.RootElement;
        var rows=json.GetProperty("cases").EnumerateArray().Select(x=>x.Clone()).ToArray();
        var meta=json.GetProperty("metadata");
        var source=meta.GetProperty("source").GetString()=="csv"?"CSV pengguna":"Simulasi sintetis";
        if(rows.Length==0)throw new InvalidDataException("Hasil kosong.");
        CaseList.ItemsSource=null;cases=rows;active=path;
        Summary.Text=$"{source}    ·    {rows.Length} skenario    ·    {meta.GetProperty("elapsed_seconds")} detik\n"+
            $"MAE rata-rata     Fase 7   {rows.Average(x=>Mae(x,"selected")):F2}    /    Fase 6   {rows.Average(x=>Mae(x,"previous")):F2}    /    Mingguan   {rows.Average(x=>Mae(x,"baseline")):F2}";
        ReportText.Text=Summary.Text+"\n"+Path.GetFileName(path);
        Checks.Text=string.Join("\n",json.GetProperty("edge_checks").EnumerateArray().Select(r=>$"{(r.GetProperty("passed").GetBoolean()?"Lulus":"Gagal")}   ·   {r.GetProperty("name")}"));
        CaseList.ItemsSource=rows.Select(r=>r.GetProperty("id").GetString()).ToList();
        CaseList.SelectedIndex=0;ExportPanel.IsEnabled=true;
    }
    void ShowCase(object sender,SelectionChangedEventArgs e)
    {
        if(CaseList.SelectedIndex<0)return;
        var c=cases[CaseList.SelectedIndex];
        static string F(JsonElement v)=>v.ValueKind==JsonValueKind.Null?"—":v.GetDouble().ToString("F2");
        var sb=new StringBuilder("Model           MAE     RMSE     MAPE %    WAPE %\n");
        foreach(var (key,label) in new[]{("selected","Fase 7"),("previous","Fase 6"),("baseline","Mingguan")}) {
            var m=c.GetProperty("external").GetProperty(key);
            sb.AppendLine($"{label,-11} {F(m.GetProperty("mae")),7} {F(m.GetProperty("rmse")),8} {F(m.GetProperty("mape")),10} {F(m.GetProperty("wape")),9}");
        }
        Metrics.Text=sb.ToString();
        Details.Text=$"Fase 7 memilih {c.GetProperty("selected")}. Histori sampai {c.GetProperty("training_end")}. "+
            (c.GetProperty("holdout").GetProperty("available").GetBoolean()?"":"Holdout internal tidak cukup. ")+
            "Tabel memakai periode uji setelah histori. MAPE melewati aktual nol.";
        Daily.Text="Tanggal        Aktual    Fase 7    Fase 6   Mingguan\n"+string.Join("\n",
          c.GetProperty("future").EnumerateArray().Select(p=>$"{p.GetProperty("date")} {p.GetProperty("actual").GetInt32(),9} {p.GetProperty("predicted").GetDouble(),9:F1} {p.GetProperty("previous").GetDouble(),9:F1} {p.GetProperty("baseline").GetDouble(),10:F1}"));
        Draw();
    }
    void ResizeChart(object sender, SizeChangedEventArgs e)=>Draw();
    void Draw()
    {
        if(Chart==null||CaseList.SelectedIndex<0||Chart.ActualWidth<150)return;
        Chart.Children.Clear();
        var data=cases[CaseList.SelectedIndex].GetProperty("future").EnumerateArray().ToArray();
        var keys=new[]{"baseline","previous","predicted","actual"};
        var colors=new[]{"#909AA3","#C98D3C","#5585D1","#378D82"};
        var high=Math.Max(1,Math.Ceiling(data.Max(row=>keys.Max(k=>row.GetProperty(k).GetDouble()))));
        double w=Chart.ActualWidth-68;
        void Label(string value,double x,double y) {
            var text=new TextBlock{Text=value,FontSize=11};
            Canvas.SetLeft(text,x);Canvas.SetTop(text,y);Chart.Children.Add(text);
        }
        for(int i=0;i<=4;i++){
            double y=12+i*45;
            Chart.Children.Add(new Line{X1=45,X2=w+45,Y1=y,Y2=y,Stroke=(Brush)FindResource("Edge")});
            Label((high*(4-i)/4).ToString("0.#"),0,y-8);
        }
        for(int i=0;i<keys.Length;i++) {
            var curve=new Polyline{Stroke=Brush(colors[i]),StrokeThickness=i>=2?2.5:1.7};
            if(i<2)curve.StrokeDashArray=new DoubleCollection{4,3};
            for(int j=0;j<data.Length;j++)curve.Points.Add(new Point(45+w*j/(data.Length-1),192-180*data[j].GetProperty(keys[i]).GetDouble()/high));
            Chart.Children.Add(curve);
        }
        Label(data[0].GetProperty("date").ToString(),45,200);
        Label(data[^1].GetProperty("date").ToString(),w-16,200);
    }
    void OpenHistory(object sender,RoutedEventArgs e)
    {
        if(History.SelectedItem is not Entry row)return;
        try { LoadResult(row.Folder);SelectPage(1);if(child==null)Status.Text=row.Label; }
        catch(Exception ex){Status.Text="Gagal membuka hasil. "+ex.Message;}
    }
    void OpenData(object sender,RoutedEventArgs e)=>Process.Start(new ProcessStartInfo(root){UseShellExecute=true});
    void Export(object sender,RoutedEventArgs e)
    {
        if(active==null)return;
        var name=(string)((Button)sender).Tag;
        string ext=Path.GetExtension(name);
        var dialog=new SaveFileDialog{FileName="Salestra-"+Path.GetFileName(active)+ext,Filter=$"Laporan (*{ext})|*{ext}"};
        if(dialog.ShowDialog()!=true)return;
        try { File.Copy(Path.Combine(active,name),dialog.FileName,true);Status.Text="Disimpan di "+dialog.FileName; }
        catch(Exception ex) {Status.Text=ex.Message;}
    }
}
