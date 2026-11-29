import { getDb } from "@/db";
import { biomarkers, readings } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { isStale } from "@/lib/staleness";
import { getAllergenClass, getStatus, isAllergenIgE, percentOutOfRange } from "@/lib/status";
import { applyMultiSource, uniqueById } from "@/lib/sources";

export async function getBiomarkersWithLatest() {
  // Every biomarker, its latest reading and its reading count in one round trip (one HTTP request
  // to Neon). Two queries per biomarker made every page wait on hundreds of requests.
  const db = getDb();
  const [all, latestRows, counts] = await db.batch([
    db.select().from(biomarkers).orderBy(biomarkers.name),
    db
      .selectDistinctOn([readings.biomarkerId])
      .from(readings)
      .orderBy(readings.biomarkerId, desc(readings.takenAt), desc(readings.createdAt)),
    db
      .select({ biomarkerId: readings.biomarkerId, count: sql<number>`count(*)::int` })
      .from(readings)
      .groupBy(readings.biomarkerId),
  ]);
  const latestById = new Map(latestRows.map((r) => [r.biomarkerId, r]));
  const countById = new Map(counts.map((c) => [c.biomarkerId, c.count]));
  const withLatest = all.map((b) => ({ ...b, latest: latestById.get(b.id) ?? null, count: countById.get(b.id) ?? 0 }));

  // A multi-source biomarker is listed in each of its sources' groups/categories (see lib/sources.ts).
  return applyMultiSource(withLatest);
}

export type BiomarkerWithLatest = Awaited<ReturnType<typeof getBiomarkersWithLatest>>[number];

export function groupByCategory(data: BiomarkerWithLatest[]) {
  const byCategory = new Map<string, BiomarkerWithLatest[]>();
  const uncategorized: BiomarkerWithLatest[] = [];

  for (const b of data) {
    if (!b.category) {
      uncategorized.push(b);
      continue;
    }
    const list = byCategory.get(b.category) ?? [];
    list.push(b);
    byCategory.set(b.category, list);
  }

  const categories: { category: string; items: BiomarkerWithLatest[] }[] = [];
  const standalone: BiomarkerWithLatest[] = [...uncategorized];

  for (const [category, items] of byCategory) {
    if (items.length >= 2) {
      categories.push({ category, items });
    } else {
      standalone.push(...items);
    }
  }

  categories.sort((a, b) => a.category.localeCompare(b.category));
  standalone.sort((a, b) => a.name.localeCompare(b.name));

  return { categories, standalone };
}

// Out-of-range results, split by whether the reading is still recent enough to count as current.
function getOutOfRange(data: BiomarkerWithLatest[]) {
  return uniqueById(data)
    .filter((b) => b.valueType !== "text")
    .map((b) => {
      const value = b.latest?.value != null ? Number(b.latest.value) : null;
      const refLow = b.refLow != null ? Number(b.refLow) : null;
      const refHigh = b.refHigh != null ? Number(b.refHigh) : null;
      const status = getStatus(value, refLow, refHigh);
      // Allergens are graded by class instead of percent so they stay out of maxPercent
      const allergen = isAllergenIgE(b) ? getAllergenClass(value) : null;
      const percent = allergen ? null : percentOutOfRange(value, refLow, refHigh);
      return { biomarker: b, value, refLow, refHigh, status, percent, allergen };
    })
    .filter((i) => (i.status === "low" || i.status === "high") && (i.percent != null || i.allergen != null));
}

export function getIssues(data: BiomarkerWithLatest[], now: Date = new Date()) {
  return getOutOfRange(data)
    .filter((i) => !i.biomarker.latest || !isStale(i.biomarker, i.biomarker.latest.takenAt, now))
    .sort((a, b) => {
      if (a.allergen || b.allergen) {
        if (!a.allergen) return -1;
        if (!b.allergen) return 1;
        return (b.value ?? 0) - (a.value ?? 0);
      }
      return (b.percent ?? 0) - (a.percent ?? 0);
    });
}

export type Issue = ReturnType<typeof getIssues>[number];

// Out-of-range results too old to count as current issues, oldest first.
export function getRetestDue(data: BiomarkerWithLatest[], now: Date = new Date()) {
  return getOutOfRange(data)
    .filter((i) => i.biomarker.latest && isStale(i.biomarker, i.biomarker.latest.takenAt, now))
    .sort((a, b) => a.biomarker.latest!.takenAt.localeCompare(b.biomarker.latest!.takenAt));
}

export type RetestDue = ReturnType<typeof getRetestDue>[number];

export function getMaxDeltaPercent(data: BiomarkerWithLatest[]): number {
  const issues = getIssues(data);
  return issues[0]?.percent ?? 0;
}

export function groupHierarchy(data: BiomarkerWithLatest[]) {
  const byGroup = new Map<string, BiomarkerWithLatest[]>();
  const ungrouped: BiomarkerWithLatest[] = [];

  for (const b of data) {
    if (!b.group) {
      ungrouped.push(b);
      continue;
    }
    const list = byGroup.get(b.group) ?? [];
    list.push(b);
    byGroup.set(b.group, list);
  }

  const groups = [...byGroup.entries()]
    .map(([group, items]) => ({ group, items }))
    .sort((a, b) => a.group.localeCompare(b.group));

  const { categories, standalone } = groupByCategory(ungrouped);

  return { groups, categories, standalone };
}

export function groupItemsByCategory(items: BiomarkerWithLatest[]) {
  const byCategory = new Map<string, BiomarkerWithLatest[]>();
  const uncategorized: BiomarkerWithLatest[] = [];

  for (const b of items) {
    if (!b.category) {
      uncategorized.push(b);
      continue;
    }
    const list = byCategory.get(b.category) ?? [];
    list.push(b);
    byCategory.set(b.category, list);
  }

  const categories = [...byCategory.entries()]
    .map(([category, items]) => ({ category, items }))
    .sort((a, b) => a.category.localeCompare(b.category));
  const standalone = uncategorized.sort((a, b) => a.name.localeCompare(b.name));

  return { categories, standalone };
}
