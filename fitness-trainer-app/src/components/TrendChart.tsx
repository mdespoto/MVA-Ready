import { useMemo, useRef, useState } from "react";

export interface TrendPoint {
  x: number; // timestamp (ms)
  y: number;
}

export interface TrendSeries {
  label: string;
  color: string;
  points: TrendPoint[]; // must share the same x values across all series in one chart
  area?: boolean;
}

interface TrendChartProps {
  series: TrendSeries[];
  unit?: string;
  targetValue?: number;
  targetLabel?: string;
  formatX: (x: number) => string;
  formatY?: (y: number) => string;
  height?: number;
}

const W = 640;
const PAD_L = 46;
const PAD_R = 18;
const PAD_T = 18;

export default function TrendChart({ series, unit = "", targetValue, targetLabel, formatX, formatY, height = 230 }: TrendChartProps) {
  const H = height;
  const PAD_B = 28;
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const xs = useMemo(() => Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.x)))).sort((a, b) => a - b), [series]);

  const { minV, maxV, minX, maxX } = useMemo(() => {
    const allVals = series.flatMap((s) => s.points.map((p) => p.y));
    if (targetValue != null) allVals.push(targetValue);
    let lo = Math.min(...allVals);
    let hi = Math.max(...allVals);
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;
    let x0 = Math.min(...xs);
    let x1 = Math.max(...xs);
    if (x0 === x1) {
      x0 -= 86400000;
      x1 += 86400000;
    }
    return { minV: lo, maxV: hi, minX: x0, maxX: x1 };
  }, [series, targetValue, xs]);

  function px(x: number) {
    return PAD_L + ((x - minX) / (maxX - minX)) * (W - PAD_L - PAD_R);
  }
  function py(v: number) {
    return H - PAD_B - ((v - minV) / (maxV - minV)) * (H - PAD_T - PAD_B);
  }
  const fmtY = formatY ?? ((v: number) => `${Math.round(v * 10) / 10}`);

  const steps = 4;
  const gridY = Array.from({ length: steps + 1 }, (_, i) => minV + ((maxV - minV) * i) / steps);

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || xs.length === 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    xs.forEach((x, i) => {
      const d = Math.abs(px(x) - relX);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setHoverIdx(best);
  }

  const hoverX = hoverIdx != null ? xs[hoverIdx] : null;
  const pct = hoverX != null ? (px(hoverX) / W) * 100 : 0;

  return (
    <div className="trend-chart">
      {series.length > 1 && (
        <div className="chart-legend" style={{ marginBottom: "0.5rem" }}>
          {series.map((s) => (
            <span className="key" key={s.label}>
              <span className="swatch" style={{ background: s.color }} /> {s.label}
            </span>
          ))}
        </div>
      )}
      <svg
        ref={svgRef}
        className="trend-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {gridY.map((v, i) => (
          <g key={i}>
            <line x1={PAD_L} y1={py(v)} x2={W - PAD_R} y2={py(v)} className="grid-line" />
            <text x={PAD_L - 6} y={py(v) + 3.5} className="axis-label" textAnchor="end">
              {fmtY(v)}
            </text>
          </g>
        ))}

        {targetValue != null && (
          <>
            <line x1={PAD_L} y1={py(targetValue)} x2={W - PAD_R} y2={py(targetValue)} className="target-line" />
            <text x={W - PAD_R} y={py(targetValue) - 6} className="axis-label" textAnchor="end">
              {targetLabel ?? "Cilj"}: {fmtY(targetValue)} {unit}
            </text>
          </>
        )}

        {series.map((s) => {
          const sorted = [...s.points].sort((a, b) => a.x - b.x);
          const d = sorted.map((p, i) => `${i === 0 ? "M" : "L"}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(" ");
          const areaD =
            s.area && sorted.length > 0
              ? `${d} L${px(sorted[sorted.length - 1].x).toFixed(1)},${(H - PAD_B).toFixed(1)} L${px(sorted[0].x).toFixed(1)},${(H - PAD_B).toFixed(1)} Z`
              : null;
          const last = sorted[sorted.length - 1];
          const lastPx = last ? px(last.x) : 0;
          const anchor = lastPx > W - 90 ? "end" : "start";
          const labelX = anchor === "end" ? lastPx - 8 : lastPx + 8;
          return (
            <g key={s.label}>
              {areaD && <path d={areaD} className="chart-area" fill={s.color} stroke="none" />}
              <path d={d} className="chart-line" stroke={s.color} />
              {sorted.map((p, i) => (
                <circle key={i} cx={px(p.x)} cy={py(p.y)} r={4} fill={s.color} className="chart-marker" />
              ))}
              {last && (
                <text x={labelX} y={py(last.y) + 4} className="end-label" textAnchor={anchor} fill={s.color}>
                  {fmtY(last.y)} {unit}
                </text>
              )}
            </g>
          );
        })}

        {hoverX != null && <line x1={px(hoverX)} y1={PAD_T} x2={px(hoverX)} y2={H - PAD_B} stroke="var(--border-strong)" strokeWidth={1} />}
      </svg>

      {hoverX != null && (
        <div className="chart-tooltip" style={{ left: `${pct}%` }}>
          <div style={{ marginBottom: series.length > 1 ? "0.25rem" : 0 }}>{formatX(hoverX)}</div>
          {series.map((s) => {
            const pt = s.points.find((p) => p.x === hoverX);
            if (!pt) return null;
            return (
              <div className="row" key={s.label}>
                <span className="dot" style={{ background: s.color }} />
                <strong>
                  {fmtY(pt.y)} {unit}
                </strong>
                {series.length > 1 && <span style={{ opacity: 0.75 }}>{s.label}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
