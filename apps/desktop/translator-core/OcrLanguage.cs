using Windows.Media.Ocr;

namespace TranslatorCore;

/// <summary>
/// Hangi Windows metin okuyucusu: İngilizce varsa o. Yoksa Latin harfli başka bir dil de okur ama daha çok hata yapar. Hiçbiri yoksa boş.
/// </summary>
public static class OcrLanguage
{
    public static string Best()
    {
        var tags = OcrEngine.AvailableRecognizerLanguages.Select(l => l.LanguageTag).ToList();
        return tags.FirstOrDefault(t => t == "en-US") ?? tags.FirstOrDefault(IsEnglish)
            ?? tags.FirstOrDefault(t => new Windows.Globalization.Language(t).Script == "Latn") ?? "";
    }

    public static bool IsEnglish(string tag) => tag.StartsWith("en", StringComparison.OrdinalIgnoreCase);
}
