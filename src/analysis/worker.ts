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
    for (const s of events.strikes) scope.postMessage({ type: 'strike', result: s });
    // About 20 level updates per second is plenty for a meter.
    const last = events.levels[events.levels.length - 1];
    if (last && levelCounter++ % 2 === 0) scope.postMessage({ type: 'level', level: last });
  }
};
