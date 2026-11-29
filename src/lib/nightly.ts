// Server-side loader: nightly Google Health data shaped for the personal band charts and the
// daily recovery score. Reads daily_health and sleep_sessions (nothing new is synced).
import { getDb } from "@/db";
import { dailyHealth, sleepSessions } from "@/db/schema";
import { gte } from "drizzle-orm";
import { addDays, nights as buildNights, pacificToday, type MetricKey } from "@/lib/sleep";
import { BASELINE_DAYS, personalBand, type BandPoint, type NightlyKey } from "@/lib/personal-band";
import { recoveryScores, type Recovery, type RecoveryNight } from "@/lib/recovery";

/** Nights shown on the charts; the loader also reads BASELINE_DAYS more so the first night has a band. */
export const SHOWN_DAYS = 90;

/** Monthly sleep metrics that have a nightly series (key of the SleepBiomarker). */
export const NIGHTLY_KEYS: ReadonlySet<MetricKey> = new Set<NightlyKey>([
  "hrv", "restingHr", "spo2", "respRate", "skinTemp", "preSleepHr", "duration", "efficiency", "deep", "rem",
]);

export type NightlyData = {
  bands: Partial<Record<NightlyKey, BandPoint[]>>;
  recovery: Recovery[];
};

export async function loadNightly(today = pacificToday()): Promise<NightlyData> {
  const db = getDb();
  const from = addDays(today, -(SHOWN_DAYS + BASELINE_DAYS));
  const [sessions, daily] = await Promise.all([
    db
      .select({
        wakeDate: sleepSessions.wakeDate,
        startTime: sleepSessions.startTime,
        endTime: sleepSessions.endTime,
        bedMinute: sleepSessions.bedMinute,
        wakeMinute: sleepSessions.wakeMinute,
        minutesAsleep: sleepSessions.minutesAsleep,
        mainSleep: sleepSessions.mainSleep,
        nap: sleepSessions.nap,
        deepMinutes: sleepSessions.deepMinutes,
        remMinutes: sleepSessions.remMinutes,
        lightMinutes: sleepSessions.lightMinutes,
        wasoMinutes: sleepSessions.wasoMinutes,
        awakenings: sleepSessions.awakenings,
      })
      .from(sleepSessions)
      .where(gte(sleepSessions.wakeDate, from)),
    db.select().from(dailyHealth).where(gte(dailyHealth.date, from)),
  ]);
  return shapeNightly(buildNights(sessions), daily, addDays(today, -SHOWN_DAYS));
}

type DailyRow = {
  date: string;
  restingHr: number | null;
  hrvMs: number | null;
  spo2Pct: number | null;
  respRate: number | null;
  skinTempDeltaC: number | null;
  preSleepHr: number | null;
};

/** Pure shaping step (tested): bands per metric and recovery scores, trimmed to dates from `shownFrom`. */
export function shapeNightly(sleep: ReturnType<typeof buildNights>, daily: DailyRow[], shownFrom: string): NightlyData {
  const series: Record<NightlyKey, Map<string, number>> = {
    hrv: new Map(), restingHr: new Map(), spo2: new Map(), respRate: new Map(), skinTemp: new Map(),
    preSleepHr: new Map(), duration: new Map(), efficiency: new Map(), deep: new Map(), rem: new Map(),
  };
  const put = (k: NightlyKey, date: string, v: number | null | undefined) => {
    if (v != null) series[k].set(date, v);
  };
  for (const d of daily) {
    put("hrv", d.date, d.hrvMs);
    put("restingHr", d.date, d.restingHr);
    put("spo2", d.date, d.spo2Pct);
    put("respRate", d.date, d.respRate);
    put("skinTemp", d.date, d.skinTempDeltaC);
    put("preSleepHr", d.date, d.preSleepHr);
  }
  for (const n of sleep) {
    put("duration", n.date, n.asleep > 0 ? n.asleep : null);
    put("efficiency", n.date, n.efficiency != null ? Math.round(n.efficiency * 1000) / 10 : null);
    put("deep", n.date, n.deep);
    put("rem", n.date, n.rem);
  }
  const bands: NightlyData["bands"] = {};
  for (const k of Object.keys(series) as NightlyKey[]) {
    const pts = personalBand(series[k], k).filter((p) => p.date >= shownFrom);
    if (pts.length > 0) bands[k] = pts;
  }
  const dates = new Set<string>([...series.hrv.keys(), ...series.restingHr.keys(), ...series.duration.keys()]);
  const rows: RecoveryNight[] = [...dates].map((date) => ({
    date,
    hrv: series.hrv.get(date) ?? null,
    restingHr: series.restingHr.get(date) ?? null,
    asleep: series.duration.get(date) ?? null,
    efficiency: series.efficiency.get(date) ?? null,
  }));
  return { bands, recovery: recoveryScores(rows).filter((r) => r.date >= shownFrom) };
}
