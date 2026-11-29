import { format, parseISO } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RecoveryChart } from "@/components/recovery-chart";
import { recoveryLabel, type Recovery } from "@/lib/recovery";

// Daily recovery on the Sleep page: the latest night large, a recent daily chart, and the formula.
export function RecoveryCard({ recovery }: { recovery: Recovery[] }) {
  const latest = recovery[recovery.length - 1];
  return (
    <Card className="mb-8">
      <CardHeader>
        <CardTitle className="text-base">Daily recovery</CardTitle>
      </CardHeader>
      <CardContent>
        {!latest ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No recovery score yet: it needs about two weeks of synced nightly HRV or resting heart rate to learn your
            normal.
          </p>
        ) : (
          <div className="flex flex-col gap-6 md:flex-row md:items-center">
            <div className="shrink-0 md:w-48">
              <div className="text-6xl font-semibold tabular-nums tracking-tight">{latest.score}</div>
              <div className="text-sm font-medium">{recoveryLabel(latest.score)}</div>
              <div className="text-xs text-muted-foreground">Night ending {format(parseISO(latest.date), "MMM d, yyyy")}</div>
            </div>
            <div className="min-w-0 flex-1">
              <RecoveryChart data={recovery.map((r) => ({ date: r.date, label: format(parseISO(r.date), "MMM d"), score: r.score }))} />
            </div>
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          Recovery score is 0 to 100 for each night: 40% HRV and 30% resting heart rate, each compared with your normal
          (your 30-day average; 50 means typical for you, and each standard deviation better or worse moves it 25
          points), plus 30% sleep (time asleep against 8h, blended with sleep efficiency against 85%). A part with no
          data is left out and the rest are reweighted. It is a wellness estimate from wrist-device data, not a medical
          measurement.
        </p>
      </CardContent>
    </Card>
  );
}
