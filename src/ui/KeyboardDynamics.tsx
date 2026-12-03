import type { KeyDynamics } from '../analysis/dynamics';
import { midiName } from '../analysis/notes';
import { KEY_RANGE } from '../store';

// H2 − H1 across the 73 keys at p (dotted), f (dashed) and ff (solid). Keys
// that jump out of their neighbours' line are voiced unlike them.

const W = 340;
const H = 140;
const L = 26;
const R = 6;
const T = 8;
const B = 22;
const DB0 = -40;
const DB1 = 15;

const x = (m: number) => L + ((m - KEY_RANGE.lowest) / (KEY_RANGE.highest - KEY_RANGE.lowest)) * (W - L - R);
const y = (db: number) => T + ((DB1 - Math.max(DB0, Math.min(DB1, db))) / (DB1 - DB0)) * (H - T - B);

const STYLE: Record<'p' | 'f' | 'ff', { dash?: string; width: number }> = {
  p: { dash: '1 3', width: 1.5 },
  f: { dash: '4 3', width: 1.2 },
  ff: { width: 1.5 },
};

export function KeyboardDynamics({ dynamics, selected }: { dynamics: Record<number, KeyDynamics>; selected: number | null }) {
  const series = (['p', 'f', 'ff'] as const).map((k) => {
    // Break the line where a key has no reading.
    const runs: string[][] = [[]];
    for (let m = KEY_RANGE.lowest; m <= KEY_RANGE.highest; m++) {
      const r = dynamics[m]?.[k];
      if (r) runs[runs.length - 1].push(`${x(m).toFixed(1)},${y(r.h2).toFixed(1)}`);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    return { k, runs };
  });
  const octaves = [];
  for (let m = KEY_RANGE.lowest; m <= KEY_RANGE.highest; m += 12) octaves.push(m);

  return (
    <svg class="kb-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="H2 minus H1 across the keyboard at p, f and ff">
      {[-40, -20, 0].map((db) => (
        <>
          <line x1={L} x2={W - R} y1={y(db)} y2={y(db)} class="dyn-grid" />
          <text x={L - 4} y={y(db) + 3} text-anchor="end" class="svg-meta">{db === 0 ? '0' : `−${-db}`}</text>
        </>
      ))}
      {octaves.map((m) => (
        <text x={x(m)} y={H - 6} text-anchor="middle" class="svg-meta">{midiName(m)}</text>
      ))}
      {selected !== null && <line x1={x(selected)} x2={x(selected)} y1={T} y2={H - B} stroke="currentColor" stroke-opacity="0.35" />}
      {series.map(({ k, runs }) =>
        runs.map((pts) =>
          pts.length > 1 ? (
            <polyline points={pts.join(' ')} fill="none" stroke="currentColor" stroke-width={STYLE[k].width} stroke-dasharray={STYLE[k].dash} />
          ) : pts.length === 1 ? (
            <circle cx={pts[0].split(',')[0]} cy={pts[0].split(',')[1]} r="1.8" fill="currentColor" />
          ) : null,
        ),
      )}
      <text x={W - R} y={T + 8} text-anchor="end" class="svg-meta">··· p   - - f   — ff</text>
    </svg>
  );
}
