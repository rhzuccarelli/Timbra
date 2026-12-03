import type { AnalyzerOptions, LevelEvent, LiveReading, StrikeResult } from '../analysis/analyzer';
import type { NoiseReport } from '../analysis/noise';
import type { ToWorker } from '../analysis/worker';

export type InputChannel = 'mix' | 0 | 1;

/**
 * running: audio is arriving. suspended: the browser paused audio (iOS does this
 * after a call, Siri, another app, or the screen locking); a tap resumes it.
 * silent: running but no audio blocks are arriving. ended: the input went away.
 */
export type EngineState = 'starting' | 'running' | 'suspended' | 'silent' | 'ended';

export interface EngineCallbacks {
  onLevel(level: LevelEvent): void;
  onStrike(result: StrikeResult): void;
  onLive?(reading: LiveReading): void;
  onNoise?(report: NoiseReport): void;
  onState?(state: EngineState): void;
}

export interface InputInfo {
  label: string;
  sampleRate: number;
  channels: number;
  /** Browser voice processing that could not be switched off. Empty when all is off. */
  processingOn: string[];
}

/**
 * Microphone / audio interface input. Must be started from a tap (iOS rule).
 * Audio flows: input → AudioWorklet (blocks) → Web Worker (analysis) → callbacks.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private worker: Worker | null = null;
  private lastBlockAt = 0;
  private watchdog: number | undefined;
  private state: EngineState = 'starting';
  private trackEnded = false;

  private onVisible = () => {
    if (document.visibilityState === 'visible') this.resume();
  };
  /** iOS only resumes audio from a user gesture, so any tap tries again. */
  private onGesture = () => this.resume();

  /** Try to restart audio the browser paused. Safe to call any time. */
  resume(): void {
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
  }

  private setState(next: EngineState): void {
    if (next === this.state) return;
    this.state = next;
    this.callbacks.onState?.(next);
  }

  private check = () => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.trackEnded) this.setState('ended');
    else if (ctx.state !== 'running') this.setState('suspended');
    else if (performance.now() - this.lastBlockAt > 600) this.setState('silent');
    else this.setState('running');
  };

  constructor(private callbacks: EngineCallbacks) {}

  get running(): boolean {
    return this.ctx !== null;
  }

  async start(deviceId: string | null, channel: InputChannel, options: AnalyzerOptions): Promise<InputInfo> {
    if (!window.isSecureContext) throw new Error('Timbra needs a secure (https) page to use audio input.');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not offer audio input.');
    this.stop();

    // Create the context inside the tap so iOS lets it run.
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const resumed = ctx.resume();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
    });
    this.stream = stream;
    await resumed;

    await ctx.audioWorklet.addModule(new URL('capture-worklet.js', document.baseURI).href);
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'timbra-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCountMode: 'max' });
    this.node = node;
    node.port.postMessage({ channel });

    const worker = new Worker(new URL('../analysis/worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    worker.onmessage = (e: MessageEvent) => {
      if (e.data.type === 'level') this.callbacks.onLevel(e.data.level);
      else if (e.data.type === 'live') this.callbacks.onLive?.(e.data.reading);
      else if (e.data.type === 'noise') this.callbacks.onNoise?.(e.data.report);
      else if (e.data.type === 'strike') this.callbacks.onStrike(e.data.result);
    };
    this.post({ type: 'init', sampleRate: ctx.sampleRate, options });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      this.lastBlockAt = performance.now();
      if (this.state !== 'running') this.check();
      this.post({ type: 'samples', data: e.data }, [e.data.buffer]);
    };

    // Safari only runs a worklet that is connected to the output. Keep it silent.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(ctx.destination);

    document.addEventListener('visibilitychange', this.onVisible);
    document.addEventListener('pointerdown', this.onGesture, true);
    ctx.onstatechange = () => {
      if (ctx.state !== 'running') this.resume();
      this.check();
    };

    const track = stream.getAudioTracks()[0];
    this.trackEnded = false;
    track.onended = () => {
      this.trackEnded = true;
      this.check();
    };
    this.lastBlockAt = performance.now();
    this.watchdog = window.setInterval(this.check, 250);
    const s = (track.getSettings?.() ?? {}) as MediaTrackSettings;
    const processingOn = [
      s.echoCancellation ? 'echo cancellation' : '',
      s.noiseSuppression ? 'noise suppression' : '',
      s.autoGainControl ? 'automatic gain' : '',
    ].filter(Boolean);
    return { label: track.label || 'Audio input', sampleRate: ctx.sampleRate, channels: s.channelCount ?? 1, processingOn };
  }

  setOptions(options: Partial<AnalyzerOptions>): void {
    this.post({ type: 'options', options });
  }

  setChannel(channel: InputChannel): void {
    this.node?.port.postMessage({ channel });
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.onVisible);
    document.removeEventListener('pointerdown', this.onGesture, true);
    window.clearInterval(this.watchdog);
    this.state = 'starting';
    this.stream?.getTracks().forEach((t) => t.stop());
    this.worker?.terminate();
    void this.ctx?.close();
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.worker = null;
  }

  private post(msg: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(msg, transfer);
  }
}

/** Audio inputs. Labels only appear after access has been granted once. */
export async function listInputs(): Promise<{ id: string; label: string }[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
}

/** Keeps the screen on while tuning, where the browser allows it. */
export class ScreenAwake {
  private lock: { release(): Promise<void> } | null = null;

  async set(on: boolean): Promise<void> {
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
    if (on && !this.lock && nav.wakeLock) {
      try {
        this.lock = await nav.wakeLock.request('screen');
      } catch {
        this.lock = null;
      }
    } else if (!on && this.lock) {
      await this.lock.release().catch(() => undefined);
      this.lock = null;
    }
  }
}
