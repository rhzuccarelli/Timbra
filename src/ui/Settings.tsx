import type { InputChannel } from '../audio/engine';
import { stretchCents, stretchOf, type Instrument, type PianoSize } from '../analysis/stretch';
import { signed } from '../format';
import type { Settings as S } from '../store';
import { Row, Section, Segmented, Toggle } from './parts';

export interface SettingsProps {
  settings: S;
  inputs: { id: string; label: string }[];
  inputLabel: string | null;
  onChange: (patch: Partial<S>) => void;
  onClearReadings: () => void;
}

export function Settings(p: SettingsProps) {
  const s = p.settings;
  const piano = s.instrument === 'piano';
  const stretch = stretchOf(s.instrument, s.pianoSize);
  return (
    <div class="settings stack-16">
      <div class="col col-main">
      <Section index="01" title="Instrument">
        <Row index="01.1" label="Name">
          <input class="field" value={s.instrumentName} aria-label="Instrument name" onInput={(e) => p.onChange({ instrumentName: (e.target as HTMLInputElement).value })} />
        </Row>
        <Row index="01.2" label="Model">
          <Segmented<Instrument>
            label="Instrument model"
            value={s.instrument}
            options={[{ value: 'rhodes', label: 'Rhodes' }, { value: 'piano', label: 'Piano' }]}
            onChange={(instrument) => p.onChange({ instrument })}
          />
        </Row>
        {piano && (
          <Row index="01.3" label="Piano">
            <Segmented<PianoSize>
              label="Piano type"
              value={s.pianoSize}
              options={[{ value: 'upright', label: 'Upright' }, { value: 'grand', label: 'Grand' }]}
              onChange={(pianoSize) => p.onChange({ pianoSize })}
            />
          </Row>
        )}
        <p class="meta muted">
          {piano
            ? 'Acoustic piano, 88 keys, A0 to C8. Readings are kept apart from the Rhodes.'
            : 'Rhodes Mark I, 73 keys, E1 to E7.'}
        </p>
      </Section>

      <Section index="02" title="Input">
        <Row index="02.1" label="Device">
          <select class="field" aria-label="Input device" value={s.deviceId ?? ''} onChange={(e) => p.onChange({ deviceId: (e.target as HTMLSelectElement).value || null })}>
            <option value="">System default</option>
            {p.inputs.map((i) => (
              <option value={i.id}>{i.label}</option>
            ))}
          </select>
        </Row>
        <Row index="02.2" label="Channel">
          <Segmented<InputChannel>
            label="Input channel"
            value={s.channel}
            options={[{ value: 'mix', label: 'Mix' }, { value: 0, label: 'Left' }, { value: 1, label: 'Right' }]}
            onChange={(channel) => p.onChange({ channel })}
          />
        </Row>
        <Row index="02.3" label="In use"><span>{p.inputLabel ?? '—'}</span></Row>
      </Section>

      </div>

      <div class="col col-side">
      <Section index="03" title="Tuning">
        <Row index="03.1" label="A4">
          <div class="stepper">
            <button type="button" class="btn square" aria-label="Lower A4" onClick={() => p.onChange({ a4: Math.max(430, s.a4 - 1) })}>−</button>
            <span class="mono stepper-value">{s.a4} Hz</span>
            <button type="button" class="btn square" aria-label="Raise A4" onClick={() => p.onChange({ a4: Math.min(450, s.a4 + 1) })}>+</button>
          </div>
        </Row>
        <Row index="03.2" label="Scale">
          <span>{piano ? `Equal temperament, stretched for ${s.pianoSize === 'grand' ? 'a grand' : 'an upright'}.` : 'Equal temperament. No stretch.'}</span>
        </Row>
        {piano && (
          <p class="meta muted">
            Piano strings are stiff, so their overtones run sharp and octaves only sound clean when they are a little wide. Timbra aims each key off
            equal temperament along an average stretch curve: <span class="mono">A0 {signed(stretchCents(21, stretch), 0)}</span>,{' '}
            <span class="mono">A2 {signed(stretchCents(45, stretch), 0)}</span>, <span class="mono">A4 0</span>,{' '}
            <span class="mono">C6 {signed(stretchCents(84, stretch), 0)}</span>, <span class="mono">C8 {signed(stretchCents(108, stretch), 0)}</span> cents.
            An upright gets more than a grand. <span class="comment">Check the octaves by ear anyway.</span>
          </p>
        )}
      </Section>

      <Section index="04" title="Screen" aside={<Toggle on={s.keepAwake} onClick={() => p.onChange({ keepAwake: !s.keepAwake })} class="mono">{s.keepAwake ? 'On' : 'Off'}</Toggle>}>
        <p class="meta muted">Keeps the screen awake while Timbra is listening. Turn the phone sideways for large type.</p>
      </Section>

      <Section index="05" title="Data">
        <button type="button" class="btn" onClick={() => { if (confirm('Clear all readings and the voicing reference?')) p.onClearReadings(); }}>Clear readings</button>
        <p class="meta muted">Stored on this device only. <span class="comment">Phones forget.</span> Export arrives in milestone 5.</p>
      </Section>

      <p class="meta mono muted">Timbra {__APP_VERSION__}</p>
      </div>
    </div>
  );
}
