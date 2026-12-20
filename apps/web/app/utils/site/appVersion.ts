/** package.json semver → panel gösterimi (v1.3) */

export function formatAppVersionLabel(semver: string | null | undefined) {
  const parts = String(semver || "1.0.0")
    .trim()
    .split(".")
    .map((n) => Number(n));
  const major = Number.isFinite(parts[0]) ? parts[0] : 1;
  const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
  return `v${major}.${minor}`;
}
