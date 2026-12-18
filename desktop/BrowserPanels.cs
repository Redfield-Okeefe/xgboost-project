using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Playwright;

namespace SalestraLab;
public partial class BrowserWindow
{
    readonly DispatcherTimer timer=new(){Interval=TimeSpan.FromMilliseconds(250)};
    readonly Stopwatch clock=new();
    string[] activeSteps=[];
    bool started,connected,collapsed;
    string? latest;
    string problem="";
    MainWindow Shell=>(MainWindow)Window.GetWindow(this);
    Brush Paint(string key)=>(Brush)FindResource(key);
    static string Label(string s)=>s switch {
        "login"=>"Masuk","dashboard"=>"Dashboard","products"=>"Produk","transaction"=>"Transaksi",
        "reports"=>"Laporan","prediction"=>"Prediksi","persiapan"=>"Persiapan",
        _ when s.StartsWith("forecast:")=>"Prediksi "+s[9..]+" hari",_=>s
    };

    void Selected(object sender,SelectionChangedEventArgs e) {
        if(Scripts.SelectedItem is not Plan plan || Count==null)return;
        var labels=plan.Steps.Where(s=>s!="mobile").Select(Label).ToArray();
        Count.Text=labels.Length+" langkah pengujian";
        RouteText.Text=string.Join("  →  ",labels);
        RouteText.ToolTip=RouteText.Text;
        MiniTitle.Text=plan.Key switch {"02-horizon.json"=>"Prediksi penjualan","04-mobile.json"=>"Tampilan ponsel","03-ui.json"=>"Produk & Stok",_=>"Dashboard"};
    }
    void Resize(object sender, SizeChangedEventArgs e) {
        if(SideWidth==null || Preview==null)return;
        bool slim=ActualWidth<990;
        RunnerBrand.Visibility=RunnerLogo.Visibility=ActualWidth<1050?Visibility.Collapsed:Visibility.Visible;
        Body.Margin=ActualWidth<1150?new Thickness(20,0,20,0):new Thickness(30,0,30,0);
        SideWidth.Width=new GridLength(slim?74:ActualWidth<1150?196:211);
        Brand.Visibility=ExploreLabel.Visibility=HistoryLabel.Visibility=ExperimentLabel.Visibility=SettingsLabel.Visibility=StartLabel.Visibility=slim?Visibility.Collapsed:Visibility.Visible;
        bool narrow=ActualWidth<900;
        Preview.Visibility=narrow?Visibility.Collapsed:Visibility.Visible;
        PreviewWidth.Width=narrow?new GridLength(0):new GridLength(1,GridUnitType.Star);
        SetRail(exploring || collapsed);
    }
    void SetRail(bool hide) {
        collapsed=hide;
        Rail.Width=new GridLength(hide?0:ActualWidth<1100?226:265);
        StepPane.Visibility=hide?Visibility.Collapsed:Visibility.Visible;
        MiniStop.Visibility=hide && Stop.IsEnabled?Visibility.Visible:Visibility.Collapsed;
        Expand.Content=hide?"\uE73F":"\uE740";
    }
    void SetWidth(bool mobile) {
        View.Width=mobile?390:double.NaN;
        View.HorizontalAlignment=mobile?HorizontalAlignment.Center:HorizontalAlignment.Stretch;
        Phone.Background=mobile?Paint("Selected"):Brushes.Transparent;
        Desktop.Background=!mobile?Paint("Selected"):Brushes.Transparent;
    }
    void Narrow(object s,RoutedEventArgs e)=>SetWidth(true);
    void Wide(object s,RoutedEventArgs e)=>SetWidth(false);
    void FocusView(object s,RoutedEventArgs e)=>SetRail(!collapsed);
    void GoBack(object s,RoutedEventArgs e){if(View.CanGoBack)View.GoBack();}
    void GoForward(object s,RoutedEventArgs e){if(View.CanGoForward)View.GoForward();}
    void Refresh(object s,RoutedEventArgs e){View.Reload();}
    void Latest(object s,RoutedEventArgs e){if(latest!=null)OpenFolder(latest);}
    void OpenFolder(string path) {
        try {Process.Start(new ProcessStartInfo(path){UseShellExecute=true});}
        catch(Exception ex){MessageBox.Show(ex.Message,"Folder bukti");}
    }
    void ShowLog(object s,RoutedEventArgs e) {
        Events.Visibility=Events.IsVisible?Visibility.Collapsed:Visibility.Visible;
        if(Events.IsVisible)Events.ScrollToEnd();
        ((Button)s).Content=Events.IsVisible?"Tutup log":"Lihat log";
    }

    void DrawSteps(string[] steps,int done,string status) {
        activeSteps=steps;Segments.Children.Clear();Steps.Children.Clear();
        StepCount.Text=status.Length==0?$"Langkah {Math.Min(done+1,steps.Length)} dari {steps.Length}":$"{done} dari {steps.Length} lulus";
        for(int i=0;i<steps.Length;i++) {
            bool ok=i<done,active=i==done && status=="",failed=i==done && status=="Gagal";
            var color=failed?Brushes.IndianRed:ok||active?Paint("Jade"):Paint("Line");
            Segments.Children.Add(new Border{Height=6,CornerRadius=new CornerRadius(3),Margin=new Thickness(0,0,4,0),Background=color});
            var panel=new DockPanel{LastChildFill=true};
            var mark=new Border{Width=21,Height=21,CornerRadius=new CornerRadius(11),Margin=new Thickness(0,0,12,0),
                Background=ok?new SolidColorBrush(Color.FromRgb(0,132,86)):Brushes.Transparent,
                BorderBrush=ok?Brushes.Transparent:color,BorderThickness=new Thickness(1.7)};
            mark.Child=new TextBlock{Text=ok?"✓":active?"●":failed?"!":"",FontWeight=FontWeights.Bold,Foreground=ok?Brushes.White:color,
                VerticalAlignment=VerticalAlignment.Center,HorizontalAlignment=HorizontalAlignment.Center,FontSize=active?12:13};
            panel.Children.Add(mark);
            panel.Children.Add(new TextBlock{Text=Label(steps[i]),FontSize=16,FontWeight=active?FontWeights.Bold:FontWeights.Normal,
                VerticalAlignment=VerticalAlignment.Center,Foreground=active||ok?Paint("Ink"):failed?color:Paint("Muted")});
            var row=new Border{Background=active?Paint("Selected"):Brushes.Transparent,CornerRadius=new CornerRadius(7),
                Padding=new Thickness(10,10,6,10),Margin=new Thickness(0,1,0,1),Child=panel};
            Steps.Children.Add(row);
            if(active || failed) Dispatcher.InvokeAsync(()=>row.BringIntoView(),DispatcherPriority.Loaded);
        }
    }
    void Connected(bool ok) {
        connected=ok;
        LiveDot.Fill=ok?Brushes.MediumSpringGreen:Brushes.LightGray;
        Connection.Text=ok?"Terhubung":"Belum terhubung";
        Connection.Foreground=ok?Paint("Jade"):Paint("Muted");
        SetupMessage.Text=ok?"Frontend sudah terhubung.":"Periksa alamat lalu klik Hubungkan.";
        if(!ok)Hint.Text="Jalankan frontend lalu klik Hubungkan di Pengaturan.";
        else Hint.Text=Mode.SelectedIndex==0?"Data simulasi tidak mengubah penjualan Anda.":"API lokal memakai data akun uji dan dapat menyimpan hasil pelatihan.";
    }
    void ModeChanged() {
        bool live=Mode.SelectedIndex==1;
        Connected(false);Watch.IsChecked=false;
        Watch.IsEnabled=!live && project!=null;
        WatchHint.Visibility=project==null && !live?Visibility.Visible:Visibility.Collapsed;
        Watch.Visibility=live?Visibility.Collapsed:Visibility.Visible;
        LiveFields.Visibility=live?Visibility.Visible:Visibility.Collapsed;
        ModeHelp.Text=live?"Masuk manual dengan akun uji. Pelatihan menyimpan hasil ke backend.":"Simulasi memakai data fiktif selama 180 hari dan model XGBoost lokal.";
        ModeText.Text=live?"API lokal":"Simulasi lokal";
        RunLabel.Text=live?"Buka halaman login":"Jalankan simulasi";
    }
    void ReadyForLogin() {
        exploring=false;
        Landing.Visibility=Visibility.Hidden;
        Runner.Visibility=Visibility.Visible;
        SetRail(false);
        Again.Content="Jalankan uji";
        State.Text="Masuk manual dengan akun uji, lalu klik Jalankan uji.";
        if(Scripts.SelectedItem is Plan p)DrawSteps(p.Steps.Where(s=>s!="mobile").ToArray(),0,"");
        Proof.IsEnabled=false;
        Elapsed.Text="00:00";
    }
    void Present(FrameworkElement target) {
        exploring=false;
        Controls(!busy && cancel==null);
        Landing.Visibility=Visibility.Visible;
        Runner.Visibility=Visibility.Hidden;
        foreach(var el in new FrameworkElement[]{Choose,SettingsPage,HistoryPage})
            el.Visibility=target==el?Visibility.Visible:Visibility.Collapsed;
        Actions.Visibility=target==Choose?Visibility.Visible:Visibility.Collapsed;
        StartNav.Background=target==Choose?Paint("Selected"):Brushes.Transparent;
        if(target!=Choose)Watch.IsChecked=false;
    }
    internal void Home(object s,RoutedEventArgs e) {
        if(busy || cancel!=null)return;
        Present(Choose);
        if(api.Live && connected)RunLabel.Text="Buka halaman login";
    }
    void ShowSettings(object s,RoutedEventArgs e) {
        Present(SettingsPage);
        ThemeButton.Content=Shell.ThemeName;
    }
    void ThemeClick(object s,RoutedEventArgs e) {
        Shell.ToggleTheme(s,e); ThemeButton.Content=Shell.ThemeName;
        Connected(connected);
    }
    void Back(object s,RoutedEventArgs e){if(busy || cancel!=null)return;Watch.IsChecked=false;exploring=false;Shell.ShowLab(0);}
    void ExperimentHistory(object s,RoutedEventArgs e){Watch.IsChecked=false;Shell.ShowLab(2);}
    void ShowHistory(object s,RoutedEventArgs e) {
        Present(HistoryPage);Past.Children.Clear();
        try{
            foreach(var dir in Directory.EnumerateDirectories(results).OrderDescending().Take(100)){
                var file=Path.Combine(dir,"hasil.json");
                if(!File.Exists(file))continue;
                try{
                    using var doc=JsonDocument.Parse(File.ReadAllText(file));
                    var r=doc.RootElement;
                    var title=r.TryGetProperty("scenario",out var name)?name.ToString():"Pengujian";
                    var mode=r.GetProperty("mode").ToString()=="api"?"API lokal":"Simulasi";
                    var btn=new Button{Style=(Style)FindResource("Side"),Background=Paint("Wash"),
                        Content=$"{File.GetLastWriteTime(file):dd MMM yyyy  HH:mm}     {title}   ·   {mode}   ·   {r.GetProperty("status")}"};
                    btn.Click+=(_,_)=>OpenFolder(dir);
                    Past.Children.Add(btn);
                }catch(Exception ex) when(ex is IOException or JsonException or KeyNotFoundException or InvalidOperationException){continue;}
            }
            if(Past.Children.Count==0)Past.Children.Add(new TextBlock{Text="Belum ada pengujian. Mulai satu simulasi untuk melihat hasilnya di sini."});
        }catch(Exception ex){Past.Children.Add(new TextBlock{Text=ex.Message});}
    }

    // Windows CI only, on a clean local simulation with no customer data.
    async Task Capture(string tag) {
        if(!smoke || api.Live || Environment.GetEnvironmentVariable("GITHUB_ACTIONS")!="true")return;
        UpdateLayout();
        var bmp=new RenderTargetBitmap((int)ActualWidth,(int)ActualHeight,96,96,PixelFormats.Pbgra32);
        bmp.Render(this);
        if(tag=="pantau"){
            // HwndHost contents are a separate surface from the WPF visual tree.
            using var preview=new MemoryStream();
            await View.CoreWebView2.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,preview);
            preview.Position=0;
            var frame=BitmapFrame.Create(preview,BitmapCreateOptions.None,BitmapCacheOption.OnLoad);
            var layer=new DrawingVisual();
            using(var dc=layer.RenderOpen())dc.DrawImage(frame,new Rect(View.TranslatePoint(new Point(0,0),this),View.RenderSize));
            bmp.Render(layer);
        }
        var encoder=new JpegBitmapEncoder{QualityLevel=65};
        encoder.Frames.Add(BitmapFrame.Create(bmp));
        using var output=File.Create(Path.Combine(Path.GetTempPath(),"lab-"+tag+".jpg"));encoder.Save(output);
    }
}
