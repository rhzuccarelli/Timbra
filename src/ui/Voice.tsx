import type { StrikeResult } from '../analysis/analyzer';
import { midiName } from '../analysis/notes';
import { num, signed } from '../format';
import { Needle, Row, Section, Tick } from './parts';

export interface VoiceProps {
  last: StrikeResult | null;
  reference: { midi: number; h2: number } | null;
  onCapture: () => void;
  onClearReference: () => void;
}

const MATCH_DB = 1;

export function Voice(p: VoiceProps) {
  const h = p.last?.harmonicsDb ?? [];
  const h2 = p.last ? h[1] : NaN;
  const hasH2 = Number.isFinite(h2);
  const ref = p.reference;
  const ok = ref !== null && hasH2 && Math.abs(h2 - ref.h2) <= MATCH_DB;

  let hint = 'Strike a key you like and capture it as the reference. Then match the others to it by moving each tine sideways at the pickup.';
  if (ref && hasH2) {
    if (ok) hint = 'Matches the reference. Next key.';
    else if (h2 > ref.h2) hint = 'Too hollow. Move the tine tip further off the pickup centre, then strike again.';
    else hint = 'Too round. Move the tine tip toward the pickup centre, then strike again.';
  }

  return (
    <div class="stack-16">
      <div class="split end">
        <span class="name">{p.last ? p.last.name : '—'}</span>
        <span class="meta mono muted">{ref ? `Ref. ${midiName(ref.midi)} · ${signed(ref.h2, 1)} dB` : 'Ref. [none yet]'}</span>
      </div>

      <Section index="01" title="Harmonics" aside={<span class="muted">dB vs fundamental</span>}>
        <div class="bars" role="img" aria-label="Harmonic levels of the last strike">
          {Array.from({ length: 8 }, (_, k) => {
            const db = h[k];
            const ok = Number.isFinite(db);
            const height = ok ? Math.round(Math.max(0.04, Math.min(1, (db + 45) / 45)) * 108) : 0;
            return (
              <div class="bar-col">
                <span class="meta mono">{ok ? (k === 0 ? '0' : signed(db, 0)) : ''}</span>
                <div class={`bar ${k === 0 ? 'solid' : k === 1 ? 'hatch' : ''}`} style={{ height: `${height}px` }} />
              </div>
            );
          })}
        </div>
        <div class="bar-labels">
          {Array.from({ length: 8 }, (_, k) => (
            <span class="meta mono muted">H{k + 1}</span>
          ))}
        </div>
      </Section>

      <Section index="02" title="Voicing, H2 − H1" aside={<>
        <span class="mono">{hasH2 ? `${signed(h2, 1)} dB` : '—'}</span>
        {ok && <Tick label="Matches the reference" />}
      </>}>
        <Needle
          value={hasH2 ? Math.max(-20, Math.min(4, h2)) + 8 : null}
          range={12}
          zoneCenter={ref ? ref.h2 + 8 : undefined}
          zoneHalf={ref ? MATCH_DB : undefined}
          labels={['−20 dB · round', '+4 dB · hollow']}
        />
      </Section>

      <Section index="03" title="Strike">
        <Row index="03.1" label="Level, peak">
          <span class="mono">{p.last ? `${num(p.last.peakDb, 1)} dBFS` : '—'}</span>
        </Row>
      </Section>

      <div class="pair">
        <button type="button" class="btn primary" disabled={!hasH2} onClick={p.onCapture}>Capture as reference</button>
        <button type="button" class="btn" disabled={!ref} onClick={p.onClearReference}>Clear reference</button>
      </div>
      <p class="hint">{hint}</p>
      <p class="meta muted">Decay time and the bell and bark measures arrive in the next milestone.</p>
    </div>
  );
}
