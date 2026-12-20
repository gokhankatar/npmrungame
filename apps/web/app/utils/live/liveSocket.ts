/**
 * Sunucudan anlık haber (WebSocket, api /ws). Haber yalnızca hızlandırır: bağlantı yokken sayfalar yoklamaya döner,
 * bağlantı kurulunca "ready" ile eksikler yeniden okunur. Yazma işlemleri buradan gitmez.
 */
import { ref } from "vue";
import { desktopApp } from "~/utils/desktop/desktopApp";

export type LiveMessage = { type: string } & Record<string, any>;
type Listener = (m: LiveMessage) => void;

/** Sekme bu kadar gizli kalırsa bağlantı bırakılır; geri gelince yeniden kurulur */
const HIDDEN_MS = 60_000;
const MAX_WAIT_MS = 30_000;

/** Masaüstü uygulaması pencere gizliyken de bildirim gösterir: bağlantı açık kalır */
const asleep = () => document.hidden && !desktopApp();

export const liveReady = ref(false);
const listeners = new Map<string, Set<Listener>>();
let url = "";
let token: () => Promise<string | null> = async () => null;
let onRejected = () => {};
let ws: WebSocket | null = null;
let users = 0;
let tries = 0;
let opening = false;
let retry: ReturnType<typeof setTimeout> | undefined;
let hide: ReturnType<typeof setTimeout> | undefined;

/** Uygulama açılırken bir kez (plugins/1.session.client.ts). onRejected: sunucu oturumu geçersiz sayıp kapattı */
export function setupLive(o: { url: string; token: typeof token; onRejected: () => void }) {
  url = o.url;
  token = o.token;
  onRejected = o.onRejected;
}

/** Bir haber türünü dinler; "ready" her bağlanışta gelir. Dönen fonksiyon dinlemeyi bırakır */
export function onLive(type: string, fn: Listener): () => void {
  const set = listeners.get(type) ?? new Set<Listener>();
  listeners.set(type, set.add(fn));
  return () => void set.delete(fn);
}

export function sendLive(m: LiveMessage) {
  if (liveReady.value && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

function drop() {
  const old = ws;
  ws = null;
  liveReady.value = false;
  clearTimeout(retry);
  old?.close();
}

function later() {
  clearTimeout(retry);
  // Sunucu yeniden başlarken herkes aynı anda yüklenmesin diye süre rastgele kayar
  const wait = Math.min(MAX_WAIT_MS, 1000 * 2 ** tries++) * (0.5 + Math.random() / 2);
  retry = setTimeout(() => void open(), wait);
}

async function open() {
  if (!url || !users || ws || opening || asleep()) return;
  opening = true;
  const t = await token().catch(() => null);
  opening = false;
  if (!users || ws || asleep()) return;
  if (!t) return later();
  const mine = new WebSocket(url);
  ws = mine;
  mine.onopen = () => mine.send(JSON.stringify({ type: "auth", token: t }));
  mine.onmessage = (e) => {
    if (ws !== mine) return;
    const m = JSON.parse(String(e.data)) as LiveMessage;
    if (m.type === "ready") {
      tries = 0;
      liveReady.value = true;
    }
    for (const fn of [...(listeners.get(m.type) ?? [])]) fn(m);
  };
  mine.onclose = (e) => {
    if (ws !== mine) return;
    ws = null;
    liveReady.value = false;
    // 1008: çok fazla sekme açık; bu sekmeye dönülene kadar beklenir (sekmeler birbirini kapatıp durmasın)
    if (e.code !== 1008) later();
    if (e.code === 4003) onRejected();
  };
}

function onVisible() {
  clearTimeout(hide);
  if (asleep()) hide = setTimeout(drop, HIDDEN_MS);
  else if (!ws) {
    clearTimeout(retry);
    tries = 0;
    void open();
  }
}

/** Oturum değişince: eski üyenin bağlantısı kalmasın */
export function resetLive() {
  drop();
  tries = 0;
  void open();
}

/** Haber isteyen ekran bir kez çağırır; hepsi bırakınca bağlantı kapanır */
export function useLiveConnection(): () => void {
  if (users++ === 0) {
    document.addEventListener("visibilitychange", onVisible);
    void open();
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--users > 0) return;
    document.removeEventListener("visibilitychange", onVisible);
    clearTimeout(hide);
    drop();
  };
}
