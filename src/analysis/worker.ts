// Runs the analysis off the main thread so the screen stays smooth.
import { Analyzer, type AnalyzerOptions } from './analyzer';

export type ToWorker =
  | { type: 'init'; sampleRate: number; options: AnalyzerOptions }
  | { type: 'options'; options: Partial<AnalyzerOptions> }
  | { type: 'samples'; data: Float32Array };

let analyzer: Analyzer | null = null;
let levelCounter = 0;

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: unknown): void;
};

scope.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'init') {
    analyzer = new Analyzer(msg.sampleRate, msg.options);
  } else if (msg.type === 'options') {
    analyzer?.setOptions(msg.options);
  } else if (msg.type === 'samples' && analyzer) {
    const events = analyzer.push(msg.data);
    const live = events.live[events.live.length - 1];
    if (live) scope.postMessage({ type: 'live', reading: live });
    for (const n of events.noise) scope.postMessage({ type: 'noise', report: n });
    for (const s of events.strikes) scope.postMessage({ type: 'strike', result: s });
    // About 23 level updates per second (blocks of 1024 at 48 kHz, every other one).
    // Report the loudest hop so short peaks still show on the meter.
    const levels = events.levels;
    if (levels.length && levelCounter++ % 2 === 0) {
      const loud = levels.reduce((a, b) => (b.db > a.db ? b : a));
      scope.postMessage({ type: 'level', level: { ...levels[levels.length - 1], db: loud.db } });
    }
  }
};
