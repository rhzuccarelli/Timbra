import type { LevelEvent } from '../analysis/analyzer';
import type { EngineState } from '../audio/engine';
import { num } from '../format';

// Always-visible proof that the app is hearing something: a status mark, a
// short sentence and a live input meter with the noise floor on it.

const LOW_DB = -80;

export interface ListenBarProps {
  state: EngineState;
  level: LevelEvent | null;
  inputName: string | null;
  onRestart: () => void;
}

export function ListenBar(p: ListenBarProps) {
  const db = p.level?.db ?? -140;
  const floor = p.level?.floorDb ?? NaN;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - LOW_DB) / -LOW_DB) * 100));
  const hearing = p.state === 'running' && (p.level?.capturing || (Number.isFinite(floor) && db > floor + 10));

  let mark = 'idle';
  let text = 'Listening. Strike a key.';
  if (p.state === 'starting') text = 'Starting audio…';
  else if (p.state === 'suspended') {
    mark = 'paused';
    text = 'Audio paused by the system. Tap anywhere to resume.';
  } else if (p.state === 'silent') {
    mark = 'paused';
    text = `No audio arriving${p.inputName ? ` from ${p.inputName}` : ''}. Check the cable, or the input in Settings.`;
  } else if (p.state === 'ended') {
    mark = 'paused';
    text = 'Input disconnected.';
  } else if (p.level?.capturing) {
    mark = 'hearing';
    text = 'Hearing a note.';
  } else if (hearing) {
    mark = 'hearing';
    text = 'Hearing sound.';
  }

  return (
    <div class="listenbar" role="status" aria-live="polite">
      <span class={`listen-mark ${mark}`} aria-hidden="true" />
      <span class="listen-text">{text}</span>
      {p.state === 'ended' || p.state === 'silent' ? (
        <button type="button" class="btn quiet listen-restart" onClick={p.onRestart}>Restart</button>
      ) : (
        <span class="listen-meter" role="meter" aria-label="Input level" aria-valuemin={LOW_DB} aria-valuemax={0} aria-valuenow={Math.round(db)}>
          <span class="listen-fill" style={{ width: `${pct(db)}%` }} />
          {Number.isFinite(floor) && <span class="listen-floor" style={{ left: `${pct(floor)}%` }} />}
        </span>
      )}
      <span class="meta mono nowrap listen-db">{p.level && db > -139 ? `${num(db, 0)} dB` : '—'}</span>
    </div>
  );
}
