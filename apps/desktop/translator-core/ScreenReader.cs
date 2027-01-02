using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;

namespace TranslatorCore;

/// <summary>Ekrandaki bir satır: metin, pencereye göre yeri (piksel), zemin ve yazı rengi (#rrggbb).</summary>
public sealed record ScreenLine(string text, string key, int x, int y, int w, int h, string bg, string fg);

/// <summary>
/// Bütün ekranı okur (menüler dahil). Görüntü ~1080p'ye küçültülür; iki geçiş yapılır: olduğu gibi (renkli menü yazısı)
/// ve yalnız parlak yazı (hareketli sahne üstündeki beyaz altyazı). OCR bir satırı kaçırdıysa ama yazının pikselleri yerindeyse satır korunur.
/// </summary>
public sealed class ScreenReader(string language)
{
    readonly OcrEngine a = OcrEngine.TryCreateFromLanguage(new Language(language)) ?? throw new InvalidOperationException($"OCR dili kurulu değil: {language}");
    readonly OcrEngine b = OcrEngine.TryCreateFromLanguage(new Language(language))!;

    /// <summary>Yazının kendi piksellerinden örnek (küçültülmüş görüntüde) ve o anki renkleri.</summary>
    sealed record Ink(ScreenLine Line, int Width, (int I, byte B, byte G, byte R)[] Dots);
    List<Ink> previous = [];

    public async Task<List<ScreenLine>> ReadAsync(Crop full)
    {
        int k = Math.Max(1, (int)Math.Round(full.Height / 1080.0));
        var (raw, bright) = Shrink(full, k);
        var both = await Task.WhenAll(Task.Run(() => Ocr(a, raw)), Task.Run(() => Ocr(b, bright)));
        var lines = new List<ScreenLine>();
        var inks = new List<Ink>();
        // Aynı yerde iki okuma varsa ikisi de gider; hafızada karşılığı olan kazanır
        foreach (var (text, r) in both.SelectMany(x => x))
        {
            var key = TextKey.Of(text);
            if (key.Length < 2 || lines.Any(l => l.key == key && Math.Abs(l.y - r.Y * k) < r.Height * k)) continue;
            var (bg, fg, dots) = Colors(raw, r);
            var line = new ScreenLine(text, key, r.X * k, r.Y * k, r.Width * k, r.Height * k, bg, fg);
            lines.Add(line);
            inks.Add(new Ink(line, raw.Width, dots));
        }
        foreach (var p in previous)
        {
            if (lines.Any(l => l.x < p.Line.x + p.Line.w && p.Line.x < l.x + l.w && l.y < p.Line.y + p.Line.h && p.Line.y < l.y + l.h) || !StillThere(p, raw)) continue;
            lines.Add(p.Line);
            inks.Add(p);
        }
        previous = inks;
        return lines;
    }

    /// <summary>Yazının örnek noktalarının çoğu aynı renkteyse yazı ekranda duruyordur.</summary>
    static bool StillThere(Ink p, Crop c)
    {
        if (p.Width != c.Width || p.Dots.Length < 8) return false;
        int same = 0;
        foreach (var (i, b, g, r) in p.Dots)
        {
            if (i + 2 >= c.Pixels.Length) return false;
            if (Math.Abs(c.Pixels[i] - b) + Math.Abs(c.Pixels[i + 1] - g) + Math.Abs(c.Pixels[i + 2] - r) < 60) same++;
        }
        return same >= p.Dots.Length * 0.85;
    }

    static async Task<List<(string, Rectangle)>> Ocr(OcrEngine e, Crop c)
    {
        using var bmp = SoftwareBitmap.CreateCopyFromBuffer(c.Pixels.AsBuffer(), BitmapPixelFormat.Bgra8, c.Width, c.Height, BitmapAlphaMode.Ignore);
        var res = await e.RecognizeAsync(bmp);
        var list = new List<(string, Rectangle)>();
        foreach (var l in res.Lines)
        {
            // OCR yan yana duran ayrı yazıları tek satır sayabiliyor: büyük boşlukta böl
            var part = new List<OcrWord>();
            void Flush()
            {
                if (part.Count == 0) return;
                double x0 = part.Min(w => w.BoundingRect.Left), y0 = part.Min(w => w.BoundingRect.Top), x1 = part.Max(w => w.BoundingRect.Right), y1 = part.Max(w => w.BoundingRect.Bottom);
                list.Add((string.Join(" ", part.Select(w => w.Text)), Rectangle.FromLTRB((int)x0, (int)y0, (int)x1 + 1, (int)y1 + 1)));
                part.Clear();
            }
            foreach (var w in l.Words)
            {
                if (part.Count > 0 && w.BoundingRect.Left - part[^1].BoundingRect.Right > 1.6 * Math.Max(w.BoundingRect.Height, part[^1].BoundingRect.Height)) Flush();
                part.Add(w);
            }
            Flush();
        }
        return list;
    }

    static (Crop raw, Crop bright) Shrink(Crop c, int k)
    {
        int w = c.Width / k, h = c.Height / k, n = k * k;
        byte[] raw = new byte[w * h * 4], bright = new byte[w * h * 4];
        Parallel.For(0, h, new ParallelOptions { MaxDegreeOfParallelism = 4 }, y =>
        {
            for (int x = 0; x < w; x++)
            {
                int s0 = 0, s1 = 0, s2 = 0;
                for (int j = 0; j < k; j++)
                {
                    int i = ((y * k + j) * c.Width + x * k) * 4;
                    for (int m = 0; m < k; m++, i += 4) { s0 += c.Pixels[i]; s1 += c.Pixels[i + 1]; s2 += c.Pixels[i + 2]; }
                }
                s0 /= n; s1 /= n; s2 /= n;
                int d = (y * w + x) * 4, min = Math.Min(s0, Math.Min(s1, s2));
                raw[d] = (byte)s0; raw[d + 1] = (byte)s1; raw[d + 2] = (byte)s2; raw[d + 3] = 255;
                byte g = (byte)(min <= 150 ? 255 : min >= 225 ? 0 : 255 - (min - 150) * 255 / 75);
                bright[d] = bright[d + 1] = bright[d + 2] = g; bright[d + 3] = 255;
            }
        });
        return (new Crop(raw, w, h), new Crop(bright, w, h));
    }

    /// <summary>Zemin: kutunun hemen dışındaki pikseller. Yazı: kutu içinde zemine en uzak pikseller.</summary>
    static (string, string, (int, byte, byte, byte)[]) Colors(Crop c, Rectangle r)
    {
        long b0 = 0, b1 = 0, b2 = 0; int n = 0;
        int l = Math.Max(0, r.Left - 4), t = Math.Max(0, r.Top - 4), rr = Math.Min(c.Width - 1, r.Right + 4), bb = Math.Min(c.Height - 1, r.Bottom + 4);
        void Add(int x, int y) { int i = (y * c.Width + x) * 4; b0 += c.Pixels[i]; b1 += c.Pixels[i + 1]; b2 += c.Pixels[i + 2]; n++; }
        for (int x = l; x <= rr; x += 2) { Add(x, t); Add(x, bb); }
        for (int y = t; y <= bb; y += 2) { Add(l, y); Add(rr, y); }
        int m0 = (int)(b0 / n), m1 = (int)(b1 / n), m2 = (int)(b2 / n);
        var px = new List<(int d, int i)>();
        for (int y = r.Top; y < Math.Min(r.Bottom, c.Height); y += 2)
        for (int x = r.Left; x < Math.Min(r.Right, c.Width); x += 2)
        { int i = (y * c.Width + x) * 4; px.Add((Math.Abs(c.Pixels[i] - m0) + Math.Abs(c.Pixels[i + 1] - m1) + Math.Abs(c.Pixels[i + 2] - m2), i)); }
        var top = px.OrderByDescending(p => p.d).Take(Math.Max(1, px.Count / 12)).ToList();
        int F(int o) => (int)top.Average(p => c.Pixels[p.i + o]);
        return ($"#{m2:x2}{m1:x2}{m0:x2}", $"#{F(2):x2}{F(1):x2}{F(0):x2}",
            [.. Enumerable.Range(0, Math.Min(48, top.Count)).Select(j => top[j * top.Count / Math.Min(48, top.Count)].i).Select(i => (i, c.Pixels[i], c.Pixels[i + 1], c.Pixels[i + 2]))]);
    }
}
