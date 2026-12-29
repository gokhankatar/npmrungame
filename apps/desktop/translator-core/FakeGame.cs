using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Text;

namespace TranslatorCore;

public sealed record Scene(string Name, string Font, float Size, bool Moving, bool Typewriter);

/// <summary>Oyun taklidi: hareketli ve renkli arka plan üstünde metni bilinen altyazılar. Yalnızca ölçüm için.</summary>
public sealed class FakeGame : Form
{
    readonly Bitmap back = new(1600, 720);
    readonly System.Windows.Forms.Timer timer = new() { Interval = 15 };
    Scene scene = new("", "Arial", 30, false, false);
    string text = ""; long shownAt; int tick;

    public FakeGame()
    {
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual;
        ClientSize = new Size(1280, 720); Location = new Point(40, 40); Text = "npmrungame olcum"; ShowInTaskbar = false; DoubleBuffered = true;
        var rnd = new Random(7);
        using var g = Graphics.FromImage(back);
        g.SmoothingMode = SmoothingMode.AntiAlias; g.Clear(Color.FromArgb(40, 90, 60));
        for (int i = 0; i < 420; i++)
        {
            using var b = new SolidBrush(Color.FromArgb(rnd.Next(90, 255), rnd.Next(256), rnd.Next(256), rnd.Next(256)));
            int s = rnd.Next(10, 130); g.FillEllipse(b, rnd.Next(-40, 1600), rnd.Next(-40, 720), s, s);
        }
        timer.Tick += (_, _) => { tick++; Invalidate(); };
        timer.Start();
    }
    protected override bool ShowWithoutActivation => true;

    /// <summary>Metni gösterir; tamamının ekranda olduğu anı döndürür.</summary>
    public long Say(Scene s, string line) => Invoke(() =>
    {
        scene = s; text = line; shownAt = Stopwatch.GetTimestamp(); Refresh();
        return shownAt + (s.Typewriter ? (long)(line.Length / CharsPerSec * Stopwatch.Frequency) : 0);
    });
    public static void RunDemo()
    {
        string[] lines = ["The Glade of Dreams is in danger again!", "We have slept for a hundred years, old friend.", "", "Quick, grab the Lums before they fly away!", "You'll need more than luck to beat this dragon.", "Quick, grab the Lums before they fly away!"];
        var f = new FakeGame { Text = "npmrungame demo" };
        f.Shown += (_, _) => new Thread(() =>
        {
            Thread.Sleep(2500);
            foreach (var l in lines) { f.Say(new("", "Arial", 32, true, false), l); Thread.Sleep(l == "" ? 900 : 3500); }
            f.Invoke(f.Close);
        }) { IsBackground = true }.Start();
        Application.Run(f);
    }
    const double CharsPerSec = 90;

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        int dx = scene.Moving ? tick * 4 % 320 : 0;
        g.DrawImage(back, -dx, 0, 1600, 720);
        int n = scene.Typewriter ? Math.Min(text.Length, (int)(Stopwatch.GetElapsedTime(shownAt).TotalSeconds * CharsPerSec)) : text.Length;
        if (n == 0) return;
        g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAlias;
        using var path = new GraphicsPath();
        using var family = new FontFamily(scene.Font);
        using var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        path.AddString(text[..n], family, (int)FontStyle.Bold, scene.Size, new RectangleF(160, 560, 960, 130), fmt);
        using var pen = new Pen(Color.Black, scene.Size / 6) { LineJoin = LineJoin.Round };
        g.DrawPath(pen, path); g.FillPath(Brushes.White, path);
    }
}
