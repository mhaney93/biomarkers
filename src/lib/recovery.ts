// Daily recovery score (0-100) for a night, from data the site already syncs. Not a medical claim.
//
//   HRV (40%)        your overnight HRV against your own 30-day normal: 50 at your average, +/-25
//                    points per standard deviation (higher is better)
//   Resting HR (30%) the same against your resting heart rate (lower is better)
//   Sleep (30%)      time asleep against 8 hours (capped at 100), blended 70/30 with sleep
//                    efficiency against 85%
//
// A part with no data (or, for HRV / resting HR, no 30-day baseline yet) is left out and the weights
// of the rest are rescaled; a night needs at least one baseline part to be scored.
import { baselineBefore, MIN_SD } from "@/lib/personal-band";

export const RECOVERY_WEIGHTS = { hrv: 0.4, restingHr: 0.3, sleep: 0.3 } as const;
export const SLEEP_TARGET_MINUTES = 480;
export const EFFICIENCY_TARGET = 85;

export type RecoveryNight = {
  date: string;
  hrv: number | null;
  restingHr: number | null;
  /** Minutes asleep and efficiency in percent; null when the night has no sleep session. */
  asleep: number | null;
  efficiency: number | null;
};

export type Recovery = {
  date: string;
  score: number;
  parts: { hrv: number | null; restingHr: number | null; sleep: number | null };
};

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

export function sleepPart(asleep: number | null, efficiency: number | null): number | null {
  if (asleep == null || asleep <= 0) return null;
  const duration = clamp((asleep / SLEEP_TARGET_MINUTES) * 100);
  if (efficiency == null) return duration;
  return 0.7 * duration + 0.3 * clamp((efficiency / EFFICIENCY_TARGET) * 100);
}

/** Recovery for every night that can be scored, oldest first. */
export function recoveryScores(nights: RecoveryNight[]): Recovery[] {
  const hrv = new Map<string, number>();
  const rhr = new Map<string, number>();
  for (const n of nights) {
    if (n.hrv != null) hrv.set(n.date, n.hrv);
    if (n.restingHr != null) rhr.set(n.date, n.restingHr);
  }
  const out: Recovery[] = [];
  for (const n of [...nights].sort((a, b) => a.date.localeCompare(b.date))) {
    const part = (values: Map<string, number>, key: "hrv" | "restingHr", sign: 1 | -1) => {
      const v = values.get(n.date);
      const base = v == null ? null : baselineBefore(values, n.date, MIN_SD[key]);
      return v == null || !base ? null : clamp(50 + sign * 25 * ((v - base.mean) / base.sd));
    };
    const parts = { hrv: part(hrv, "hrv", 1), restingHr: part(rhr, "restingHr", -1), sleep: sleepPart(n.asleep, n.efficiency) };
    if (parts.hrv == null && parts.restingHr == null) continue;
    let sum = 0;
    let weight = 0;
    for (const k of ["hrv", "restingHr", "sleep"] as const) {
      const p = parts[k];
      if (p != null) {
        sum += p * RECOVERY_WEIGHTS[k];
        weight += RECOVERY_WEIGHTS[k];
      }
    }
    out.push({ date: n.date, score: Math.round(sum / weight), parts });
  }
  return out;
}

export function recoveryLabel(score: number) {
  return score >= 67 ? "Well recovered" : score >= 34 ? "Moderate" : "Low";
}
