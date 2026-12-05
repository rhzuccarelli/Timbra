import type { LevelEvent, StrikeResult } from '../analysis/analyzer';
import { snrVerdict, type NoiseReport } from '../analysis/noise';
import { num } from '../format';
import { Row, Section, Tick } from './parts';

const W = 340;
const H = 150;
const L = 30;
const R = 6;
const T = 10;
const B = 22;
const F0 = 20;
const F1 = 20000;

const fx = (f: number) => L + (Math.log(Math.max(F0, Math.min(F1, f)) / F0) / Math.log(F1 / F0)) * (W - L - R);

function Spectrum({ report }: { report: NoiseReport }) {
  const max = Math.max(...report.bands.map((b) => b.db));
  const top = Math.ceil(max / 10) * 10 + 10;
  const bottom = top - 90;
  const y = (db: number) => T + ((top - Math.max(bottom, Math.min(top, db))) / (top - bottom)) * (H - T - B);
  const bands = report.bands.filter((b) => b.freq <= F1);
  const line = bands.map((b) => `${fx(b.freq).toFixed(1)},${y(b.db).toFixed(1)}`).join(' ');
  const area = `${fx(bands[0].freq).toFixed(1)},${H - B} ${line} ${fx(bands[bands.length - 1].freq).toFixed(1)},${H - B}`;
  const grid = [top - 10, top - 40, top - 70];
  return (
    <svg class="kb-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Spectrum of the noise between strikes">
      <defs>
        <pattern id="nz-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" />
        </pattern>
      </defs>
      {grid.map((db) => (
        <>
          <line x1={L} x2={W - R} y1={y(db)} y2={y(db)} class="dyn-grid" />
          <text x={L - 4} y={y(db) + 3} text-anchor="end" class="svg-meta">{num(db, 0)}</text>
        </>
      ))}
      <polygon points={area} fill="url(#nz-hatch)" />
      <polyline points={line} fill="none" stroke="currentColor" stroke-width="1.2" />
      {report.hum?.lines.map((l) => (
        <>
          <line x1={fx(l.freq)} x2={fx(l.freq)} y1={y(l.db) - 3} y2={H - B} stroke="currentColor" stroke-width="2" />
          {l.k <= 3 && <text x={fx(l.freq)} y={Math.max(T + 6, y(l.db) - 6)} text-anchor="middle" class="svg-meta">{l.k * report.hum!.mains}</text>}
        </>
      ))}
      {report.tones.map((t) => (
        <>
          <line x1={fx(t.freq)} x2={fx(t.freq)} y1={y(t.db) - 3} y2={H - B} stroke="currentColor" stroke-dasharray="2 2" />
          <text x={fx(t.freq)} y={Math.max(T + 6, y(t.db) - 6)} text-anchor="middle" class="svg-meta">{t.freq >= 1000 ? `${num(t.freq / 1000, 1)}k` : num(t.freq, 0)}</text>
        </>
      ))}
      {[50, 100, 1000, 10000].map((f) => (
        <text x={fx(f)} y={H - 6} text-anchor="middle" class="svg-meta">{f >= 1000 ? `${f / 1000}k` : f}</text>
      ))}
    </svg>
  );
}

export function Noise(p: { level: LevelEvent | null; last: StrikeResult | null; noise: NoiseReport | null }) {
  const floor = p.level?.floorDb;
  const snr = p.last && Number.isFinite(p.last.noiseFloorDb) ? p.last.peakDb - p.last.noiseFloorDb : null;
  const verdict = snr !== null ? snrVerdict(snr) : null;
  const clipping = p.last !== null && p.last.peakDb > -1;
  const hum = p.noise?.hum ?? null;

  let snrHint = 'Play a key at normal strength to measure signal to noise: the strike against the quiet between strikes.';
  if (clipping) snrHint = 'The last strike reached full scale and may have clipped. Turn the input gain down a little.';
  else if (verdict === 'good') snrHint = 'Good. Soft strikes and the end of the decay read cleanly.';
  else if (verdict === 'ok')
    snrHint = 'OK. Readings are fine, but the softest strikes and the tail of the decay pick up noise. Raise the input gain until normal strikes peak around −6 dBFS.';
  else if (verdict === 'noisy')
    snrHint = 'Too noisy for precise voicing. Raise the input gain, use the interface’s line input rather than a microphone, and check the cable and the Rhodes volume knob.';

  let humHint = 'Measured between strikes. Keep the keys still for a second.';
  if (p.noise && !hum) humHint = 'No mains hum found.';
  else if (hum) {
    const below = p.last ? p.last.peakDb - hum.totalDb : null;
    humHint = `${hum.mains} Hz hum${below !== null ? `, ${num(below, 0)} dB below your last strike` : ''}. `;
    humHint += hum.buzzy
      ? 'Mostly odd harmonics: buzz. Usual causes are light dimmers, a transformer or power brick close to the harp or cable, and fluorescent lights.'
      : 'Mostly the mains frequency and its double: ground hum. Try one power strip for everything, unplug a laptop charger, or move power bricks away from the harp. Rhodes pickups are passive coils and pick hum up easily.';
    if (below !== null && below > 60) humHint += ' At this level it does not affect the readings.';
  }

  return (
    <div class="noise stack-16">
      <div class="col col-side noise-side">
      <Section index="01" title="Level">
        <Row index="01.1" label="Noise floor"><span class="mono">{floor !== undefined && Number.isFinite(floor) ? `${num(floor, 0)} dBFS` : '—'}</span></Row>
        <Row index="01.2" label="Input now"><span class="mono">{p.level ? `${num(p.level.db, 0)} dBFS` : '—'}</span></Row>
        <Row index="01.3" label="Last strike, peak"><span class="mono">{p.last ? `${num(p.last.peakDb, 1)} dBFS` : '—'}</span></Row>
        <Row index="01.4" label="Signal to noise">
          <span class="mono">{snr !== null ? `${num(snr, 0)} dB · ${verdict}` : '—'}</span>
          {verdict === 'good' && !clipping && <Tick label="Good" />}
        </Row>
      </Section>
      <p class="hint">
        {snrHint} {verdict === 'good' && !clipping && <span class="comment">Nothing to fix.</span>}
      </p>

      <Section index="02" title="Hum" aside={<span class="muted">{hum ? `${hum.mains} Hz` : p.noise ? 'none' : 'measuring'}</span>}>
        {hum ? (
          hum.lines.map((l) => (
            <Row index={`02.${l.k}`} label={`${l.k * hum.mains} Hz${l.k > 1 ? ` · ${l.k}×` : ''}`}>
              <span class="mono">{num(l.db, 0)} dB</span>
            </Row>
          ))
        ) : null}
        <p class="hint">{humHint}</p>
      </Section>

      </div>

      <div class="col col-main noise-main">
      <Section index="03" title="Noise spectrum" aside={<span class="muted">between strikes, Hz</span>}>
        {p.noise ? <Spectrum report={p.noise} /> : <p class="muted">Measuring. Keep the keys still for about a second.</p>}
        {p.noise && (
          <>
            <Row index="03.1" label="Broadband">
              <span class="mono">{num(p.noise.totalDb, 0)} dB</span>
            </Row>
            <Row index="03.2" label="Other tones">
              <span class="mono">{p.noise.tones.length ? p.noise.tones.map((t) => `${t.freq >= 1000 ? `${num(t.freq / 1000, 2)} kHz` : `${num(t.freq, 0)} Hz`}`).join(' · ') : 'none'}</span>
            </Row>
            {p.noise.tones.length > 0 && (
              <p class="meta muted">Steady tones that are not mains hum: often a screen, a phone charger, Wi-Fi gear or a USB hub. Move or unplug them one at a time and watch the line.</p>
            )}
          </>
        )}
      </Section>
      </div>
    </div>
  );
}
