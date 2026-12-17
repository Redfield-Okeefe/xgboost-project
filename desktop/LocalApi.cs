using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Playwright;

namespace SalestraLab;

internal sealed class LocalApi
{
    public string Model = "";
    public CancellationToken Token;
    public string? Error;
    public bool Live;
    public Uri Site = null!;
    readonly object user = new {id="lab",name="Penguji",email="lab@example.test"};
    const string id="1234567890abcdef12345678";
    public static bool Local(Uri u) => u.Scheme=="http" && (u.Host=="localhost" || u.Host=="127.0.0.1") && u.UserInfo=="";

    public async Task Route(IRoute route)
    {
        var req=route.Request;
        var uri=new Uri(req.Url);
        if(!Local(uri)) { await route.AbortAsync(); return; }
        var path=uri.AbsolutePath;
        var api=path.StartsWith("/api/",StringComparison.Ordinal);
        if(!api && uri.Authority==Site.Authority && req.Method=="GET" && req.ResourceType is not ("xhr" or "fetch"))
        {
            await route.ContinueAsync();
            return;
        }
        if(Live && api && (uri.Port==5000 || uri.Authority==Site.Authority)) {
            await route.ContinueAsync();
            return;
        }
        if(!api || Live) { await route.AbortAsync(); return; }
        object? result;
        int status=200;
        try {
            result = (req.Method,path[4..]) switch {
                ("OPTIONS",_) => new {},
                ("POST","/auth/login") => new {user,token="lab-simulation"},
                ("GET","/auth/me") => new {user},
                ("GET","/products") => new[]{new {_id=id,name="Kopi Susu",sku="KOPI-001",category="Minuman",price=17000,stock=150,minStock=5}},
                ("GET","/analytics/summary") => new {products=1,stockUnits=150,lowStock=0,revenue30d=0,sold30d=0,recentSales=Array.Empty<object>()},
                ("GET","/demo/status") => new {enabled=false,seeded=true,seeded90=true},
                ("GET","/analytics/top-products" or "/analytics/trend" or "/sales") => Array.Empty<object>(),
                ("GET","/sales/report") => new {items=Array.Empty<object>(),summary=new {count=0,revenue=0,units=0},pages=1},
                ("GET","/forecast/latest") => null,
                ("POST","/forecast/train") => await Train(req.PostData),
                _ => throw new InvalidOperationException("Rute simulasi tidak tersedia. "+path)
            };
        } catch(Exception e) {
            status=422;
            Error=e.Message;
            result=new {message=Error};
        }
        await route.FulfillAsync(new() {Status=status,ContentType="application/json",Body=JsonSerializer.Serialize(result),
            Headers=new Dictionary<string,string>{
                ["Access-Control-Allow-Origin"]=Site.GetLeftPart(UriPartial.Authority),
                ["Access-Control-Allow-Headers"]="authorization, content-type",
                ["Access-Control-Allow-Methods"]="OPTIONS, GET, POST"
            }});
    }

    async Task<JsonNode> Train(string? body)
    {
        var token=Token;
        token.ThrowIfCancellationRequested();
        var input=JsonNode.Parse(body!)!;
        var horizon=input["horizon"]!.GetValue<int>();
        if(input["productId"]!.ToString()!=id || horizon is not (7 or 14 or 30))
            throw new InvalidDataException("Produk atau horizon simulasi tidak valid.");
        var today=DateTime.UtcNow.AddHours(7).Date;
        var rows=Enumerable.Range(0,180).Select(i=>new {
            date=today.AddDays(i-180).ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture),
            quantity=15+i/20+i*13%5+(i%7>=5 ? 9:0)
        });
        var info=new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory,"python","python.exe")){
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardInputEncoding=new UTF8Encoding(false),
            StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8,
            WorkingDirectory=Path.GetDirectoryName(Model)!
        };
        foreach(var a in new[]{"-X","utf8","-B",Model}) info.ArgumentList.Add(a);
        using var limit=CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromSeconds(90));
        using var p=Process.Start(info)!;
        using var kill=limit.Token.Register(()=>{try{p.Kill(true);}catch(InvalidOperationException){}});
        var output=p.StandardOutput.ReadToEndAsync();
        var error=p.StandardError.ReadToEndAsync();
        await p.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new {rows,horizon}));
        p.StandardInput.Close();
        await p.WaitForExitAsync();
        limit.Token.ThrowIfCancellationRequested();
        if(p.ExitCode!=0) throw new InvalidDataException((await error).Trim());
        var result=JsonNode.Parse(await output)!;
        result["productName"]="Kopi Susu";
        result["productId"]=id;
        result["dataSource"]="Simulasi 180 hari";
        result["horizon"]=horizon;
        return result;
    }
}
