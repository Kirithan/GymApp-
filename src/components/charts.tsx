import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { addDays, fmtDay, isoDate, weekStart } from '../lib/utils';

export interface Pt {
  t: number;
  y: number;
  label?: string;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || 320);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTicks(min: number, max: number, count = 3): number[] {
  if (min === max) return [min];
  const span = max - min;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

let gradId = 0;

export function LineChart(props: { points: Pt[]; height?: number; format: (y: number) => string; color?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [sel, setSel] = useState<number | null>(null);
  const [gid] = useState(() => `g${++gradId}`);
  const h = props.height ?? 190;
  const pts = props.points;
  const color = props.color ?? 'var(--accent)';
  useEffect(() => setSel(null), [pts]);

  if (!pts.length) return <div ref={ref} class="chart" style={{ height: h }} />;

  const padL = 40;
  const padR = 12;
  const padT = 22;
  const padB = 24;
  const ys = pts.map((p) => p.y);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (lo === hi) {
    lo -= Math.max(1, Math.abs(lo) * 0.1);
    hi += Math.max(1, Math.abs(hi) * 0.1);
  }
  const pad = (hi - lo) * 0.12;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const t0 = pts[0].t;
  const t1 = pts[pts.length - 1].t;
  const iw = Math.max(10, width - padL - padR);
  const ih = h - padT - padB;
  const x = (t: number) => (t1 === t0 ? padL + iw / 2 : padL + ((t - t0) / (t1 - t0)) * iw);
  const y = (v: number) => padT + ih - ((v - lo) / (hi - lo)) * ih;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const area = `${line}L${x(pts[pts.length - 1].t).toFixed(1)},${padT + ih}L${x(pts[0].t).toFixed(1)},${padT + ih}Z`;
  const ticks = niceTicks(lo, hi, 3);
  const active = sel ?? pts.length - 1;

  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const px = clientX - r.left;
    let best = 0;
    let bd = Infinity;
    pts.forEach((p, i) => {
      const d = Math.abs(x(p.t) - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setSel(best);
  };

  const ap = pts[active];
  const tipX = Math.min(Math.max(x(ap.t), 60), width - 60);

  return (
    <div ref={ref} class="chart" style={{ height: h }}>
      <svg
        width={width}
        height={h}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && pick(e.clientX, e.currentTarget)}
        role="img"
        aria-label="Graphique de progression"
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color={color} stop-opacity="0.28" />
            <stop offset="100%" stop-color={color} stop-opacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g>
            <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-dasharray="3 4" />
            <text x={padL - 8} y={y(v) + 4} text-anchor="end">
              {props.format(v)}
            </text>
          </g>
        ))}
        {pts.length > 1 && <path d={area} fill={`url(#${gid})`} />}
        {pts.length > 1 && <path d={line} fill="none" stroke={color} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />}
        {pts.length <= 40 &&
          pts.map((p, i) => <circle cx={x(p.t)} cy={y(p.y)} r={i === active ? 0 : 3} fill="var(--surface)" stroke={color} stroke-width="2" />)}
        <line x1={x(ap.t)} x2={x(ap.t)} y1={padT - 4} y2={padT + ih} stroke={color} stroke-opacity="0.35" />
        <circle cx={x(ap.t)} cy={y(ap.y)} r="6" fill={color} stroke="var(--surface)" stroke-width="2.5" />
        <text x={padL} y={h - 4} text-anchor="start">
          {fmtDay(isoDate(pts[0].t))}
        </text>
        {pts.length > 1 && (
          <text x={width - padR} y={h - 4} text-anchor="end">
            {fmtDay(isoDate(pts[pts.length - 1].t))}
          </text>
        )}
      </svg>
      <div class="tip" style={{ left: tipX }}>
        {ap.label ?? fmtDay(isoDate(ap.t))} · {props.format(ap.y)}
      </div>
    </div>
  );
}

export function Sparkline(props: { values: number[]; width?: number; height?: number; color?: string }) {
  const w = props.width ?? 76;
  const h = props.height ?? 30;
  const v = props.values;
  if (v.length < 2) return <svg width={w} height={h} aria-hidden="true" />;
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const span = hi - lo || 1;
  const pts = v.map((y, i) => [(i / (v.length - 1)) * (w - 4) + 2, h - 3 - ((y - lo) / span) * (h - 6)]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} aria-hidden="true" style={{ overflow: 'visible' }}>
      <path d={d} fill="none" stroke={props.color ?? 'var(--accent)'} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.8" fill={props.color ?? 'var(--accent)'} />
    </svg>
  );
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Calendrier de régularité façon GitHub : une colonne par semaine, lundi en haut. */
export function Heatmap(props: { days: Set<string>; weeks?: number; colorOf?: (d: string) => string | undefined }) {
  const weeks = props.weeks ?? 18;
  const today = isoDate();
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const cells: string[] = [];
  for (let i = 0; i < weeks * 7; i++) cells.push(addDays(start, i));
  const labels: string[] = [];
  for (let c = 0; c < weeks; c++) {
    const d = cells[c * 7];
    const prev = c > 0 ? cells[(c - 1) * 7] : null;
    labels.push(!prev || d.slice(5, 7) !== prev.slice(5, 7) ? MONTHS[Number(d.slice(5, 7)) - 1] : '');
  }
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${weeks}, 1fr)`, gap: 3, marginBottom: 4 }}>
        {labels.map((l) => (
          <span class="xs faint" style={{ whiteSpace: 'nowrap', overflow: 'visible', fontSize: 10.5 }}>
            {l}
          </span>
        ))}
      </div>
      <div class="heat" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {cells.map((d) => {
          const on = props.days.has(d);
          const color = on ? props.colorOf?.(d) : undefined;
          return <i class={(on ? 'on ' : '') + (d === today ? 'today ' : '') + (d > today ? 'future' : '')} style={color ? { background: color } : undefined} title={d} />;
        })}
      </div>
    </div>
  );
}
