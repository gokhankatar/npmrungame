/**
 * Bu yılın bağlı platform saat toplamı (Steam + PlayStation + Xbox + Epic + Nintendo).
 * PanelPeriodSummary hesaplar; PanelGoalsStreak gösterir.
 */
export function usePlatformYearHours() {
  return useState("platform-year-hours", () => ({
    loading: true,
    total: 0,
    linked: false,
  }));
}
