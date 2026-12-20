/** Puana göre oyuncu unvanı (Kart’taki Harbi Oyuncu vb.) */
export function playerCardTitleKey(score: number): string {
  const r = Number(score) || 0;
  if (r >= 95) return "panel.card.titleMythic";
  if (r >= 90) return "panel.card.titleLegend";
  if (r >= 80) return "panel.card.titleReal";
  if (r >= 70) return "panel.card.titleOnField";
  if (r >= 55) return "panel.card.titleWarmup";
  return "panel.card.titleRookie";
}
