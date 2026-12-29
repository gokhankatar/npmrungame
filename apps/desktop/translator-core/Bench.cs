using System.Diagnostics;
using System.Drawing.Imaging;
using System.Globalization;
using System.Runtime.InteropServices;

namespace TranslatorCore;

/// <summary>Ucu ucuna ölçüm: metni bilinen sahte oyun penceresi → yakala → oku. ~1 dakika sürer.</summary>
public static class Bench
{
    static readonly string[] Lines =
    [
        "The Glade of Dreams is in danger again!", "We have slept for a hundred years, old friend.", "Quick, grab the Lums before they fly away!",
        "Those nightmares have captured all ten princesses.", "I can't believe it... the castle is on fire!", "Follow me, and don't look down.",
        "Teensies everywhere are counting on you.", "What was that noise? It came from below.", "You'll need more than luck to beat this dragon.",
        "Jump on the rope and hold on tight!", "The Dark Teensy has escaped through the painting.", "Well done! Only 47 more to rescue.",
    ];
    static readonly Scene[] Scenes =
    [
        new("net yazı, sabit arka plan", "Arial", 34, false, false), new("net yazı, hareketli arka plan", "Arial", 34, true, false),
        new("küçük yazı, hareketli", "Arial", 21, true, false), new("çizgi film fontu, hareketli", "Comic Sans MS", 32, true, false),
        new("daktilo efekti, hareketli", "Arial", 30, true, true),
    ];
    static readonly Region Area = new(.1, .76, .8, .22);

    public static async Task RunAsync(string outDir, string lang, Prep prep, int scale)
    {
        Directory.CreateDirectory(outDir);
        FakeGame? game = null; IntPtr hwnd = 0; var ready = new ManualResetEventSlim();
        var ui = new Thread(() => { game = new FakeGame(); game.Shown += (_, _) => { hwnd = game.Handle; ready.Set(); }; Application.Run(game); });
        ui.SetApartmentState(ApartmentState.STA); ui.Start(); ready.Wait();
        await Task.Delay(400);
        using var cap = new WindowCapture(hwnd);
        var watcher = new SubtitleWatcher(cap, new TextReader(lang, prep, scale), Area);
        var got = new List<Line>(); using var stop = new CancellationTokenSource();
        var loop = Task.Run(() => watcher.RunAsync(l => { lock (got) got.Add(l); }, stop.Token));
        var crops = new List<(Scene s, string truth, Crop crop)>();
        Console.WriteLine($"CANLI  dil={lang} hazirlik={prep} buyutme={scale}x");
        foreach (var s in Scenes)
        {
            var lat = new List<double>(); var acc = new List<double>(); int missed = 0, extra = 0; var capMs = new List<double>(); var ocrMs = new List<double>();
            foreach (var truth in Lines)
            {
                lock (got) got.Clear();
                long at = game!.Say(s, truth);
                await Task.Delay(s.Typewriter ? 1250 : 750);
                Line[] mine; lock (got) mine = [.. got];
                var best = mine.OrderByDescending(l => TextKey.Similarity(TextKey.Of(l.Text), TextKey.Of(truth))).FirstOrDefault();
                double sim = best is null ? 0 : TextKey.Similarity(TextKey.Of(best.Text), TextKey.Of(truth));
                if (sim < .6) { missed++; continue; }
                extra += mine.Length - 1; acc.Add(sim); capMs.Add(best!.CaptureMs); ocrMs.Add(best.OcrMs);
                lat.Add((best.At - at) * 1000.0 / Stopwatch.Frequency); crops.Add((s, truth, best.Image));
            }
            Console.WriteLine($"  {s.Name,-32} okunan {Lines.Length - missed}/{Lines.Length}  dogruluk %{Avg(acc) * 100:F1}  birebir {acc.Count(a => a == 1)}  gecikme ort {Avg(lat):F0} / en kotu {(lat.Count > 0 ? lat.Max() : 0):F0} ms  (yakala {Avg(capMs):F1}, oku {Avg(ocrMs):F1})  fazladan {extra}");
        }
        stop.Cancel(); await loop;
        Console.WriteLine($"  kare {watcher.Frames}, OCR calisan {watcher.OcrRuns}");
        game!.Invoke(game.Close);

        Console.WriteLine("AYNI GORUNTULERDE AYAR KARSILASTIRMASI (birebir okunan / toplam, dogruluk, ms)");
        foreach (var l in new[] { "en-US", "tr" })
        foreach (var p in Enum.GetValues<Prep>())
        foreach (var k in new[] { 1, 2 })
        {
            TextReader r; try { r = new TextReader(l, p, k); } catch (InvalidOperationException) { continue; }
            var sims = new List<double>(); var ms = new List<double>();
            foreach (var (_, truth, crop) in crops)
            {
                long t = Stopwatch.GetTimestamp(); var txt = (await r.ReadAsync(crop)).Text; ms.Add(Stopwatch.GetElapsedTime(t).TotalMilliseconds);
                sims.Add(TextKey.Similarity(TextKey.Of(txt), TextKey.Of(truth)));
            }
            Console.WriteLine($"  {l,-6} {p,-7} {k}x  {sims.Count(x => x == 1)}/{sims.Count}  %{Avg(sims) * 100:F1}  {Avg(ms):F1} ms");
        }
        foreach (var (g, i) in crops.GroupBy(c => c.s.Name).Select((g, i) => (g, i))) Save(g.First().crop, Path.Combine(outDir, $"sahne{i + 1}.png"));
    }

    static double Avg(List<double> v) => v.Count == 0 ? 0 : v.Average();

    public static void Save(Crop c, string path)
    {
        using var b = new Bitmap(c.Width, c.Height, PixelFormat.Format32bppRgb);
        var d = b.LockBits(new Rectangle(0, 0, c.Width, c.Height), ImageLockMode.WriteOnly, b.PixelFormat);
        Marshal.Copy(c.Pixels, 0, d.Scan0, c.Pixels.Length); b.UnlockBits(d); b.Save(path, ImageFormat.Png);
    }
}
