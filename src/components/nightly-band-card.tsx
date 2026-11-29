import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NightlyBandChart } from "@/components/nightly-band-chart";
import type { BandPoint } from "@/lib/personal-band";
import { BASELINE_DAYS } from "@/lib/personal-band";

// "Your normal" card on a sleep biomarker's page, under the monthly trend and the population range.
export function NightlyBandCard({
  points,
  unit,
  valueType,
}: {
  points: BandPoint[];
  unit: string | null;
  valueType: string;
}) {
  const outside = points.filter((p) => p.outside).length;
  const banded = points.filter((p) => p.low != null).length;
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="text-base">Nightly vs your normal</CardTitle>
        <p className="text-xs text-muted-foreground">
          The shaded band is your normal: the average of the {BASELINE_DAYS} nights before each night, plus or minus one
          standard deviation. Red dots are nights outside it
          {banded > 0 ? ` (${outside} of ${banded} nights shown)` : ""}. It sits alongside the reference range above, which
          compares you with a typical healthy adult.
        </p>
      </CardHeader>
      <CardContent>
        <NightlyBandChart points={points} unit={unit} valueType={valueType} />
      </CardContent>
    </Card>
  );
}
