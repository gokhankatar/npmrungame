using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Graphics.Imaging;

namespace TranslatorCore;

/// <summary>Kırpılmış görüntü (BGRA, satırlar bitişik).</summary>
public sealed record Crop(byte[] Pixels, int Width, int Height);

/// <summary>Pencereye göre göreli alan (0-1).</summary>
public readonly record struct Region(double X, double Y, double W, double H);

/// <summary>Tek pencereyi Windows.Graphics.Capture ile yakalar. Oyuna dokunmaz: enjeksiyon ve bellek okuma yok.</summary>
public sealed class WindowCapture : IDisposable
{
    public static readonly Region Whole = new(0, 0, 1, 1);
    readonly IDirect3DDevice device;
    readonly Direct3D11CaptureFramePool pool;
    readonly GraphicsCaptureSession session;
    Windows.Graphics.SizeInt32 size;
    byte[] all = []; // 4K kare 33 MB: her karede yeniden ayrılmaz

    public WindowCapture(IntPtr hwnd)
    {
        device = CreateDevice();
        // TryCreateFromWindowId Windows 10'da yok; bu yol ikisinde de çalışır
        var interop = WinRT.ActivationFactory.Get("Windows.Graphics.Capture.GraphicsCaptureItem").AsInterface<ICaptureItemInterop>();
        var itemId = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
        var ptr = interop.CreateForWindow(hwnd, in itemId);
        GraphicsCaptureItem item;
        try { item = GraphicsCaptureItem.FromAbi(ptr); } finally { Marshal.Release(ptr); }
        size = item.Size;
        pool = Direct3D11CaptureFramePool.CreateFreeThreaded(device, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, size);
        session = pool.CreateCaptureSession(item);
        session.IsCursorCaptureEnabled = false;
        // Windows 10'da kapatılamaz: oyunun çevresinde ince sarı çizgi görünür
        if (Windows.Foundation.Metadata.ApiInformation.IsPropertyPresent("Windows.Graphics.Capture.GraphicsCaptureSession", "IsBorderRequired")) session.IsBorderRequired = false;
        session.StartCapture();
    }

    /// <summary>En yeni karenin istenen alanı; yeni kare yoksa null.</summary>
    public async Task<Crop?> GrabAsync(Region r)
    {
        Direct3D11CaptureFrame? frame = null;
        while (pool.TryGetNextFrame() is { } next) { frame?.Dispose(); frame = next; }
        if (frame is null) return null;
        using (frame)
        {
            if (frame.ContentSize.Width != size.Width || frame.ContentSize.Height != size.Height)
            {
                size = frame.ContentSize;
                pool.Recreate(device, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, size);
                return null;
            }
            using var bmp = await SoftwareBitmap.CreateCopyFromSurfaceAsync(frame.Surface, BitmapAlphaMode.Ignore);
            int w = bmp.PixelWidth, h = bmp.PixelHeight;
            if (all.Length != w * h * 4) all = new byte[w * h * 4];
            bmp.CopyToBuffer(all.AsBuffer());
            if (r == Whole) return new Crop(all, w, h); // sonraki Grab'a kadar geçerli
            int x0 = Math.Clamp((int)(r.X * w), 0, w - 1), y0 = Math.Clamp((int)(r.Y * h), 0, h - 1);
            int cw = Math.Clamp((int)(r.W * w), 1, w - x0), ch = Math.Clamp((int)(r.H * h), 1, h - y0);
            var cut = new byte[cw * ch * 4];
            for (int y = 0; y < ch; y++) Buffer.BlockCopy(all, ((y0 + y) * w + x0) * 4, cut, y * cw * 4, cw * 4);
            return new Crop(cut, cw, ch);
        }
    }

    public void Dispose() { session.Dispose(); pool.Dispose(); device.Dispose(); }

    [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICaptureItemInterop { IntPtr CreateForWindow(IntPtr window, in Guid iid); }

    static IDirect3DDevice CreateDevice()
    {
        const int hardware = 1; const uint bgra = 0x20, sdk = 7;
        Marshal.ThrowExceptionForHR(D3D11CreateDevice(IntPtr.Zero, hardware, IntPtr.Zero, bgra, IntPtr.Zero, 0, sdk, out var dev, out _, out var ctx));
        var dxgiId = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
        Marshal.ThrowExceptionForHR(Marshal.QueryInterface(dev, in dxgiId, out var dxgi));
        Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out var insp));
        try { return WinRT.MarshalInterface<IDirect3DDevice>.FromAbi(insp); }
        finally { foreach (var p in new[] { insp, dxgi, ctx, dev }) Marshal.Release(p); }
    }

    [DllImport("d3d11.dll")]
    static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software, uint flags, IntPtr levels, uint levelCount, uint sdk, out IntPtr device, out int level, out IntPtr context);
    [DllImport("d3d11.dll")]
    static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr inspectable);
}
