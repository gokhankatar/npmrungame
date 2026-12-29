using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;

namespace TranslatorCore;

/// <summary>Raw: olduğu gibi · Gray: gri · Bright: yalnız parlak ve renksiz (beyaz) yazı siyaha, gerisi beyaza.</summary>
public enum Prep { Raw, Gray, Bright }

/// <summary>Okunan metin ve kırpılan alan içindeki yeri (piksel).</summary>
public sealed record ReadResult(string Text, Rectangle Box);

public sealed class TextReader(string language, Prep prep, int scale)
{
    readonly OcrEngine engine = OcrEngine.TryCreateFromLanguage(new Language(language))
        ?? throw new InvalidOperationException($"OCR dili kurulu değil: {language}");

    public async Task<ReadResult> ReadAsync(Crop c)
    {
        var p = Prepare(c, prep, scale);
        using var bmp = SoftwareBitmap.CreateCopyFromBuffer(p.Pixels.AsBuffer(), BitmapPixelFormat.Bgra8, p.Width, p.Height, BitmapAlphaMode.Ignore);
        var r = await engine.RecognizeAsync(bmp);
        var box = Rectangle.Empty;
        foreach (var b in r.Lines.SelectMany(l => l.Words).Select(x => x.BoundingRect))
        {
            var one = Rectangle.FromLTRB((int)(b.Left / scale), (int)(b.Top / scale), (int)(b.Right / scale) + 1, (int)(b.Bottom / scale) + 1);
            box = box.IsEmpty ? one : Rectangle.Union(box, one);
        }
        return new ReadResult(string.Join(" ", r.Lines.Select(l => l.Text)), box);
    }

    public static Crop Prepare(Crop c, Prep prep, int scale)
    {
        int w = c.Width * scale, h = c.Height * scale;
        var o = new byte[w * h * 4];
        Span<int> v = stackalloc int[3];
        for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++)
        {
            // Çift doğrusal büyütme: harf kenarları yumuşak kalır
            double fx = Math.Clamp((x + .5) / scale - .5, 0, c.Width - 1), fy = Math.Clamp((y + .5) / scale - .5, 0, c.Height - 1);
            int x0 = (int)fx, y0 = (int)fy, x1 = Math.Min(x0 + 1, c.Width - 1), y1 = Math.Min(y0 + 1, c.Height - 1);
            double ax = fx - x0, ay = fy - y0;
            int d = (y * w + x) * 4;
            for (int k = 0; k < 3; k++)
            {
                double a = c.Pixels[(y0 * c.Width + x0) * 4 + k] * (1 - ax) + c.Pixels[(y0 * c.Width + x1) * 4 + k] * ax;
                double b = c.Pixels[(y1 * c.Width + x0) * 4 + k] * (1 - ax) + c.Pixels[(y1 * c.Width + x1) * 4 + k] * ax;
                v[k] = (int)(a * (1 - ay) + b * ay);
            }
            if (prep != Prep.Raw)
            {
                int g = (v[0] * 29 + v[1] * 150 + v[2] * 77) >> 8;
                if (prep == Prep.Bright)
                {
                    int min = Math.Min(v[0], Math.Min(v[1], v[2]));
                    g = min <= 150 ? 255 : min >= 225 ? 0 : 255 - (min - 150) * 255 / 75;
                }
                v[0] = v[1] = v[2] = g;
            }
            o[d] = (byte)v[0]; o[d + 1] = (byte)v[1]; o[d + 2] = (byte)v[2]; o[d + 3] = 255;
        }
        return new Crop(o, w, h);
    }
}

public static class TextKey
{
    /// <summary>Çeviri hafızası anahtarı: küçük harf, yalnız harf/rakam, tek boşluk.</summary>
    public static string Of(string s)
    {
        var b = new StringBuilder();
        foreach (var ch in s.ToLowerInvariant())
            if (char.IsLetterOrDigit(ch)) b.Append(ch);
            else if (ch is not ('\'' or '’') && b.Length > 0 && b[^1] != ' ') b.Append(' ');
        return b.ToString().Trim();
    }

    /// <summary>0-1 benzerlik (Levenshtein).</summary>
    public static double Similarity(string a, string b)
    {
        if (a.Length == 0 && b.Length == 0) return 1;
        var prev = Enumerable.Range(0, b.Length + 1).ToArray();
        for (int i = 1; i <= a.Length; i++)
        {
            var cur = new int[b.Length + 1]; cur[0] = i;
            for (int j = 1; j <= b.Length; j++)
                cur[j] = Math.Min(Math.Min(cur[j - 1], prev[j]) + 1, prev[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
            prev = cur;
        }
        return 1 - prev[b.Length] / (double)Math.Max(a.Length, b.Length);
    }
}
