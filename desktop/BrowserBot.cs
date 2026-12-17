using Microsoft.Playwright;
using System.Globalization;
using System.IO;
using System.Text.Json;

namespace SalestraLab;

internal class BrowserBot(IPage page, LocalApi api, string product, Action<string> log, CancellationToken token)
{
    public static readonly string[] Actions=["login","dashboard","products","transaction","reports","prediction","forecast:7","forecast:14","forecast:30"];
    ILocator Role(AriaRole role,string name)=>page.GetByRole(role,new(){Name=name,Exact=true});
    ILocator Button(string name)=>Role(AriaRole.Button,name);
    ILocator Heading(string name)=>Role(AriaRole.Heading,name);
    async Task Point(ILocator target,string action)
    {
        token.ThrowIfCancellationRequested();
        log(action);
        await target.WaitForAsync();
        await target.ScrollIntoViewIfNeededAsync();
        await target.EvaluateAsync(@"el => {
            const r=el.getBoundingClientRect(), ring=document.createElement('div');
            Object.assign(ring.style,{position:'fixed',pointerEvents:'none',zIndex:2147483647,
              left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',
              outline:'3px solid #009a77',borderRadius:'7px',boxShadow:'0 0 0 6px #009a7726'});
            document.body.append(ring); setTimeout(()=>ring.remove(),650)
        }");
        await Task.Delay(550,token);
    }
    async Task Click(ILocator target,string action)
    {
        await Point(target,action);
        await target.ClickAsync();
    }
    async Task Navigate(string name)
    {
        var menu=Button("Buka menu");
        if(await menu.IsVisibleAsync()) await Click(menu,"Membuka menu");
        var link=Role(AriaRole.Navigation,"Menu utama").GetByRole(AriaRole.Link,new(){Name=name,Exact=true});
        await Click(link,"Membuka "+name);
    }

    public async Task Step(string step)
    {
        switch(step) {
            case "login":
                if(!api.Live) {
                    var email=page.GetByLabel("Alamat email");
                    await Point(email,"Mengisi akun simulasi");
                    await email.FillAsync("lab@example.test");
                    await page.GetByLabel("Password",new(){Exact=true}).FillAsync("Simulasi-123!");
                    await Click(Button("Masuk ke dashboard"),"Masuk ke dashboard");
                } else if(await page.GetByLabel("Alamat email").IsVisibleAsync()) {
                    throw new InvalidOperationException("Masuk dengan akun uji di browser, lalu jalankan lagi.");
                } else if(!await Heading("Ringkasan").IsVisibleAsync()) await Navigate("Ringkasan");
                await Heading("Ringkasan").WaitForAsync();
                break;
            case "dashboard":
                if(!await Heading("Ringkasan").IsVisibleAsync()) await Navigate("Ringkasan");
                await Point(page.GetByText("Pendapatan 30 Hari",new(){Exact=true}),"Memeriksa ringkasan penjualan");
                break;
            case "products":
                await Navigate("Produk & Stok");
                await Button("Tambah Produk").WaitForAsync();
                if(!api.Live) await Point(Button("Edit Kopi Susu").First,"Memeriksa produk simulasi");
                break;
            case "transaction":
                await Navigate("Transaksi");
                var quantity=page.GetByLabel("Jumlah terjual");
                await quantity.WaitForAsync();
                if(!api.Live) {
                    await Point(quantity,"Menguji 151 unit dengan stok 150");
                    await quantity.FillAsync("151");
                    await page.GetByText("Jumlah penjualan melebihi stok yang tersedia.").WaitForAsync();
                    if(!await Button("Simpan Transaksi").IsDisabledAsync()) throw new InvalidDataException("Transaksi melebihi stok masih bisa disimpan.");
                    await quantity.FillAsync("1");
                }
                break;
            case "reports":
                await Navigate("Laporan");
                await Heading("Riwayat transaksi").WaitForAsync();
                await Click(Button("Histori harian"),"Membuka histori harian");
                await Heading("Impor penjualan harian").WaitForAsync();
                break;
            case "prediction":
                await Navigate("Prediksi");
                await Heading("Jalankan model").WaitForAsync();
                break;
            default:
                if(!await Heading("Jalankan model").IsVisibleAsync()) await Navigate("Prediksi");
                await Forecast(int.Parse(step.Split(':')[1]));
                break;
        }
        await Task.Delay(350,token);
        if(await page.EvaluateAsync<bool>("document.documentElement.scrollWidth > innerWidth + 1"))
            throw new InvalidDataException("Konten melewati lebar layar.");
        if(!api.Live && api.Error!=null) throw new InvalidDataException(api.Error);
    }

    async Task Forecast(int days)
    {
        var picker=Role(AriaRole.Combobox,"Pilih produk");
        await picker.WaitForAsync();
        if(product.Length>0) {
            await Click(picker,"Memilih produk");
            await Click(Role(AriaRole.Option,product),"Konfirmasi produk");
        }
        await Click(Role(AriaRole.Combobox,"Horizon prediksi"),"Memilih horizon");
        await Click(Role(AriaRole.Option,days+" hari ke depan"),days+" hari ke depan");
        var train=Button("Latih & Prediksi");
        await Point(train,"Menjalankan XGBoost");
        if(!await train.IsEnabledAsync()) throw new InvalidDataException("Tidak ada produk siap dilatih.");
        var response=await page.RunAndWaitForResponseAsync(()=>train.ClickAsync(),
            r=>r.Request.Method=="POST" && new Uri(r.Url).AbsolutePath=="/api/forecast/train",new(){Timeout=105000});
        if(!response.Ok) throw new InvalidDataException(api.Error ?? "API pelatihan gagal (HTTP "+response.Status+"). Periksa histori produk.");
        using var doc=JsonDocument.Parse(await response.BodyAsync());
        var root=doc.RootElement;
        var metrics=root.GetProperty("metrics");
        var mae=metrics.GetProperty("mae").GetDouble();
        var predictions=root.GetProperty("predictions");
        if(root.GetProperty("horizon").GetInt32()!=days || predictions.GetArrayLength()!=days ||
           metrics.GetProperty("testCount").GetInt32()<=0 || !double.IsFinite(mae) || mae<0)
            throw new InvalidDataException("Horizon, jumlah observasi, atau MAE tidak valid.");
        var last=DateOnly.ParseExact(root.GetProperty("lastDataDate").GetString()!,"yyyy-MM-dd",CultureInfo.InvariantCulture);
        foreach(var row in predictions.EnumerateArray()) {
            last=last.AddDays(1);
            double n=row.GetProperty("quantity").GetDouble();
            if(!double.IsFinite(n) || n<0 || row.GetProperty("date").GetString()!=last.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture))
                throw new InvalidDataException("Urutan tanggal atau kuantitas prediksi tidak valid.");
        }
        await page.GetByText("XGBoost Regressor berhasil dilatih dan hasil evaluasi telah dihitung.").WaitForAsync();
        await Heading($"Evaluasi prediksi {days} hari").WaitForAsync();
        var value=page.Locator(".metric-card").Filter(new(){HasText="MAE satu langkah"}).Locator("strong");
        await Point(value,"Memeriksa MAE dan urutan tanggal");
        if(!double.TryParse(await value.InnerTextAsync(),NumberStyles.Float,CultureInfo.InvariantCulture,out var shown) ||
            !double.IsFinite(shown) || Math.Abs(shown-mae)>0.00501)
            throw new InvalidDataException("MAE di layar berbeda dengan hasil model.");
        log($"{days} hari · MAE {mae:0.00} unit · {metrics.GetProperty("testCount")} observasi uji");
    }
}
