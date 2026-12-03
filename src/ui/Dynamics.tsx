import { modelVoicing, nextDynamic, voicingCurve, vsTarget, type KeyDynamics } from '../analysis/dynamics';
import { DYNAMICS, type Dynamic } from '../analysis/zones';
import type { DynamicEdges } from '../analysis/levels';
import { num, signed } from '../format';
import { Row, Section, Tick } from './parts';

// Section 05 on the Voice screen: the key played at p, f and ff, against the
// curve its estimated offset predicts and the curve of the target.

const W = 320;
const H = 150;
const S0 = 0;
const S1 = 2.2; // swing axis, curve widths
const DB0 = -40;
const DB1 = 15;
const L = 30;
const R = 8;
const T = 10;
const B = 28;

const x = (sw: number) => L + ((Math.min(S1, sw) - S0) / (S1 - S0)) * (W - L - R);
const y = (db: number) => T + ((DB1 - Math.max(DB0, Math.min(DB1, db))) / (DB1 - DB0)) * (H - T - B);
const line = (pts: { swing: number; h2: number }[]) => pts.map((p) => `${x(p.swing).toFixed(1)},${y(p.h2).toFixed(1)}`).join(' ');

export interface DynamicsProps {
  keyName: string | null;
  dynamics: KeyDynamics | undefined;
  /** Dynamic of the last strike on this key, if any. */
  lastDynamic: Dynamic | null;
  /** The dynamic that was asked for when that strike came in. */
  wanted: Dynamic | null;
  /** Estimated offset of this key, curve widths. */
  offset: number | null;
  /** Offset to match (the reference key's or the target zone's centre). */
  targetOffset: number | null;
  targetName: string;
  /** Current p / f / ff cutoffs, peak dBFS. */
  edges: DynamicEdges;
  recentPeaks: number[];
  /** Peak of the last strike on this key, dBFS. */
  lastPeak: number | null;
  calStep: null | { step: 'p' } | { step: 'ff'; p: number } | { step: 'error'; message: string };
  onCalibrate: () => void;
  onCancelCalibration: () => void;
  onResetCalibration: () => void;
  onClear: () => void;
}

/** Strike levels against the p / f / ff bands: where each strike landed. */
function LevelMeter({ edges, recent, last }: { edges: DynamicEdges; recent: number[]; last: number | null }) {
  const span = edges.ff - edges.f;
  const lo = Math.min(edges.f - span, ...recent.slice(-12), last ?? Infinity) - 3;
  const hi = Math.max(edges.ff + span, ...recent.slice(-12), last ?? -Infinity, 0) + 0;
  const w = 320;
  const X = (db: number) => 4 + ((Math.max(lo, Math.min(hi, db)) - lo) / (hi - lo)) * (w - 8);
  return (
    <svg class="dyn-chart" viewBox={`0 0 ${w} 52`} role="img" aria-label="Where your strikes land between p, f and ff">
      <rect x={X(edges.f)} y="8" width={X(edges.ff) - X(edges.f)} height="22" class="dyn-band-f" />
      <rect x={X(edges.ff)} y="8" width={X(hi) - X(edges.ff)} height="22" class="dyn-band-ff" />
      <rect x={X(lo)} y="8" width={X(hi) - X(lo)} height="22" fill="none" stroke="currentColor" />
      <text x={(X(lo) + X(edges.f)) / 2} y="23" text-anchor="middle" class="dyn-band-label">p</text>
      <text x={(X(edges.f) + X(edges.ff)) / 2} y="23" text-anchor="middle" class="dyn-band-label">f</text>
      <text x={(X(edges.ff) + X(hi)) / 2} y="23" text-anchor="middle" class="dyn-band-label">ff</text>
      {recent.slice(-12, last !== null ? -1 : undefined).map((db) => (
        <line x1={X(db)} x2={X(db)} y1="4" y2="34" stroke="currentColor" stroke-opacity="0.35" />
      ))}
      {last !== null && <rect x={X(last) - 2} y="1" width="4" height="36" fill="currentColor" />}
      <text x={X(lo)} y="48" class="svg-meta">{Math.round(lo)} dBFS</text>
      <text x={X(edges.f)} y="48" text-anchor="middle" class="svg-meta">{Math.round(edges.f)}</text>
      <text x={X(edges.ff)} y="48" text-anchor="middle" class="svg-meta">{Math.round(edges.ff)}</text>
      <text x={X(hi)} y="48" text-anchor="end" class="svg-meta">{Math.round(hi)}</text>
    </svg>
  );
}

export function Dynamics(p: DynamicsProps) {
  const d = p.dynamics;
  const next = nextDynamic(d);
  const diff = p.targetOffset !== null ? vsTarget(d, p.targetOffset) : undefined;
  const matched = diff !== undefined && Math.abs(diff) <= 2;

  let prompt = next ? `Play ${p.keyName ?? 'the key'} ${next}.` : 'All three dynamics captured. Play any of them again to update it.';
  const cal = p.calStep;
  if (cal?.step === 'p') prompt = 'Calibrating. Play one key at your normal p, the softest you would really play.';
  else if (cal?.step === 'ff') prompt = `Got p at ${num(cal.p, 0)} dBFS. Now play the same key at your ff.`;
  else if (cal?.step === 'error') prompt = cal.message;
  if (!cal && p.lastDynamic && p.wanted && p.lastDynamic !== p.wanted) {
    const order = DYNAMICS.indexOf(p.lastDynamic) - DYNAMICS.indexOf(p.wanted);
    prompt = `Heard ${p.lastDynamic}${p.lastPeak !== null ? ` (${num(p.lastPeak, 0)} dBFS)` : ''}, kept as ${p.lastDynamic}. For ${p.wanted}, play ${order > 0 ? 'softer' : 'harder'}.`;
  }

  let hint = 'Matching the offset makes keys match at every dynamic, not only at the one you played.';
  if (diff !== undefined && p.offset !== null && p.targetOffset !== null) {
    if (matched) hint = `Follows ${p.targetName} from p to ff.`;
    else {
      const away = p.offset < p.targetOffset;
      hint = `${signed(diff, 1)} dB ${diff > 0 ? 'brighter' : 'duller'} than ${p.targetName} across the dynamics. Move the tine tip ${away ? 'away from' : 'toward'} the pickup centre.`;
    }
  }

  return (
    <Section index="05" title="Dynamics" aside={<span class="muted">p · f · ff</span>}>
      <div class="dyn-slots">
        {DYNAMICS.map((k) => {
          const r = d?.[k];
          return (
            <div class={`dyn-slot ${r ? 'done' : ''} ${next === k ? 'next' : ''}`}>
              <span class="dyn-mark">{k}</span>
              <span class="mono">{r ? `${signed(r.h2, 1)} dB` : '—'}</span>
              <span class="meta mono muted">{r ? (r.peakDb !== undefined ? `${num(r.peakDb, 0)} dBFS` : 'captured') : next === k ? 'next' : ''}</span>
            </div>
          );
        })}
      </div>
      <p>{prompt}</p>
      <LevelMeter edges={p.edges} recent={p.recentPeaks} last={p.lastPeak} />
      <p class="meta muted">
        Each strike's peak level against your p, f and ff bands. {p.edges.source === 'calibrated'
          ? 'Bands from your calibration.'
          : p.edges.source === 'auto'
            ? 'Bands estimated from your recent strikes; calibrate for steadier ones.'
            : 'Default bands until you calibrate or play a wider range.'}
      </p>
      <div class="pair">
        {cal && cal.step !== 'error' ? (
          <button type="button" class="btn" onClick={p.onCancelCalibration}>Cancel calibration</button>
        ) : (
          <button type="button" class="btn" onClick={p.onCalibrate}>Calibrate p and ff</button>
        )}
        <button type="button" class="btn quiet" disabled={p.edges.source !== 'calibrated'} onClick={p.onResetCalibration}>Use recent strikes</button>
      </div>
      <svg class="dyn-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Voicing against dynamics: H2 minus H1 for p, f and ff">
        <text x={W - R} y={H - 6} text-anchor="end" class="svg-meta">swing while measured, w →</text>
        {[0.5, 1, 1.5, 2].map((sw) => (
          <text x={x(sw)} y={H - 16} text-anchor="middle" class="svg-meta">{num(sw, 1)}</text>
        ))}
        {[-40, -20, 0].map((db) => (
          <>
            <line x1={L} x2={W - R} y1={y(db)} y2={y(db)} class="dyn-grid" />
            <text x={L - 4} y={y(db) + 3} text-anchor="end" class="svg-meta">{db === 0 ? '0' : `−${-db}`}</text>
          </>
        ))}
        {p.targetOffset !== null && <polyline points={line(voicingCurve(p.targetOffset))} fill="none" stroke="currentColor" stroke-dasharray="4 3" />}
        {p.offset !== null && <polyline points={line(voicingCurve(p.offset))} fill="none" stroke="currentColor" stroke-width="1.5" />}
        {DYNAMICS.map((k) => {
          const r = d?.[k];
          if (!r || r.at === undefined) return null;
          return (
            <>
              <rect x={x(r.at) - 4} y={y(r.h2) - 4} width="8" height="8" fill="currentColor" />
              <text x={x(r.at) + 7} y={y(r.h2) - 6} class="svg-meta">{k}</text>
            </>
          );
        })}
      </svg>
      <p class="meta muted">H2 − H1 in dB against how far the tine swings while the tone is measured (louder: further right). Solid: this key's estimated offset. Dashed: {p.targetName}. Squares: your strikes (only those with a good pickup fit).</p>
      <Row index="05.1" label="Vs target, p to ff">
        <span class="mono">{diff === undefined ? '—' : `${signed(diff, 1)} dB`}</span>
        {matched && <Tick label="Matches the target" />}
      </Row>
      <Row index="05.2" label="Growth, p to ff">
        <span class="mono">{d?.p && d?.ff ? `${signed(d.ff.h2 - d.p.h2, 1)} dB` : '—'}</span>
      </Row>
      {p.targetOffset !== null && d?.ff?.at !== undefined && (
        <Row index="05.3" label="Target at this ff">
          <span class="mono">{signed(modelVoicing(p.targetOffset, d.ff.at!).h2, 1)} dB</span>
        </Row>
      )}
      <p class="hint">{hint}</p>
      <button type="button" class="btn quiet" disabled={!d} onClick={p.onClear}>Clear this key's dynamics</button>
    </Section>
  );
}
