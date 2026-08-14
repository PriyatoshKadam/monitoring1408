"use client";

export function Sparkline({ data, w = 120, h = 32, color = "var(--series-1)" }: { data: number[]; w?: number; h?: number; color?: string }) {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pts = data.map((d, i) => {
    const x = (i / (data.length - 1 || 1)) * (w - 4) + 2;
    const y = h - 4 - ((d - min) / range) * (h - 8);
    return [x, y];
  });
  const path = pts.map((p, i) => (i === 0 ? "M" : "L") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} />
    </svg>
  );
}

export function Dial({ pct, color = "var(--good)", size = 62 }: { pct: number; color?: string; size?: number }) {
  const r = size / 2 - 6;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(Math.max(pct, 0), 100) / 100);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--gridline)" strokeWidth={6} />
      <circle
        cx={c}
        cy={c}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={6}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${c} ${c})`}
      />
    </svg>
  );
}

export function Badge({ text, kind }: { text: string; kind: "good" | "warning" | "critical" | "serious" | "info" }) {
  const cls = kind === "good" ? "b-ok" : kind === "warning" ? "b-warn" : kind === "critical" ? "b-critical" : kind === "serious" ? "b-serious" : "b-info";
  return (
    <span className={`badge ${cls}`}>
      <span className={`dot ${cls}`} />
      {text}
    </span>
  );
}

export function Delta({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span className={`delta ${up ? "up" : "down"}`}>
      {up ? "▲" : "▼"} {Math.abs(value)}%
    </span>
  );
}
