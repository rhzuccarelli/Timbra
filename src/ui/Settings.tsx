import type { InputChannel } from '../audio/engine';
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
  return (
    <div class="settings stack-16">
      <div class="col col-main">
      <Section index="01" title="Instrument">
        <Row index="01.1" label="Name">
          <input class="field" value={s.instrumentName} aria-label="Instrument name" onInput={(e) => p.onChange({ instrumentName: (e.target as HTMLInputElement).value })} />
        </Row>
        <Row index="01.2" label="Model"><span>Rhodes Mark I, 73 keys</span></Row>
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
        <Row index="03.2" label="Scale"><span>Equal temperament. No stretch.</span></Row>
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
