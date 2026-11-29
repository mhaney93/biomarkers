import { getDb } from "@/db";
import { biomarkers, readingPhotos, readings } from "@/db/schema";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Breadcrumbs, type Crumb } from "@/components/breadcrumbs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TrendChart } from "@/components/trend-chart";
import { AddReadingDialog } from "@/components/add-reading-dialog";
import { EditBiomarkerDialog } from "@/components/edit-biomarker-dialog";
import { DeleteBiomarkerButton } from "@/components/delete-biomarker-button";
import { EditReadingDialog } from "@/components/edit-reading-dialog";
import { DeleteReadingButton } from "@/components/delete-reading-button";
import { TermsKey, biomarkerTexts } from "@/components/terms-key";
import { RangeNote } from "@/components/range-note";
import { UnlockDialog } from "@/components/unlock-dialog";
import { ReadingPhotos } from "@/components/reading-photos";
import { PHOTO_BIOMARKER_IDS } from "@/lib/photos";
import {
  allergenBadgeLabel,
  getAllergenBadgeProps,
  getAllergenClass,
  getBadgeProps,
  getStatus,
  isAllergenIgE,
  percentOutOfRange,
  statusLabels,
} from "@/lib/status";
import { getBiomarkersWithLatest, getMaxDeltaPercent } from "@/lib/biomarkers";
import { isAuthed } from "@/lib/auth";
import { displayUnit, formatValue, formatRange, isClockUnit, isSpecialFormat } from "@/lib/display";
import { getPrimaryId, getSources } from "@/lib/sources";
import { format } from "date-fns";
import { NightlyBandCard } from "@/components/nightly-band-card";
import { loadNightly, NIGHTLY_KEYS } from "@/lib/nightly";
import { BIOMARKERS as SLEEP_BIOMARKERS, CATEGORY as SLEEP_CATEGORY } from "@/lib/sleep";
import type { NightlyKey } from "@/lib/personal-band";

export const dynamic = "force-dynamic";

export default async function BiomarkerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // A secondary source is shown on the biomarker it measures (lib/sources.ts).
  const primaryId = getPrimaryId(id);
  if (primaryId) redirect(`/biomarkers/${primaryId}`);
  const db = getDb();
  const sources = getSources(id);
  const sourceOf = new Map(sources?.map((s) => [s.biomarkerId, s.source]));
  // Independent reads run together; each sequential round trip to Neon adds to every page view.
  const [authed, allBiomarkers, [biomarker], readingRows] = await Promise.all([
    isAuthed(),
    getBiomarkersWithLatest(),
    db.select().from(biomarkers).where(eq(biomarkers.id, id)),
    db
      .select()
      .from(readings)
      .where(sources ? inArray(readings.biomarkerId, sources.map((s) => s.biomarkerId)) : eq(readings.biomarkerId, id))
      .orderBy(asc(readings.takenAt)),
  ]);
  const maxPercent = getMaxDeltaPercent(allBiomarkers);
  if (!biomarker) notFound();

  const isText = biomarker.valueType === "text";
  const isAllergen = isAllergenIgE(biomarker);

  const trail: Crumb[] = [];
  if (biomarker.group && biomarker.category) {
    trail.push({
      label: biomarker.group,
      href: `/groups/${encodeURIComponent(biomarker.group)}`,
    });
    trail.push({
      label: biomarker.category,
      href: `/groups/${encodeURIComponent(biomarker.group)}/categories/${encodeURIComponent(biomarker.category)}`,
    });
  } else if (biomarker.category) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(biomarkers)
      .where(eq(biomarkers.category, biomarker.category));
    if (count >= 2) {
      trail.push({
        label: biomarker.category,
        href: `/categories/${encodeURIComponent(biomarker.category)}`,
      });
    }
  }
  trail.push({ label: biomarker.name });

  const allReadings = readingRows.map((r) => ({ ...r, source: sourceOf.get(r.biomarkerId) ?? null }));
  // Progress photos (ids only; the images load from /api/photos). Anyone can view them; attaching
  // and removing needs an unlocked session.
  const photosEnabled = PHOTO_BIOMARKER_IDS.has(id);
  const photoIdsByReading = new Map<string, string[]>();
  if (photosEnabled && allReadings.length > 0) {
    const photos = await db
      .select({ id: readingPhotos.id, readingId: readingPhotos.readingId })
      .from(readingPhotos)
      .where(inArray(readingPhotos.readingId, allReadings.map((r) => r.id)))
      .orderBy(asc(readingPhotos.createdAt));
    for (const p of photos) photoIdsByReading.set(p.readingId, [...(photoIdsByReading.get(p.readingId) ?? []), p.id]);
  }
  const showPhotos = photosEnabled && (authed || photoIdsByReading.size > 0);
  // The headline value and its range flag come from the primary source only.
  const primaryReadings = allReadings.filter((r) => r.biomarkerId === id);

  const refLow = biomarker.refLow != null ? Number(biomarker.refLow) : null;
  const refHigh = biomarker.refHigh != null ? Number(biomarker.refHigh) : null;

  const chartData = isText
    ? []
    : allReadings.map((r) => ({
        takenAt: r.takenAt,
        value: Number(r.value),
        source: r.source ?? undefined,
      }));

  const latest = primaryReadings[primaryReadings.length - 1] ?? null;
  const latestValue = !isText && latest?.value != null ? Number(latest.value) : null;
  const latestStatus = getStatus(latestValue, refLow, refHigh);
  const latestPercent = percentOutOfRange(latestValue, refLow, refHigh);
  const latestAllergen = isAllergen ? getAllergenClass(latestValue) : null;
  const latestBadge = latestAllergen
    ? getAllergenBadgeProps(latestStatus, latestAllergen)
    : getBadgeProps(latestStatus, latestPercent, maxPercent);

  // "Your normal": the nightly series behind a monthly Google Health sleep biomarker, with its personal band.
  const sleepKey = biomarker.category === SLEEP_CATEGORY ? SLEEP_BIOMARKERS.find((b) => b.name === biomarker.name)?.key : undefined;
  const nightlyKey = sleepKey && NIGHTLY_KEYS.has(sleepKey) ? (sleepKey as NightlyKey) : null;
  const nightlyPoints = nightlyKey ? ((await loadNightly()).bands[nightlyKey] ?? []) : [];

  const sortedDesc = [...allReadings].sort(
    (a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime()
  );

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <Breadcrumbs trail={trail} />

      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{biomarker.name}</h1>
            {!isText && (
              <Badge variant="outline" className={`shrink-0 ${latestBadge.className}`} style={latestBadge.style}>
                {latestAllergen ? allergenBadgeLabel(latestAllergen) : statusLabels[latestStatus]}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {biomarker.group ? `${biomarker.group} · ` : ""}
            {biomarker.category ? `${biomarker.category} · ` : ""}
            {isText
              ? "Text"
              : biomarker.valueType === "duration"
                ? "Duration (h:m)"
                : isClockUnit(biomarker.unit)
                  ? "Clock time"
                  : biomarker.unit
                  ? `Unit: ${displayUnit(biomarker.unit)}`
                  : "No unit"}
            {!isText && (refLow != null || refHigh != null)
              ? ` · Reference: ${formatRange(refLow, refHigh, biomarker.valueType, biomarker.unit)}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {authed ? (
            <>
              <AddReadingDialog
                biomarkerId={biomarker.id}
                biomarkerName={biomarker.name}
                unit={biomarker.unit}
                valueType={biomarker.valueType}
              />
              <EditBiomarkerDialog biomarker={biomarker} />
              <DeleteBiomarkerButton id={biomarker.id} name={biomarker.name} />
            </>
          ) : (
            <UnlockDialog />
          )}
        </div>
      </div>

      {!isText && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-base">Trend</CardTitle>
          </CardHeader>
          <CardContent>
            {chartData.length > 0 ? (
              <TrendChart
                data={chartData}
                unit={biomarker.unit}
                valueType={biomarker.valueType}
                refLow={refLow}
                refHigh={refHigh}
                sources={sources?.map((s) => s.source)}
              />
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">
                No readings yet — add one to see the trend.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {nightlyPoints.some((p) => p.low != null) && (
        <NightlyBandCard points={nightlyPoints} unit={biomarker.unit} valueType={biomarker.valueType} />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Readings</CardTitle>
        </CardHeader>
        <CardContent>
          {sortedDesc.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No readings yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  {sources && <TableHead>Source</TableHead>}
                  <TableHead>Value</TableHead>
                  {!isText && <TableHead>Status</TableHead>}
                  <TableHead>Notes</TableHead>
                  {showPhotos && <TableHead>Photos</TableHead>}
                  {authed && <TableHead className="w-20" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedDesc.map((r) => {
                  const value = !isText && r.value != null ? Number(r.value) : null;
                  const status = getStatus(value, refLow, refHigh);
                  const percent = percentOutOfRange(value, refLow, refHigh);
                  const allergen = isAllergen ? getAllergenClass(value) : null;
                  const badge = allergen
                    ? getAllergenBadgeProps(status, allergen)
                    : getBadgeProps(status, percent, maxPercent);
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">
                        {format(new Date(r.takenAt), "MMM d, yyyy")}
                      </TableCell>
                      {sources && (
                        <TableCell className="whitespace-nowrap text-muted-foreground">{r.source}</TableCell>
                      )}
                      <TableCell className={isText ? "max-w-[280px] whitespace-normal break-words" : "tabular-nums"}>
                        {isText ? (
                          r.textValue
                        ) : isSpecialFormat(biomarker.valueType, biomarker.unit) && value != null ? (
                          formatValue(value, biomarker.valueType, biomarker.unit)
                        ) : (
                          <>
                            {value}
                            {biomarker.unit ? ` ${biomarker.unit}` : ""}
                          </>
                        )}
                      </TableCell>
                      {!isText && (
                        <TableCell>
                          <Badge variant="outline" className={badge.className} style={badge.style}>
                            {allergen ? allergenBadgeLabel(allergen) : statusLabels[status]}
                          </Badge>
                        </TableCell>
                      )}
                      <TableCell className="max-w-[240px] truncate text-muted-foreground">
                        {r.notes ?? ""}
                      </TableCell>
                      {showPhotos && (
                        <TableCell>
                          <ReadingPhotos
                            readingId={r.id}
                            biomarkerId={biomarker.id}
                            dateLabel={format(new Date(r.takenAt), "MMM d, yyyy")}
                            photoIds={photoIdsByReading.get(r.id) ?? []}
                            canEdit={authed}
                          />
                        </TableCell>
                      )}
                      {authed && (
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <EditReadingDialog
                              reading={r}
                              biomarkerName={biomarker.name}
                              unit={biomarker.unit}
                              valueType={biomarker.valueType}
                            />
                            <DeleteReadingButton id={r.id} biomarkerId={biomarker.id} />
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {!isText && (refLow != null || refHigh != null) && <RangeNote biomarkerId={biomarker.id} name={biomarker.name} />}

      <TermsKey
        texts={biomarkerTexts(
          [{ ...biomarker, valueType: biomarker.valueType }],
          [
            "Reference",
            ...(nightlyPoints.some((p) => p.low != null) ? ["Your normal"] : []),
            ...(sources?.map((s) => s.source) ?? []),
            ...allReadings.map((r) => r.notes ?? ""),
          ]
        )}
      />
    </div>
  );
}
