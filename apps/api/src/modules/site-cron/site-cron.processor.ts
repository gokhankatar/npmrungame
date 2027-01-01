import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { Job, Queue } from "bullmq";
import { ENV, type Env } from "../../config/env.js";

export const SITE_CRON = "site-cron";
/** Siteden bir görev en fazla bu kadar sürer (görevlerin kendi bütçesi ~40 sn) */
const TIMEOUT_MS = 90_000;

/**
 * Zamanlanmış görevler. İşin kendisi, verisi taşınana kadar sitede (/api/cron/*); burada yalnızca zamanı gelince çağrılır.
 * Taşınan görev kendi modülüne geçer ve bu listeden çıkar.
 */
export const SITE_CRONS: Record<string, string> = {
  "live-watch": "*/20 * * * * *",
  "discover-achievements": "*/5 * * * *",
  "rank-recompute": "*/15 * * * *",
  "quiz-generate": "0 */6 * * *",
  "quiz-discover": "20 5,13,21 * * *",
  /** Günde bir: sıradaki oyunun rehber taslağı (docs/oyun-rehberi.md) */
  "guide-round": "35 4 * * *",
  "finished-scan": "17 * * * *",
  "community-ttb": "41 * * * *",
  "media-sync": "3-59/10 * * * *",
  /** 3 saatte bir: Radar'daki oyunların Steam fiyatı, indirimde zil bildirimi */
  "price-watch": "25 */3 * * *",
  /** 6 saatte bir: Radar'daki oyunların çıkış tarihi; belli olunca ya da değişince zil bildirimi */
  "release-watch": "50 1-23/6 * * *",
  /** 5 dakikada bir: sunucu durumu, yedek ve dış servis sınırları; sorun çıkınca sahibine posta */
  "server-alarm": "2-59/5 * * * *",
  /** Saatte bir: YouTube bölüm otomasyonu — etkin playlist'lerde yeni video tara, bölüm üret/yaz (kota için seyreltildi) */
  "youtube-chapters": "23 * * * *",
  /** 20 dakikada bir: altyazısız videolar için ASR kuyruğu (sadece YOUTUBE_ASR=1 iken iş yapar) */
  "youtube-chapters-asr": "6-59/20 * * * *",
  /** 20 dakikada bir: boşta katalog doldurma (eksik IGDB bitirme sürelerini sakinken doldur) */
  "backfill-catalog": "8-59/20 * * * *",
  /** Yarım saatte bir: bir haftadır platform bağlamamış üyeye hatırlatma postası (site sahibi açtıysa, gündüz) */
  "mail-campaign": "14-59/30 * * * *",
};

@Processor(SITE_CRON, { concurrency: Object.keys(SITE_CRONS).length, lockDuration: TIMEOUT_MS + 30_000 })
export class SiteCronProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly log = new Logger("SiteCron");

  constructor(
    @Inject(ENV) private readonly env: Env,
    @InjectQueue(SITE_CRON) private readonly queue: Queue
  ) {
    super();
  }

  /** Zamanlama Redis'te durur: kapatılan ya da listeden çıkan görev burada silinir */
  async onApplicationBootstrap() {
    const on = this.env.SCHEDULER === "on";
    if (on && !(this.env.SITE_URL && this.env.INTERNAL_API_KEY)) throw new Error("SCHEDULER=on için SITE_URL ve INTERNAL_API_KEY gerekli");
    for (const s of await this.queue.getJobSchedulers()) {
      if (!on || !SITE_CRONS[s.key]) await this.queue.removeJobScheduler(s.key);
    }
    if (on) {
      for (const [name, pattern] of Object.entries(SITE_CRONS)) {
        // Hatada tekrar denenmez: sıradaki tur zaten yakında
        await this.queue.upsertJobScheduler(name, { pattern }, { name, opts: { attempts: 1, removeOnComplete: 50, removeOnFail: 50 } });
      }
    }
    this.log.log(on ? `zamanlandı: ${Object.keys(SITE_CRONS).join(", ")}` : "kapalı");
  }

  async process(job: Job): Promise<unknown> {
    // Kapatıldıktan sonra kuyrukta kalmış iş çalışmasın
    if (this.env.SCHEDULER !== "on" || !SITE_CRONS[job.name]) return { skipped: "off" };
    const started = Date.now();
    const r = await fetch(`${this.env.SITE_URL}/api/cron/${job.name}`, {
      method: "POST",
      headers: { "x-internal-key": this.env.INTERNAL_API_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const line = `${job.name} → ${r.status}, ${((Date.now() - started) / 1000).toFixed(1)} sn`;
    if (!r.ok) {
      this.log.error(line);
      throw new Error(line);
    }
    // Sık çalışan görevler günlüğü doldurmasın
    if (job.name === "live-watch") this.log.debug(line);
    else this.log.log(line);
    return r.json();
  }
}
