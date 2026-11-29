"use client";

import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO } from "date-fns";
import { formatValue, isSpecialFormat } from "@/lib/display";
import type { BandPoint } from "@/lib/personal-band";

const BAND = "#7c5cd6";
const OUTSIDE = "#e5484d";

// Nightly values against "your normal": a shaded band of the 30 nights before each night (mean +/- 1 SD).
// Nights outside it are red. Shown alongside, never instead of, the population reference range.
export function NightlyBandChart({
  points,
  unit,
  valueType = "number",
}: {
  points: BandPoint[];
  unit: string | null;
  valueType?: string;
}) {
  const fmt = (v: number) => formatValue(v, valueType, unit);
  const special = isSpecialFormat(valueType, unit);
  const data = points.map((p) => ({
    ...p,
    label: format(parseISO(p.date), "MMM d"),
    band: p.low != null && p.high != null ? [p.low, p.high] : null,
  }));
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 16, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            axisLine={{ stroke: "var(--border)" }}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            width={60}
            domain={["auto", "auto"]}
            unit={!special && unit ? ` ${unit}` : undefined}
            tickFormatter={special ? fmt : undefined}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 12,
              color: "var(--popover-foreground)",
            }}
            labelStyle={{ color: "var(--popover-foreground)" }}
            itemStyle={{ color: "var(--popover-foreground)" }}
            formatter={(value, name) =>
              name === "Your normal" && Array.isArray(value)
                ? [`${fmt(Number(value[0]))} to ${fmt(Number(value[1]))}`, name]
                : [fmt(Number(value)), name]
            }
          />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
          <Area
            type="monotone"
            dataKey="band"
            name="Your normal"
            stroke="none"
            fill={BAND}
            fillOpacity={0.18}
            isAnimationActive={false}
            activeDot={false}
          />
          <Line
            type="monotone"
            dataKey="value"
            name="Night"
            stroke="#2a78d6"
            strokeWidth={2}
            isAnimationActive={false}
            dot={(props: { cx?: number; cy?: number; index?: number; payload?: BandPoint }) => {
              const { cx, cy, index, payload } = props;
              if (cx == null || cy == null) return <g key={index} />;
              return payload?.outside ? (
                <circle key={index} cx={cx} cy={cy} r={5} fill={OUTSIDE} stroke="var(--background)" strokeWidth={1} />
              ) : (
                <circle key={index} cx={cx} cy={cy} r={2.5} fill="#2a78d6" />
              );
            }}
            activeDot={{ r: 6 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
