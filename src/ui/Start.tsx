import { keyRange, type Instrument, type PianoSize } from '../analysis/stretch';
import { Row, Section } from './parts';

export function Start(props: { instrumentName: string; instrument: Instrument; pianoSize: PianoSize; a4: number; starting: boolean; error: string | null; onStart: () => void }) {
  const piano = props.instrument === 'piano';
  const range = keyRange(props.instrument);
  return (
    <main class="start">
      <div class="stack-28">
        <div class="meta mono muted">00.0 · Timbra · Rhodes Mark I · Rev. A</div>
        <div class="stack-8">
          <h1 class="name">Timbra</h1>
          <p class="comment">Pitch, voicing and noise. Key by key. The tines do the rest.</p>
        </div>
        <Section index="01" title="Instrument">
          <Row index="01.1" label="Name">{props.instrumentName}</Row>
          <Row index="01.2" label="Keys"><span class="mono">{range.count} · {range.label}</span></Row>
          <Row index="01.3" label="Reference"><span class="mono">A4 {props.a4} Hz{piano ? ` · stretch, ${props.pianoSize}` : ''}</span></Row>
        </Section>
      </div>
      <div class="stack-12">
        {props.error && <p class="error" role="alert">{props.error}</p>}
        <button type="button" class="btn primary big" onClick={props.onStart} disabled={props.starting}>
          {props.starting ? 'Starting…' : 'Start listening'}
        </button>
        <p class="meta muted">
          The browser asks for audio access after this tap. Voice processing is switched off so the readings stay honest.
        </p>
      </div>
    </main>
  );
}
