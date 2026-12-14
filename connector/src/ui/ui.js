"use strict";
const $ = (id) => document.getElementById(id);
const api = window.connector;

const PHASES = {
  library: "Kütüphane okunuyor…",
  achievements: "Başarımlar alınıyor",
  playtime: "Oyun süreleri alınıyor…",
  upload: "npmrungame'e gönderiliyor…",
};

function when(ms) {
  if (!ms) return "Henüz senkron yapılmadı";
  return `Son senkron: ${new Date(ms).toLocaleString("tr-TR")}`;
}

function render(s) {
  $("ver").textContent = `Sürüm ${s.version}`;

  const err = s.error || (!s.busy && s.lastError ? s.lastError : "");
  $("error").hidden = !err;
  $("error").textContent = err;
  $("message").hidden = !s.message || !!err;
  $("message").textContent = s.message || "";

  const view = s.pending ? "pending" : !s.paired ? "idle" : !s.loggedIn ? "login" : "ready";
  for (const v of ["idle", "pending", "login", "ready"]) $(`v-${v}`).hidden = v !== view;

  if (s.pending) $("pending-host").textContent = s.pending.host;
  $("b-confirm").disabled = s.busy;

  $("b-login").disabled = s.busy || !$("c-consent").checked;

  $("ready-sub").textContent = `${s.server} · ${s.lastCount ? s.lastCount + " oyun · " : ""}${when(s.lastSyncAtMs)}`;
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
$("b-login").onclick = () => api.epicLogin();
$("b-sync").onclick = () => api.syncNow();
$("c-consent").onchange = () => ($("b-login").disabled = !$("c-consent").checked);
$("c-auto").onchange = (e) => api.setAutoStart(e.target.checked);
$("b-disc").onclick = () => {
  if (confirm("Bağlantı kesilsin mi? Epic girişi bu bilgisayardan silinir.")) api.disconnect();
};

api.onState(render);
api.getState().then(render);
