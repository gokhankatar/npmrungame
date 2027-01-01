"use strict";
const $ = (id) => document.getElementById(id);
const api = window.connector;

const PHASES = {
  library: "Oyunlar okunuyor…",
  achievements: "Başarımlar alınıyor",
  playtime: "Oyun süreleri alınıyor…",
  upload: "npmrungame'e gönderiliyor…",
  retry: "Alınamayan başarımlar yeniden deneniyor…",
  wait: "Oyunlar gönderildi, başarımlar birazdan eklenecek…",
};

function when(ms) {
  if (!ms) return "Henüz senkron yapılmadı";
  return `Son senkron: ${new Date(ms).toLocaleString("tr-TR")}`;
}

function platformLabel(p) {
  return { epic: "Epic", nintendo: "Nintendo", ubisoft: "Ubisoft" }[p] || "Platform";
}

function render(s) {
  $("ver").textContent = `Sürüm ${s.version}`;

  const err = s.error || (!s.busy && s.lastError ? s.lastError : "");
  $("error").hidden = !err;
  $("error").textContent = err;
  $("message").hidden = !s.message || !!err;
  $("message").textContent = s.message || "";

  let view = "idle";
  if (s.pending) view = "pending";
  else if (!s.paired) view = "idle";
  else if (!s.loggedIn) view = s.platform === "nintendo" ? "login-nintendo" : "login-epic";
  else view = "ready";

  for (const v of ["idle", "pending", "login-epic", "login-nintendo", "ready"]) {
    const el = $(`v-${v}`);
    if (el) el.hidden = v !== view;
  }

  if (s.pending) $("pending-host").textContent = s.pending.host;
  $("b-confirm").disabled = s.busy;

  const ce = $("c-consent-epic");
  const cn = $("c-consent-nintendo");
  $("b-login-epic").disabled = s.busy || !(ce && ce.checked);
  $("b-login-nintendo").disabled = s.busy || !(cn && cn.checked);

  $("ready-title").textContent = `Bağlı · ${platformLabel(s.platform)}`;
  const extra =
    (s.platforms || []).length > 1 ? ` · Ayrıca: ${(s.platforms || []).filter((p) => p !== s.platform).map(platformLabel).join(", ")}` : "";
  $("ready-sub").textContent = `${s.server} · ${s.lastCount ? s.lastCount + " oyun · " : ""}${when(s.lastSyncAtMs)}${extra}`;
  $("ubi-note").hidden = s.platform !== "ubisoft";
  $("b-sync").disabled = s.busy;
  $("c-auto").checked = !!s.autoStart;

  const p = s.progress;
  $("progress").hidden = !(s.busy && p);
  if (s.busy && p) {
    const bar = document.querySelector(".progress__bar");
    if (p.phase === "achievements" && p.total) {
      bar.classList.remove("indeterminate");
      $("progress-fill").style.width = `${Math.round((p.done / p.total) * 100)}%`;
      $("progress-text").textContent = `${PHASES.achievements}: ${p.done}/${p.total}`;
    } else {
      bar.classList.add("indeterminate");
      $("progress-text").textContent = PHASES[p.phase] || "Çalışıyor…";
    }
  }
}

$("b-site").onclick = () => api.openSite();
$("b-site2").onclick = () => api.openSite();
$("b-confirm").onclick = () => api.confirmPair();
$("b-cancel").onclick = () => api.cancelPair();
$("b-login-epic").onclick = () => api.epicLogin();
$("b-login-nintendo").onclick = () => api.nintendoLogin();
$("b-sync").onclick = () => api.syncNow();
$("c-consent-epic").onchange = () => {
  $("b-login-epic").disabled = !$("c-consent-epic").checked;
};
$("c-consent-nintendo").onchange = () => {
  $("b-login-nintendo").disabled = !$("c-consent-nintendo").checked;
};
$("c-auto").onchange = (e) => api.setAutoStart(e.target.checked);
$("b-disc").onclick = () => {
  if (confirm("Bu platformun bağlantısı kesilsin mi? Bu bilgisayardaki kaydı silinir.")) api.disconnect();
};

api.onState(render);
api.getState().then(render);
