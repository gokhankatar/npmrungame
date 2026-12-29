using System.Diagnostics;

namespace TranslatorCore;

/// <summary>Kesinleşen replik. At: Stopwatch anı.</summary>
public sealed record Line(string Text, long At, double CaptureMs, double OcrMs, Crop Image, Rectangle Box);

/// <summary>
/// Altyazı alanını izler. Görüntü değişmediyse OCR çalışmaz; metin iki okuma üst üste aynıysa kesinleşir
/// (daktilo efektinde yarım satır çevrilmesin).
/// </summary>
public sealed class SubtitleWatcher(WindowCapture capture, TextReader reader, Region region)
{
    const int FrameMs = 50;
    const double Same = 0.92;
    public int Frames, OcrRuns;

    public async Task RunAsync(Action<Line> onLine, CancellationToken stop, Action? onClear = null)
    {
        string prev = "", shown = "";
        ulong prevHash = 0; bool settled = false;
        while (!stop.IsCancellationRequested)
        {
            long t0 = Stopwatch.GetTimestamp();
            var crop = await capture.GrabAsync(region);
            double capMs = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            if (crop is not null)
            {
                Frames++;
                ulong hash = Hash(crop);
                if (hash != prevHash || !settled)
                {
                    prevHash = hash;
                    long t1 = Stopwatch.GetTimestamp();
                    var (text, box) = await reader.ReadAsync(crop);
                    double ocrMs = Stopwatch.GetElapsedTime(t1).TotalMilliseconds;
                    OcrRuns++;
                    string key = TextKey.Of(text);
                    settled = TextKey.Similarity(key, prev) >= Same;
                    if (settled && key.Length > 0 && TextKey.Similarity(key, shown) < Same)
                    {
                        shown = key;
                        onLine(new Line(text, Stopwatch.GetTimestamp(), capMs, ocrMs, crop, box));
                    }
                    if (settled && key.Length == 0 && shown.Length > 0) { shown = ""; onClear?.Invoke(); }
                    prev = key;
                }
            }
            int left = FrameMs - (int)Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            if (left > 0) await Task.Delay(left, CancellationToken.None);
        }
    }

    /// <summary>Parlak pikseller üzerinden 8x8 özet: arka plan oynasa da yazı aynıysa az değişir.</summary>
    static ulong Hash(Crop c)
    {
        Span<int> cell = stackalloc int[64];
        for (int y = 0; y < c.Height; y += 2)
        for (int x = 0; x < c.Width; x += 2)
        {
            int i = (y * c.Width + x) * 4;
            if (Math.Min(c.Pixels[i], Math.Min(c.Pixels[i + 1], c.Pixels[i + 2])) > 200) cell[y * 8 / c.Height * 8 + x * 8 / c.Width]++;
        }
        ulong h = 1469598103934665603;
        foreach (var n in cell) h = (h ^ (ulong)(n / 6)) * 1099511628211;
        return h;
    }
}
