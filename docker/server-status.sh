#!/usr/bin/env bash
# Sunucu durumu: 5 dakikada bir (systemd zamanlayıcısı) işlemci, bellek, disk, konteynerler ve
# SSH güvenliğini (fail2ban) toplar, Redis'e "server:status:v1" anahtarıyla yazar. Site yalnızca
# sahibine gösterir (/dashboard/sunucu). Kurulum: docker/server-status.md
set -euo pipefail

REDIS="${REDIS_CONTAINER:-npmrungame-redis-1}"
HIST=/var/lib/npmrungame-status/hist.json
mkdir -p "$(dirname "$HIST")"

python3 - "$HIST" <<'PY' | docker exec -i "$REDIS" redis-cli -x SETEX server:status:v1 1200 >/dev/null
import json, os, re, subprocess, sys, time

hist_path = sys.argv[1]
sh = lambda cmd: subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=20).stdout

def cpu_pct():
    def snap():
        v = [int(x) for x in open("/proc/stat").readline().split()[1:]]
        return sum(v), v[3] + v[4]
    t1, i1 = snap(); time.sleep(1); t2, i2 = snap()
    return round(100 * (1 - (i2 - i1) / max(1, t2 - t1)), 1)

mem = {l.split(":")[0]: int(l.split()[1]) * 1024 for l in open("/proc/meminfo")}
st = os.statvfs("/")
disk_total, disk_free = st.f_blocks * st.f_frsize, st.f_bavail * st.f_frsize

# Ana ağ arayüzü: en çok trafik alan (lo hariç), açılıştan beri toplam bayt
net = {"rx": 0, "tx": 0}
for line in open("/proc/net/dev").readlines()[2:]:
    name, data = line.split(":", 1)
    if name.strip() in ("lo",) or name.strip().startswith(("docker", "br-", "veth")):
        continue
    f = data.split()
    if int(f[0]) > net["rx"]:
        net = {"rx": int(f[0]), "tx": int(f[8])}

UNITS = {"b": 1, "kib": 1024, "mib": 1024**2, "gib": 1024**3, "kb": 1000, "mb": 1000**2, "gb": 1000**3}
def size(t):
    m = re.match(r"([\d.]+)\s*([a-z]+)", t.strip().lower())
    return int(float(m.group(1)) * UNITS.get(m.group(2), 1)) if m else 0

# Konteyner başına işlemci (% tek çekirdeğe göre) ve bellek
stats = {}
for line in sh("docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'").splitlines():
    n, c, m = (line.split("\t") + ["", "", ""])[:3]
    try:
        stats[n] = {"cpu": round(float(c.strip().rstrip("%") or 0), 1), "mem": size(m.split("/")[0])}
    except ValueError:
        pass

containers = []
for line in sh("docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}'").splitlines():
    n, s, img = (line.split("\t") + ["", "", ""])[:3]
    health = "healthy" if "(healthy)" in s else "unhealthy" if "unhealthy" in s else "up" if s.startswith("Up") else "down"
    containers.append({"name": n, "status": s, "image": img, "health": health, **stats.get(n, {})})

images = 0
for line in sh("docker system df --format '{{.Type}}\t{{.Size}}'").splitlines():
    if line.startswith("Images"):
        images = line.split("\t")[1]

# SSH güvenliği
f2b = sh("fail2ban-client status sshd 2>/dev/null")
num = lambda label: int((re.search(label + r":\s*(\d+)", f2b) or [0, 0])[1])
banned_ips = (re.search(r"Banned IP list:\s*(.*)", f2b) or [0, ""])[1].split()
journal = sh("journalctl -u ssh --since '-24h' --no-pager -o cat 2>/dev/null")
fails = re.findall(r"(?:Invalid user \S* from|Failed \S+ for (?:invalid user )?\S+ from|Connection closed by authenticating user \S+) (\d+\.\d+\.\d+\.\d+)", journal)
mask = lambda ip: ".".join(ip.split(".")[:3]) + ".x"
top = {}
for ip in fails:
    top[mask(ip)] = top.get(mask(ip), 0) + 1

now = int(time.time() * 1000)
cpu = cpu_pct()
mem_used = mem["MemTotal"] - mem["MemAvailable"]
# Son 24 saat (5 dk aralık, 288 ölçüm)
try:
    hist = json.load(open(hist_path))
except Exception:
    hist = []
hist = [h for h in hist if now - h[0] < 24 * 3600_000] + [[now, cpu, round(100 * mem_used / mem["MemTotal"], 1)]]
json.dump(hist[-288:], open(hist_path, "w"))

print(json.dumps({
    "atMs": now,
    "host": os.uname().nodename,
    "uptimeS": int(float(open("/proc/uptime").read().split()[0])),
    "load": [float(x) for x in open("/proc/loadavg").read().split()[:3]],
    "cpus": os.cpu_count(),
    "cpuPct": cpu,
    "mem": {"total": mem["MemTotal"], "used": mem_used},
    "swap": {"total": mem.get("SwapTotal", 0), "used": mem.get("SwapTotal", 0) - mem.get("SwapFree", 0)},
    "disk": {"total": disk_total, "used": disk_total - disk_free, "images": images},
    "net": net,
    "containers": containers,
    "security": {
        "fail2ban": bool(f2b),
        "banned": num("Currently banned"),
        "bannedTotal": num("Total banned"),
        "failedNow": num("Currently failed"),
        "bannedIps": [mask(i) for i in banned_ips][:20],
        "sshFails24h": len(fails),
        "topSources": sorted(([k, v] for k, v in top.items()), key=lambda x: -x[1])[:5],
    },
    "hist": hist[-288:],
}, separators=(",", ":")))
PY
