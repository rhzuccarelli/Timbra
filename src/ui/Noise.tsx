import type { LevelEvent, StrikeResult } from '../analysis/analyzer';
import { num } from '../format';
import { Row, Section } from './parts';

export function Noise(p: { level: LevelEvent | null; last: StrikeResult | null }) {
  const floor = p.level?.floorDb;
  const snr = p.last && Number.isFinite(p.last.noiseFloorDb) ? p.last.peakDb - p.last.noiseFloorDb : null;
  return (
    <div class="stack-16">
      <Section index="01" title="Level">
        <Row index="01.1" label="Noise floor"><span class="mono">{floor !== undefined ? `${num(floor, 0)} dBFS` : '—'}</span></Row>
        <Row index="01.2" label="Input now"><span class="mono">{p.level ? `${num(p.level.db, 0)} dBFS` : '—'}</span></Row>
        <Row index="01.3" label="Signal to noise"><span class="mono">{snr !== null ? `${num(snr, 0)} dB` : '—'}</span></Row>
      </Section>
      <p class="hint">
        The floor is measured between strikes. With the TP-7 or another interface, expect −80 dBFS or lower. <span class="comment">Phones are noisier.</span>
      </p>
      <Section index="02" title="Hum">
        <p class="muted">50/60 Hz hum detection and the noise spectrum arrive in milestone 4.</p>
      </Section>
    </div>
  );
}
