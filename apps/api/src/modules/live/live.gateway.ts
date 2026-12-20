import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { WebSocket, WebSocketServer } from "ws";
import { AccessTokenService } from "../../common/auth/access-token.service.js";
import { EVERYONE, LiveService } from "./live.service.js";

export const LIVE_PATH = "/ws";
const AUTH_MS = 10_000;
const PING_MS = 30_000;
/** Sayfa en geç bu sürede taze jetonla yeniden bağlanır. Çıkış yapılan oturumun bağlantısı beklenmeden kapanır */
const MAX_AGE_MS = 55 * 60_000;
const PER_USER = 10;
const MAX_OPEN = 5_000;
/** Bir bağlantı 10 saniyede en fazla bu kadar mesaj yollayabilir */
const BURST = 30;

/** Kapanış kodları: 4001 yeniden bağlan (taze jetonla), 4003 oturum geçersiz */
export const CLOSE_RENEW = 4001;
const CLOSE_AUTH = 4003;

type Client = WebSocket & { uid?: string; sid?: string; alive?: boolean; count?: number };
export type ClientMessage = { type: string } & Record<string, unknown>;
type Listener = (uid: string, msg: ClientMessage) => Promise<void> | void;

/**
 * Tarayıcı /ws'ye bağlanır ve ilk mesajda { type: "auth", token } yollar (adreste jeton olmaz: günlüklere düşerdi).
 * Yazma işlemleri HTTP'den gider; buradan yalnızca haber akar ve "yazıyor" gibi saklanmayan işaretler gelir.
 */
@Injectable()
export class LiveGateway implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger(LiveGateway.name);
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  private readonly users = new Map<string, Set<Client>>();
  private readonly listeners = new Map<string, Listener>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(HttpAdapterHost) private readonly host: HttpAdapterHost,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
    @Inject(LiveService) private readonly live: LiveService
  ) {}

  /** Modüller kendi mesaj türünü buraya bağlar */
  on(type: string, fn: Listener) {
    this.listeners.set(type, fn);
  }

  onApplicationBootstrap() {
    const server = this.host.httpAdapter.getHttpServer() as Server;
    server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (req.url?.split("?")[0] !== LIVE_PATH || !sameSite(req) || this.wss.clients.size >= MAX_OPEN) return void socket.destroy();
      this.wss.handleUpgrade(req, socket, head, (ws) => this.open(ws));
    });
    this.live.listen((uids, event) => {
      if (event.type === "session.closed") {
        const sids = event["sids"] as string[];
        for (const uid of uids) for (const ws of [...(this.users.get(uid) ?? [])]) if (sids.includes(ws.sid!)) ws.close(CLOSE_AUTH);
        return;
      }
      const raw = JSON.stringify(event);
      const to = uids[0] === EVERYONE ? this.users.keys() : uids;
      for (const uid of to) for (const ws of this.users.get(uid) ?? []) if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    });
    this.timer = setInterval(() => {
      for (const ws of this.wss.clients as Set<Client>) {
        if (!ws.alive) ws.terminate();
        else {
          ws.alive = false;
          ws.ping();
        }
      }
    }, PING_MS);
    this.timer.unref();
  }

  /** Yeni sürüm yüklenirken: sayfalar hemen yeniden bağlansın */
  beforeApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    for (const ws of this.wss.clients) ws.close(1012);
    this.wss.close();
    setTimeout(() => this.wss.clients.forEach((ws) => ws.terminate()), 1_000).unref();
  }

  private open(ws: Client) {
    ws.alive = true;
    ws.count = 0;
    const auth = setTimeout(() => ws.close(CLOSE_AUTH), AUTH_MS);
    const age = setTimeout(() => ws.close(CLOSE_RENEW), MAX_AGE_MS);
    const calm = setInterval(() => (ws.count = 0), 10_000);
    for (const t of [auth, age, calm]) t.unref();
    let checking = false;

    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      clearTimeout(auth);
      clearTimeout(age);
      clearInterval(calm);
      if (!ws.uid) return;
      const set = this.users.get(ws.uid);
      set?.delete(ws);
      if (!set?.size) this.users.delete(ws.uid);
    });
    ws.on("message", async (raw) => {
      if (++ws.count! > BURST) return ws.close(1008);
      const msg = parse(raw.toString());
      if (!msg) return ws.close(1008);
      try {
        if (ws.uid) return await this.listeners.get(msg.type)?.(ws.uid, msg);
        if (checking) return;
        if (msg.type !== "auth" || typeof msg["token"] !== "string") return ws.close(CLOSE_AUTH);
        checking = true;
        const user = await this.tokens.verify(msg["token"]);
        if (!user) return ws.close(CLOSE_AUTH);
        if (ws.readyState !== WebSocket.OPEN) return;
        clearTimeout(auth);
        ws.uid = user.uid;
        ws.sid = user.sid;
        const set = this.users.get(user.uid) ?? new Set<Client>();
        this.users.set(user.uid, set.add(ws));
        if (set.size > PER_USER) set.values().next().value!.close(1008);
        ws.send('{"type":"ready"}');
      } catch (e) {
        this.log.warn((e as Error).message);
        if (!ws.uid) ws.close(1011);
      }
    });
  }
}

/** Başka sitelerin sayfası bağlanamaz. Tarayıcı dışı uygulamalar Origin yollamaz */
function sameSite(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  if (!origin) return true;
  try {
    return new URL(origin).hostname === new URL(`http://${host}`).hostname;
  } catch {
    return false;
  }
}

function parse(raw: string): ClientMessage | null {
  try {
    const m = JSON.parse(raw) as ClientMessage;
    return m && typeof m === "object" && typeof m.type === "string" ? m : null;
  } catch {
    return null;
  }
}
