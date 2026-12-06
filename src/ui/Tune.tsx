import type { LiveReading, StrikeResult } from '../analysis/analyzer';
import { SETTLE_S } from '../analysis/analyzer';
import { midiName, midiToFreq } from '../analysis/notes';
import { num, signed, statusOf } from '../format';
import { KEY_RANGE } from '../store';
import { Needle, Segmented, Tick, Toggle } from './parts';

export interface TuneProps {
  last: StrikeResult | null;
  /** Reading while the note still rings; replaced by `last` when it ends. */
  live: LiveReading | null;
  currentMidi: number;
  walk: boolean;
  lock: boolean;
  tolerance: 1 | 3 | 5;
  a4: number;
  warning: string | null;
  onWalk: () => void;
  onLock: () => void;
  onKey: (midi: number) => void;
  onTolerance: (t: 1 | 3 | 5) => void;
}

const TRACE_S = 1.5;

export function Tune(p: TuneProps) {
  const shown = p.last;
  const live = p.live;
  const midi = live ? live.midi : shown ? shown.midi : p.currentMidi;
  const c = live ? live.cents : shown ? shown.cents : null;
  const status = statusOf(c ?? undefined, p.tolerance, 3);
  const inTol = status === 'good';
  const walkMovedOn = !live && p.walk && !p.lock && shown && shown.midi !== p.currentMidi;

  let line = 'Strike a key.';
  let comment = 'It will not tune itself.';
  if (c !== null) {
    comment = '';
    if (live) comment = 'Still ringing. Final reading when it fades.';
    if (inTol) {
      line = 'In tolerance.';
      if (!live) comment = 'Leave it alone.';
    } else if (c > 0) line = 'Sharp. Move the spring toward the tip.';
    else line = 'Flat. Move the spring toward the base.';
  }

  let hint = 'The attack of a tine reads sharp, so it is ignored. The reading uses the settled tone.';
  if (walkMovedOn) hint = `${shown!.name} done. Next: ${midiName(p.currentMidi)}. Strike it.`;
  else if (p.walk && !p.lock) hint = `Guided walk: tune ${midiName(p.currentMidi)} to ±${p.tolerance} cents, then it moves on.`;
  else if (p.lock) hint = `Locked on ${midiName(p.currentMidi)}. Neighbours ringing will not confuse it.`;

  const ac = c === null ? 0 : Math.abs(c);
  const strobeStyle = {
    animationDuration: ac < 0.25 ? '1s' : `${Math.min(20, 5 / ac).toFixed(2)}s`,
    animationDirection: c !== null && c < 0 ? 'reverse' : 'normal',
    animationPlayState: c === null || ac < 0.25 ? 'paused' : 'running',
  };

  const tx = (t: number) => (t / TRACE_S) * 300;
  const ty = (v: number) => Math.max(3, Math.min(60, 36 - v * 1.6));
  const points = shown && !live ? shown.trace.filter((pt) => pt.t <= TRACE_S).map((pt) => `${tx(pt.t).toFixed(1)},${ty(pt.cents).toFixed(1)}`).join(' ') : '';

  return (
    <div class="tune stack-16">
      <div class="pair tune-modes">
        <Toggle on={p.walk} onClick={p.onWalk}>Guided walk: {p.walk ? 'on' : 'off'}</Toggle>
        <Toggle on={p.lock} onClick={p.onLock}>{p.lock ? `Locked on ${midiName(p.currentMidi)}` : 'Auto detect'}</Toggle>
      </div>

      <div class="col col-main tune-main">
      <div class="key-line section">
        <div class="stack-4">
          <span class="meta mono muted">Key {midi - KEY_RANGE.lowest + 1}/73 · {num(midiToFreq(midi, p.a4), 2)} Hz</span>
          <span class="name key-name">{midiName(midi)}</span>
        </div>
        <div class="pair-tight">
          <button type="button" class="btn square" aria-label="Previous key" onClick={() => p.onKey(Math.max(KEY_RANGE.lowest, p.currentMidi - 1))}>←</button>
          <button type="button" class="btn square" aria-label="Next key" onClick={() => p.onKey(Math.min(KEY_RANGE.highest, p.currentMidi + 1))}>→</button>
        </div>
      </div>

      <div class="cents-block stack-8">
      <div class="cents-line">
        <span class="mono cents" aria-live="polite">{c === null ? '—' : signed(c, 1)}</span>
        <span class="mono muted">cents</span>
        {inTol && !live && <Tick label="In tolerance" />}
        {live && <span class="live-tag">LIVE</span>}
      </div>
      <div class="status-line">
        {line} {comment && <span class="comment">{comment}</span>}
      </div>
      </div>

      <Needle value={c === null ? null : Math.max(-20, Math.min(20, c))} range={20} zoneHalf={p.tolerance} labels={['−20', '+20', '0']} />
      </div>
      <div class="strobe" style={strobeStyle} aria-hidden="true" />

      <div class="col col-side tune-side">
      <div class="stack-8 tune-trace">
        <div class="meta muted split">
          <span>Pitch through the last strike</span>
          <span class="mono">{live ? `${num(live.f0, 2)} Hz · live` : shown ? `${num(shown.f0, 2)} Hz · frozen` : 'No strike yet'}</span>
        </div>
        <svg class="trace" viewBox="0 0 300 72" role="img" aria-label="Pitch of the last strike over time">
          <rect x="0" y={36 - p.tolerance * 1.6} width="300" height={p.tolerance * 3.2} class="trace-band" />
          <line x1="0" y1="36" x2="300" y2="36" class="trace-zero" />
          <line x1={tx(SETTLE_S)} y1="0" x2={tx(SETTLE_S)} y2="72" class="trace-split" />
          {points && <polyline points={points} class="trace-line" />}
        </svg>
        <div class="meta muted">Left of the line: the attack, ignored. Right: the settled tone, measured.</div>
      </div>

      <div class="split center tune-tol">
        <span class="muted">Tolerance, cents</span>
        <Segmented
          label="Tolerance"
          mono
          value={p.tolerance}
          options={[{ value: 1, label: '±1' }, { value: 3, label: '±3' }, { value: 5, label: '±5' }]}
          onChange={p.onTolerance}
        />
      </div>
      <p class="hint tune-hint">{hint}</p>
      {p.warning && <p class="meta">{p.warning}</p>}
      </div>
    </div>
  );
}
