using System.Diagnostics;
using System.Globalization;
using System.Text;
using TranslatorCore;
using TextReader = TranslatorCore.TextReader;

// translator-core bench [--lang en-US] [--prep Bright] [--scale 1]
// translator-core demo   (oyun taklidi pencere, ~20 sn)
// translator-core events --process <ad> | --title <pencere adı> [--always]   → satır satır JSON; masaüstü uygulaması bunu okur
// events: birden fazla süreç adı virgülle; okuyacak dil yoksa {"t":"error","code":"ocr_language"}
// translator-core watch --process witcher3 [--region 0.1,0.76,0.8,0.22] [--lang …] [--prep …] [--scale …]
Console.OutputEncoding = Encoding.UTF8;
string Opt(string name, string def) { int i = Array.IndexOf(args, "--" + name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : def; }
var lang = Opt("lang", OcrLanguage.Best());
#if TOOLS
var outDir = Opt("out", "out");
#endif
var prep = Enum.Parse<Prep>(Opt("prep", "Bright"), true); var scale = int.Parse(Opt("scale", "1"));

switch (args.FirstOrDefault())
{
#if TOOLS
    case "bench":
        await Bench.RunAsync(outDir, lang, prep, scale);
        return 0;
    case "demo":
        var demo = new Thread(FakeGame.RunDemo); demo.SetApartmentState(ApartmentState.STA); demo.Start(); demo.Join();
        return 0;
#endif
    case "events":
        return await EventStream.RunAsync(Opt("process", ""), Opt("title", ""), args.Contains("--always"), Opt("region", "0.1,0.76,0.8,0.22"), lang, prep, scale, args.Contains("--screen"));
#if TOOLS
    case "read": // read --image <png>: tek görüntüde ölçüm
        using (var img = new Bitmap(Opt("image", "")))
        {
            var d = img.LockBits(new Rectangle(0, 0, img.Width, img.Height), System.Drawing.Imaging.ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format32bppRgb);
            var px = new byte[img.Width * img.Height * 4]; System.Runtime.InteropServices.Marshal.Copy(d.Scan0, px, 0, px.Length); img.UnlockBits(d);
            var sr = new ScreenReader(lang); var full = new Crop(px, img.Width, img.Height);
            await sr.ReadAsync(full); long t = Stopwatch.GetTimestamp(); const int runs = 5; List<ScreenLine> r = [];
            for (int i = 0; i < runs; i++) r = await sr.ReadAsync(full);
            Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { t = "screen", ms = (int)(Stopwatch.GetElapsedTime(t).TotalMilliseconds / runs), lines = r }));
        }
        return 0;
    case "watch":
        var n = Opt("region", "0.1,0.76,0.8,0.22").Split(',').Select(s => double.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        var hwnd = Process.GetProcessesByName(Opt("process", "")).Select(p => p.MainWindowHandle).FirstOrDefault(h => h != 0);
        if (hwnd == 0) { Console.Error.WriteLine("Oyun penceresi bulunamadı"); return 1; }
        Directory.CreateDirectory(outDir);
        using (var cap = new WindowCapture(hwnd))
        using (var csv = new StreamWriter(Path.Combine(outDir, "replikler.csv"), false, new UTF8Encoding(true)) { AutoFlush = true })
        {
            var stop = new CancellationTokenSource(); Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop.Cancel(); };
            csv.WriteLine("no;saat;yakala_ms;oku_ms;metin"); int no = 0;
            await new SubtitleWatcher(cap, new TextReader(lang, prep, scale), new TranslatorCore.Region(n[0], n[1], n[2], n[3])).RunAsync(l =>
            {
                no++; Bench.Save(l.Image, Path.Combine(outDir, $"{no:D4}.png"));
                csv.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{no};{DateTime.Now:HH:mm:ss.fff};{l.CaptureMs:F1};{l.OcrMs:F1};\"{l.Text.Replace("\"", "\"\"")}\""));
                Console.WriteLine($"{no}: {l.Text}");
            }, stop.Token);
        }
        return 0;
#endif
    default:
        Console.Error.WriteLine("Kullanım: translator-core bench | demo | events --process <ad> | watch --process <ad>");
        return 1;
}
