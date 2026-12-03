import { modelVoicing, nextDynamic, voicingCurve, vsTarget, type KeyDynamics } from '../analysis/dynamics';
import { DYNAMICS, type Dynamic } from '../analysis/zones';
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
  onClear: () => void;
}

export function Dynamics(p: DynamicsProps) {
  const d = p.dynamics;
  const next = nextDynamic(d);
  const diff = p.targetOffset !== null ? vsTarget(d, p.targetOffset) : undefined;
  const matched = diff !== undefined && Math.abs(diff) <= 2;

  let prompt = next ? `Play ${p.keyName ?? 'the key'} ${next}.` : 'All three dynamics captured. Play any of them again to update it.';
  if (p.lastDynamic && p.wanted && p.lastDynamic !== p.wanted) {
    const order = DYNAMICS.indexOf(p.lastDynamic) - DYNAMICS.indexOf(p.wanted);
    prompt = `Heard ${p.lastDynamic}, kept as ${p.lastDynamic}. For ${p.wanted}, play ${order > 0 ? 'softer' : 'harder'}.`;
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
              <span class="meta mono muted">{r ? `swing ${num(r.swing, 2)}` : next === k ? 'next' : ''}</span>
            </div>
          );
        })}
      </div>
      <p>{prompt}</p>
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
          if (!r) return null;
          return (
            <>
              <rect x={x(r.at) - 4} y={y(r.h2) - 4} width="8" height="8" fill="currentColor" />
              <text x={x(r.at) + 7} y={y(r.h2) - 6} class="svg-meta">{k}</text>
            </>
          );
        })}
      </svg>
      <p class="meta muted">H2 − H1 in dB against how far the tine swings while the tone is measured (louder: further right). Solid: this key's estimated offset. Dashed: {p.targetName}. Squares: your strikes.</p>
      <Row index="05.1" label="Vs target, p to ff">
        <span class="mono">{diff === undefined ? '—' : `${signed(diff, 1)} dB`}</span>
        {matched && <Tick label="Matches the target" />}
      </Row>
      <Row index="05.2" label="Growth, p to ff">
        <span class="mono">{d?.p && d?.ff ? `${signed(d.ff.h2 - d.p.h2, 1)} dB` : '—'}</span>
      </Row>
      {p.targetOffset !== null && d?.ff && (
        <Row index="05.3" label="Target at this ff">
          <span class="mono">{signed(modelVoicing(p.targetOffset, d.ff.at).h2, 1)} dB</span>
        </Row>
      )}
      <p class="hint">{hint}</p>
      <button type="button" class="btn quiet" disabled={!d} onClick={p.onClear}>Clear this key's dynamics</button>
    </Section>
  );
}
