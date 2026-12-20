/**
 * Uygulama sürümü: major.minor (gösterim v1.3)
 * Her bump +0.1 → 1.9 sonrası 2.0
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkgPath = resolve(root, "apps/web/package.json");
const lockPath = resolve(root, "package-lock.json");

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const parts = String(pkg.version || "1.0.0")
  .split(".")
  .map((n) => Number(n));
let major = Number.isFinite(parts[0]) ? parts[0] : 1;
let minor = Number.isFinite(parts[1]) ? parts[1] : 0;

minor += 1;
if (minor > 9) {
  major += 1;
  minor = 0;
}

const next = `${major}.${minor}.0`;
const prev = pkg.version;
pkg.version = next;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

try {
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  if (lock.packages?.["apps/web"]) lock.packages["apps/web"].version = next;
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
} catch {
  /* lock yoksa sorun değil */
}

console.log(`version ${prev} → ${next} (display v${major}.${minor})`);
