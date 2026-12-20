import {
  ga4BatchReports,
  ga4Configured,
  SERVER_OWNER_UID,
  uidFromIdToken,
} from "../../utils/integrations/ga4/ga4";
import { cached, wantsFresh } from "../../utils/infra/cache";
import { isSeniorUid } from "../../utils/modules/auth/roles";

/**
 * Owner'a özel site trafiği (GA4 Data API).
 * Client: Authorization: Bearer <Firebase ID token>
 */
export default defineEventHandler(async (event) => {
  const auth = String(getHeader(event, "authorization") || "");
  const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const uid = await uidFromIdToken(idToken);
  // Owner veya "üst yönetici" rolündeki kullanıcılar
  if (!uid || (uid !== SERVER_OWNER_UID && !(await isSeniorUid(uid)))) {
    throw createError({ statusCode: 403, statusMessage: "forbidden" });
  }

  if (!ga4Configured()) {
    return { configured: false as const };
  }

  const q = getQuery(event);
  const fresh = wantsFresh(q as Record<string, unknown>);

  try {
    const { data } = await cached(
      "admin:ga4:overview:v2",
      300,
      async () => {
        const [totals, daily, pages, clicks] = await ga4BatchReports([
          {
            dateRanges: [
              { startDate: "today", endDate: "today", name: "today" },
              { startDate: "6daysAgo", endDate: "today", name: "d7" },
              { startDate: "29daysAgo", endDate: "today", name: "d30" },
            ],
            metrics: [
              { name: "screenPageViews" },
              { name: "activeUsers" },
              { name: "sessions" },
              { name: "newUsers" },
            ],
          },
          {
            dateRanges: [{ startDate: "29daysAgo", endDate: "today" }],
            dimensions: [{ name: "date" }],
            metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
            orderBys: [{ dimension: { dimensionName: "date" } }],
          },
          {
            dateRanges: [{ startDate: "29daysAgo", endDate: "today" }],
            dimensions: [{ name: "pagePath" }],
            metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
            orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
            limit: 10,
          },
          {
            dateRanges: [{ startDate: "29daysAgo", endDate: "today" }],
            dimensions: [{ name: "eventName" }],
            metrics: [{ name: "eventCount" }],
            dimensionFilter: {
              filter: {
                fieldName: "eventName",
                stringFilter: { matchType: "BEGINS_WITH", value: "click_" },
              },
            },
            orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
            limit: 15,
          },
        ]);

        // Özel boyut (user_type) GA'da tanımlı değilse bu rapor hata verir → ayrı dene
        let userTypes: Array<{ type: string; users: number; views: number }> | null =
          null;
        try {
          const [ut] = await ga4BatchReports([
            {
              dateRanges: [{ startDate: "29daysAgo", endDate: "today" }],
              dimensions: [{ name: "customUser:user_type" }],
              metrics: [{ name: "activeUsers" }, { name: "screenPageViews" }],
            },
          ]);
          userTypes = (ut || []).map((r) => ({
            type: r.dims[0] || "(unknown)",
            users: r.mets[0] || 0,
            views: r.mets[1] || 0,
          }));
        } catch {
          userTypes = null;
        }

        /*
         * Son 24 saatte gelen yeni misafirler (kayıtlı olmayan ziyaretçiler).
         * GA4 saat bazında verir (mülk saat dilimi: Europe/Istanbul);
         * son 24 saati ve bir önceki 24 saati karşılaştırırız.
         */
        let guests24h: { last: number; prev: number } | null = null;
        try {
          const [gh] = await ga4BatchReports([
            {
              dateRanges: [{ startDate: "2daysAgo", endDate: "today" }],
              dimensions: [
                { name: "dateHour" },
                { name: "customUser:user_type" },
              ],
              metrics: [{ name: "newUsers" }],
              limit: 500,
            },
          ]);
          const hourKey = (ms: number) => {
            const p = Object.fromEntries(
              new Intl.DateTimeFormat("en-GB", {
                timeZone: "Europe/Istanbul",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                hourCycle: "h23",
              })
                .formatToParts(new Date(ms))
                .map((x) => [x.type, x.value])
            );
            return `${p.year}${p.month}${p.day}${p.hour}`;
          };
          const now = Date.now();
          const cut1 = hourKey(now - 24 * 3600_000);
          const cut2 = hourKey(now - 48 * 3600_000);
          let last = 0;
          let prev = 0;
          for (const r of gh || []) {
            if (r.dims[1] !== "guest") continue;
            const h = r.dims[0] || "";
            const n = r.mets[0] || 0;
            if (h > cut1) last += n;
            else if (h > cut2) prev += n;
          }
          guests24h = { last, prev };
        } catch {
          guests24h = null;
        }

        const pick = (name: string) => {
          const r = (totals || []).find((x) => x.dims[0] === name);
          return {
            views: r?.mets[0] || 0,
            users: r?.mets[1] || 0,
            sessions: r?.mets[2] || 0,
            newUsers: r?.mets[3] || 0,
          };
        };

        return {
          configured: true as const,
          updatedAt: Date.now(),
          totals: { today: pick("today"), d7: pick("d7"), d30: pick("d30") },
          daily: (daily || []).map((r) => ({
            date: r.dims[0] || "",
            views: r.mets[0] || 0,
            users: r.mets[1] || 0,
          })),
          pages: (pages || []).map((r) => ({
            path: r.dims[0] || "/",
            views: r.mets[0] || 0,
            users: r.mets[1] || 0,
          })),
          clicks: (clicks || []).map((r) => ({
            name: (r.dims[0] || "").replace(/^click_/, ""),
            count: r.mets[0] || 0,
          })),
          userTypes,
          guests24h,
        };
      },
      { fresh }
    );
    return data;
  } catch (e: any) {
    const msg = String(e?.data?.error?.message || e?.message || "ga4 error");
    throw createError({ statusCode: 502, statusMessage: msg.slice(0, 200) });
  }
});
