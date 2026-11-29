import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/sleep";
import { personalBand, MIN_BASELINE_NIGHTS } from "@/lib/personal-band";
import { recoveryScores, sleepPart } from "@/lib/recovery";
import { shapeNightly } from "@/lib/nightly";

const start = "2026-01-01";
const series = (n: number, f: (i: number) => number) => new Map(Array.from({ length: n }, (_, i) => [addDays(start, i), f(i)] as const));

describe("personalBand", () => {
  it("draws no band until enough earlier nights exist", () => {
    const pts = personalBand(series(20, () => 50), "hrv");
    expect(pts[MIN_BASELINE_NIGHTS - 1].low).toBeNull();
    expect(pts[MIN_BASELINE_NIGHTS].low).not.toBeNull();
  });
  it("uses the prior nights only and flags a drift outside the band", () => {
    const v = series(21, (i) => (i === 20 ? 90 : 50 + (i % 2)));
    const last = personalBand(v, "hrv")[20];
    expect(last.mean).toBeCloseTo(50.5, 1);
    expect(last.outside).toBe(true);
    expect(last.direction).toBe("above");
  });
  it("keeps a minimum width so tiny wobbles are not flagged", () => {
    const last = personalBand(series(21, () => 50), "hrv")[20];
    expect(last.high! - last.low!).toBeCloseTo(4);
    expect(last.outside).toBe(false);
  });
});

describe("recovery", () => {
  const nights = (hrv: (i: number) => number) =>
    Array.from({ length: 20 }, (_, i) => ({ date: addDays(start, i), hrv: hrv(i), restingHr: 55, asleep: 480, efficiency: 90 }));
  it("is not scored without a baseline", () => {
    expect(recoveryScores(nights(() => 50).slice(0, 5))).toEqual([]);
  });
  it("is high for a typical night with full sleep and drops with low HRV", () => {
    const base = recoveryScores(nights((i) => 50 + (i % 2)));
    expect(base[base.length - 1].score).toBeGreaterThanOrEqual(65);
    expect(base[base.length - 1].score).toBeLessThanOrEqual(72);
    const low = recoveryScores(nights((i) => (i === 19 ? 20 : 50 + (i % 2))));
    expect(low[low.length - 1].score).toBeLessThan(base[base.length - 1].score);
  });
  it("sleep part caps at 100 and needs minutes asleep", () => {
    expect(sleepPart(600, 100)).toBe(100);
    expect(sleepPart(null, 90)).toBeNull();
  });
});

describe("shapeNightly", () => {
  it("trims to the shown window but still baselines from earlier nights", () => {
    const daily = Array.from({ length: 50 }, (_, i) => ({
      date: addDays(start, i), restingHr: 55, hrvMs: 40 + (i % 3), spo2Pct: null, respRate: null, skinTempDeltaC: null, preSleepHr: null,
    }));
    const out = shapeNightly([], daily, addDays(start, 40));
    expect(out.bands.hrv).toHaveLength(10);
    expect(out.bands.hrv![0].low).not.toBeNull();
    expect(out.recovery.length).toBeGreaterThan(0);
  });
});
