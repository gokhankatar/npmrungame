using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace TranslatorCore;

/// <summary>
/// Masaüstü uygulamasına giden olaylar (satır başına bir JSON):
/// screen {lines[]} (--screen: bütün ekran) · same (ekran son okumayla aynı) ·
/// window {x,y,w,h,visible} · line {text,key,x,y,w,h} (pencereye göre piksel) · clear · gone
/// ocr {lang,english} (başlarken) · error {code} ·
/// Oyun penceresi açılana kadar bekler, oyun kapanınca biter. Üst süreç kapanırsa (stdin biter) kendisi de kapanır.
/// </summary>
public static class EventStream
{
    static readonly Lock Gate = new();
    static void Send(object o) { lock (Gate) { Console.Out.WriteLine(JsonSerializer.Serialize(o)); Console.Out.Flush(); } }

    public static async Task<int> RunAsync(string process, string title, bool always, string region, string lang, Prep prep, int scale, bool screen)
    {
        using var stop = new CancellationTokenSource();
        _ = Task.Run(() => { while (Console.In.ReadLine() is not null) { } stop.Cancel(); });
        if (lang == "") { Send(new { t = "error", code = "ocr_language" }); return 2; }
        Send(new { t = "ocr", lang, english = OcrLanguage.IsEnglish(lang) });
        var n = region.Split(',').Select(s => double.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        var area = new Region(n[0], n[1], n[2], n[3]);
        IntPtr hwnd = 0;
        var waited = Stopwatch.StartNew();
        while (hwnd == 0 && !stop.IsCancellationRequested)
        {
            hwnd = Find(process, title);
            if (hwnd != 0) break;
            await Task.Delay(500);
            // Uygulama bizi oyun çalışırken başlatır; oyun penceresini açmadan kapandıysa bekleme
            if (title == "" && waited.Elapsed > TimeSpan.FromSeconds(10) && process.Split(',').All(p => Process.GetProcessesByName(p).Length == 0)) return 0;
        }
        if (hwnd == 0) return 0;

        using var cap = new WindowCapture(hwnd);
        var watch = screen ? WatchScreen(cap, new ScreenReader(lang), stop.Token) : new SubtitleWatcher(cap, new TextReader(lang, prep, scale), area).RunAsync(l =>
        {
            var r = Bounds(hwnd);
            Send(new { t = "line", text = l.Text, key = TextKey.Of(l.Text), x = (int)(area.X * r.Width) + l.Box.X, y = (int)(area.Y * r.Height) + l.Box.Y, w = l.Box.Width, h = l.Box.Height });
        }, stop.Token, () => Send(new { t = "clear" }));

        string last = "";
        while (!stop.IsCancellationRequested && IsWindow(hwnd) && !watch.IsCompleted)
        {
            var r = Bounds(hwnd); bool visible = always || GetForegroundWindow() == hwnd;
            string now = $"{r}{visible}";
            if (now != last) { last = now; Send(new { t = "window", x = r.X, y = r.Y, w = r.Width, h = r.Height, visible }); }
            await Task.Delay(100);
        }
        Send(new { t = "gone" });
        stop.Cancel(); await watch;
        return 0;
    }

    static async Task WatchScreen(WindowCapture cap, ScreenReader reader, CancellationToken stop)
    {
        string last = "";
        while (!stop.IsCancellationRequested)
        {
            long t0 = Stopwatch.GetTimestamp();
            if (await cap.GrabAsync(WindowCapture.Whole) is { } full)
            {
                var lines = await reader.ReadAsync(full);
                string now = string.Join("|", lines.Select(l => $"{l.key}@{l.x / 12},{l.y / 12}"));
                if (now == last) Send(new { t = "same" });
                else { last = now; Send(new { t = "screen", ms = (int)Stopwatch.GetElapsedTime(t0).TotalMilliseconds, lines }); }
            }
            else if (last != "") Send(new { t = "same" }); // yeni kare yok: ekran duruyor
            int left = 100 - (int)Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
            if (left > 0) await Task.Delay(left, CancellationToken.None);
        }
    }

    static IntPtr Find(string process, string title) =>
        title != "" ? FindWindow(null, title) : process.Split(',').SelectMany(Process.GetProcessesByName).Select(p => p.MainWindowHandle).FirstOrDefault(h => h != 0);

    /// <summary>Gölge hariç pencere dikdörtgeni (fiziksel piksel); yakalanan görüntüyle aynı alan.</summary>
    static Rectangle Bounds(IntPtr hwnd)
    {
        const int extendedFrameBounds = 9;
        return DwmGetWindowAttribute(hwnd, extendedFrameBounds, out var r, Marshal.SizeOf<Rect>()) == 0 ? Rectangle.FromLTRB(r.L, r.T, r.R, r.B) : Rectangle.Empty;
    }

    struct Rect { public int L, T, R, B; }
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out Rect r, int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string? cls, string title);
}
