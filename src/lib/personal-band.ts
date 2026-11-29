// "Your normal": a personal band around each nightly metric, from the person's own recent history
// instead of a population range. For each night the baseline is the mean and standard deviation of
// the metric over the 30 days BEFORE it (the night itself is excluded, so an outlier cannot widen its
// own band). The band is mean +/- 1 SD (the approach Pulsr's docs/ALGORITHMS.md describes, MIT).
// Additive: the population reference ranges and badges are untouched.
import { addDays } from "@/lib/sleep";

export const BASELINE_DAYS = 30;
/** Fewest prior nights with a value before a band is drawn. */
export const MIN_BASELINE_NIGHTS = 14;
export const BAND_SDS = 1;

export type NightlyKey =
  | "hrv"
  | "restingHr"
  | "spo2"
  | "respRate"
  | "skinTemp"
  | "preSleepHr"
  | "duration"
  | "efficiency"
  | "deep"
  | "rem";

/** Smallest SD used for a band, so a very steady metric does not flag a trivial wobble. */
export const MIN_SD: Record<NightlyKey, number> = {
  hrv: 2,
  restingHr: 1,
  spo2: 0.5,
  respRate: 0.3,
  skinTemp: 0.15,
  preSleepHr: 2,
  duration: 20,
  efficiency: 2,
  deep: 8,
  rem: 10,
};

export type BandPoint = {
  date: string;
  value: number;
  /** Null until MIN_BASELINE_NIGHTS earlier nights exist. */
  mean: number | null;
  low: number | null;
  high: number | null;
  /** True when the value falls outside the band. */
  outside: boolean;
  direction: "above" | "below" | null;
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

/** Baseline (mean and SD) of the values dated within the BASELINE_DAYS before `date`, or null. */
export function baselineBefore(values: Map<string, number>, date: string, minSd = 0) {
  const prior: number[] = [];
  for (let i = 1; i <= BASELINE_DAYS; i++) {
    const v = values.get(addDays(date, -i));
    if (v != null) prior.push(v);
  }
  if (prior.length < MIN_BASELINE_NIGHTS) return null;
  return { mean: mean(prior), sd: Math.max(sd(prior), minSd), n: prior.length };
}

/** Each night's value with its personal band, oldest first. `values` maps YYYY-MM-DD to the value. */
export function personalBand(values: Map<string, number>, key: NightlyKey): BandPoint[] {
  return [...values]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => {
      const base = baselineBefore(values, date, MIN_SD[key]);
      if (!base) return { date, value, mean: null, low: null, high: null, outside: false, direction: null };
      const low = base.mean - BAND_SDS * base.sd;
      const high = base.mean + BAND_SDS * base.sd;
      const direction = value < low ? "below" : value > high ? "above" : null;
      return { date, value, mean: base.mean, low, high, outside: direction != null, direction };
    });
}
