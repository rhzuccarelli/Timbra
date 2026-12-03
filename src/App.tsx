import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LevelEvent, LiveReading, StrikeResult } from './analysis/analyzer';
import type { NoiseReport } from './analysis/noise';
import { midiName } from './analysis/notes';
import { AudioEngine, listInputs, ScreenAwake, type EngineState } from './audio/engine';
import { num } from './format';
import { KEY_RANGE, PICKUP_STRIKES, pickupStats, loadReadings, loadSettings, saveReadings, saveSettings, type Readings, type Settings as SettingsT } from './store';
import { ListenBar } from './ui/ListenBar';
import { zoneById, zoneCentre, type Dynamic } from './analysis/zones';
import { dynamicEdges, dynamicOfLevel } from './analysis/levels';
import { measuredSwing, nextDynamic } from './analysis/dynamics';
import { Dynamics } from './ui/Dynamics';
import { KeyMap, type MapMeasure } from './ui/KeyMap';
import { Noise } from './ui/Noise';
import { Settings } from './ui/Settings';
import { Start } from './ui/Start';
import { Tune } from './ui/Tune';
import { Voice } from './ui/Voice';

type Screen = 'tune' | 'voice' | 'map' | 'noise' | 'settings';

const TABS: { id: Screen; index: string; label: string }[] = [
  { id: 'tune', index: '01', label: 'Tune' },
  { id: 'voice', index: '02', label: 'Voice' },
  { id: 'map', index: '03', label: 'Map' },
  { id: 'noise', index: '04', label: 'Noise' },
];
const TITLES: Record<Screen, [string, string]> = {
  tune: ['01', 'Tune'],
  voice: ['02', 'Voice'],
  map: ['03', 'Map'],
  noise: ['04', 'Noise'],
  settings: ['05', 'Settings'],
};

export function App() {
  const [settings, setSettings] = useState<SettingsT>(loadSettings);
  const [readings, setReadings] = useState<Readings>(loadReadings);
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>('tune');
  const [level, setLevel] = useState<LevelEvent | null>(null);
  const [last, setLast] = useState<StrikeResult | null>(null);
  const [liveReading, setLive] = useState<LiveReading | null>(null);
  const [noise, setNoise] = useState<NoiseReport | null>(null);
  const [dynLast, setDynLast] = useState<{ midi: number; got: Dynamic; wanted: Dynamic | null; peakDb: number } | null>(null);
  /** Dynamics calibration in progress: waiting for the p strike, then the ff strike. */
  const [calStep, setCalStep] = useState<null | { step: 'p' } | { step: 'ff'; p: number } | { step: 'error'; message: string }>(null);
  const calRef = useRef(calStep);
  calRef.current = calStep;
  const readingsRef = useRef(readings);
  readingsRef.current = readings;
  const [engineState, setEngineState] = useState<EngineState>('starting');
  const [currentMidi, setCurrentMidi] = useState(57); // A3
  const [lock, setLock] = useState(false);
  const [inputs, setInputs] = useState<{ id: string; label: string }[]>([]);
  const [inputLabel, setInputLabel] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [measure, setMeasure] = useState<MapMeasure>('pitch');
  const [selected, setSelected] = useState<number | null>(null);

  // The strike handler needs the latest values without re-creating the engine.
  const live = useRef({ settings, lock, currentMidi });
  live.current = { settings, lock, currentMidi };

  const awake = useMemo(() => new ScreenAwake(), []);
  const engine = useMemo(
    () =>
      new AudioEngine({
        onLevel: (l) => {
          setLevel(l);
          if (!l.capturing) setLive(null);
        },
        onLive: setLive,
        onNoise: setNoise,
        onState: setEngineState,
        onStrike: (r) => {
          setLive(null);
          const { settings: s, lock: locked, currentMidi: cur } = live.current;
          setLast(r);
          // Dynamics calibration: these strikes set the player's p and ff, nothing else.
          const cal = calRef.current;
          if (cal?.step === 'p') {
            setCalStep({ step: 'ff', p: r.peakDb });
            return;
          }
          if (cal?.step === 'ff') {
            if (r.peakDb < cal.p + 6) setCalStep({ step: 'error', message: `That ff (${r.peakDb.toFixed(0)} dBFS) was barely louder than the p (${cal.p.toFixed(0)} dBFS). Try again, with a softer p and a harder ff.` });
            else {
              const dynamicCal = { p: cal.p, ff: r.peakDb };
              setSettings((prev) => {
                const next = { ...prev, dynamicCal };
                saveSettings(next);
                return next;
              });
              setCalStep(null);
            }
            return;
          }
          const edges = dynamicEdges(s.dynamicCal, readingsRef.current.recentPeaks ?? []);
          const dyn = dynamicOfLevel(r.peakDb, edges);
          setDynLast({ midi: r.midi, got: dyn, wanted: nextDynamic(readingsRef.current.dynamics?.[r.midi]), peakDb: r.peakDb });
          setReadings((prev) => {
            const next: Readings = { ...prev, cents: { ...prev.cents, [r.midi]: r.cents }, recentPeaks: [...(prev.recentPeaks ?? []), r.peakDb].slice(-60) };
            const h2 = r.harmonicsDb[1];
            if (Number.isFinite(h2)) {
              next.voicing = { ...prev.voicing, [r.midi]: h2 };
              next.strength = { ...prev.strength, [r.midi]: dyn };
              // Every strike is filed under its dynamic. The swing (for the chart) only when the pickup fit is good.
              const fit = r.pickup?.confident ? r.pickup : null;
              const reading = {
                h2,
                h3: r.harmonicsDb[2],
                peakDb: r.peakDb,
                ...(fit ? { swing: fit.swing, at: measuredSwing(fit.swing, fit.tau, r.durationS) } : {}),
              };
              next.dynamics = { ...prev.dynamics, [r.midi]: { ...prev.dynamics?.[r.midi], [dyn]: reading } };
            }
            if (r.pickup?.confident) {
              const list = [...(prev.pickup?.[r.midi] ?? []), r.pickup.offset].slice(-PICKUP_STRIKES);
              next.pickup = { ...prev.pickup, [r.midi]: list };
            }
            saveReadings(next);
            return next;
          });
          if (s.walk && !locked) {
            if (r.midi === cur && Math.abs(r.cents) <= s.tolerance) setCurrentMidi(Math.min(KEY_RANGE.highest, cur + 1));
          } else if (!locked) {
            setCurrentMidi(r.midi);
          }
        },
      }),
    [],
  );

  const lockMidi = settings.walk || lock ? currentMidi : null;
  useEffect(() => {
    engine.setOptions({ a4: settings.a4, lockMidi });
  }, [engine, settings.a4, lockMidi]);

  useEffect(() => {
    void awake.set(listening && settings.keepAwake);
  }, [awake, listening, settings.keepAwake]);

  useEffect(() => () => engine.stop(), [engine]);

  const update = (patch: Partial<SettingsT>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
    if ('channel' in patch && patch.channel !== undefined) engine.setChannel(patch.channel);
    if ('deviceId' in patch && listening) void start(patch.deviceId ?? null);
  };

  async function start(deviceId = settings.deviceId) {
    setStarting(true);
    setError(null);
    try {
      let info;
      try {
        info = await engine.start(deviceId, settings.channel, { a4: settings.a4, lockMidi });
      } catch (e) {
        // A saved device may be unplugged: fall back to the default input.
        if (deviceId && e instanceof DOMException && e.name === 'OverconstrainedError') info = await engine.start(null, settings.channel, { a4: settings.a4, lockMidi });
        else throw e;
      }
      setListening(true);
      setInputLabel(`${info.label} · ${num(info.sampleRate / 1000, 1)} kHz · ${info.channels} ch`);
      setWarning(info.processingOn.length ? `This browser kept ${info.processingOn.join(', ')} on. Readings may be less accurate.` : null);
      setInputs(await listInputs());
    } catch (e) {
      engine.stop();
      setListening(false);
      const name = e instanceof DOMException ? e.name : '';
      setError(
        name === 'NotAllowedError'
          ? 'Audio access was refused. Allow the microphone for this site in the browser settings, then try again.'
          : name === 'NotFoundError'
            ? 'No audio input found. Plug in the interface and try again.'
            : `Could not start audio: ${(e as Error).message}`,
      );
    } finally {
      setStarting(false);
    }
  }

  if (!listening) {
    return <Start instrumentName={settings.instrumentName} a4={settings.a4} starting={starting} error={error} onStart={() => void start()} />;
  }

  const [code, title] = TITLES[screen];
  return (
    <div class="app">
      <header class="topbar">
        <div class="stack-0">
          <span class="meta mono muted">
            {code}.0 · {settings.instrumentName}
          </span>
          <span class="strong">{title}</span>
        </div>
        <div class="pair-tight center">
          <span class="meta mono nowrap muted">A4 {settings.a4}</span>
          <button type="button" class={`btn ${screen === 'settings' ? 'outlined' : 'quiet'}`} onClick={() => setScreen('settings')}>
            Settings
          </button>
        </div>
      </header>

      <ListenBar state={engineState} level={level} inputName={inputLabel?.split(' · ')[0] ?? null} onRestart={() => void start()} />

      <main class="content">
        {screen === 'tune' && (
          <Tune
            last={last}
            live={liveReading}
            currentMidi={currentMidi}
            walk={settings.walk}
            lock={lock}
            tolerance={settings.tolerance}
            a4={settings.a4}
            warning={warning}
            onWalk={() => update({ walk: !settings.walk })}
            onLock={() => setLock(!lock)}
            onKey={(m) => {
              setCurrentMidi(m);
              setLast(null);
            }}
            onTolerance={(tolerance) => update({ tolerance })}
          />
        )}
        {screen === 'voice' && (
          <Voice
            last={last}
            lastDynamic={last ? dynamicOfLevel(last.peakDb, dynamicEdges(settings.dynamicCal, readings.recentPeaks ?? [])) : null}
            reference={readings.reference}
            pickupHistory={last ? readings.pickup[last.midi] : undefined}
            target={settings.voicingTarget}
            onTarget={(voicingTarget) => update({ voicingTarget })}
            onCapture={() => {
              if (!last || !Number.isFinite(last.harmonicsDb[1])) return;
              const offset = pickupStats(readings.pickup[last.midi])?.mean;
              const strength = dynamicOfLevel(last.peakDb, dynamicEdges(settings.dynamicCal, readings.recentPeaks ?? []));
              const next = { ...readings, reference: { midi: last.midi, h2: last.harmonicsDb[1], offset, strength } };
              setReadings(next);
              saveReadings(next);
            }}
            onClearReference={() => {
              const next = { ...readings, reference: null };
              setReadings(next);
              saveReadings(next);
            }}
          >
            {(() => {
              const midi = last?.midi ?? currentMidi;
              const zone = settings.voicingTarget === 'reference' ? undefined : zoneById(settings.voicingTarget);
              const targetOffset = zone ? zoneCentre(zone) : readings.reference?.offset ?? null;
              const targetName = zone ? `the ${zone.name} zone` : readings.reference ? `the reference (${midiName(readings.reference.midi)})` : 'the target';
              const fromLast = dynLast && dynLast.midi === midi ? dynLast : null;
              return (
                <Dynamics
                  keyName={midiName(midi)}
                  dynamics={readings.dynamics?.[midi]}
                  lastDynamic={fromLast?.got ?? null}
                  wanted={fromLast?.wanted ?? null}
                  offset={pickupStats(readings.pickup[midi])?.mean ?? last?.pickup?.offset ?? null}
                  targetOffset={targetOffset}
                  targetName={targetName}
                  edges={dynamicEdges(settings.dynamicCal, readings.recentPeaks ?? [])}
                  recentPeaks={readings.recentPeaks ?? []}
                  lastPeak={fromLast?.peakDb ?? null}
                  calStep={calStep}
                  onCalibrate={() => setCalStep({ step: 'p' })}
                  onCancelCalibration={() => setCalStep(null)}
                  onResetCalibration={() => update({ dynamicCal: null })}
                  onClear={() => {
                    const { [midi]: _gone, ...rest } = readings.dynamics ?? {};
                    const next = { ...readings, dynamics: rest };
                    setReadings(next);
                    saveReadings(next);
                    setDynLast(null);
                  }}
                />
              );
            })()}
          </Voice>
        )}
        {screen === 'map' && (
          <KeyMap
            readings={readings}
            target={settings.voicingTarget}
            tolerance={settings.tolerance}
            measure={measure}
            selected={selected}
            onMeasure={setMeasure}
            onSelect={setSelected}
            onTune={(m) => {
              setCurrentMidi(m);
              setLock(true);
              setLast(null);
              setScreen('tune');
            }}
            onWalkFrom={(m) => {
              setCurrentMidi(m);
              setLock(false);
              update({ walk: true });
              setLast(null);
              setScreen('tune');
            }}
          />
        )}
        {screen === 'noise' && <Noise level={level} last={last} noise={noise} />}
        {screen === 'settings' && (
          <Settings
            settings={settings}
            inputs={inputs}
            inputLabel={inputLabel}
            onChange={update}
            onClearReadings={() => {
              const next: Readings = { cents: {}, voicing: {}, strength: {}, dynamics: {}, recentPeaks: [], pickup: {}, reference: null };
              setReadings(next);
              saveReadings(next);
            }}
          />
        )}
      </main>

      <nav class="tabs" aria-label="Screens">
        {TABS.map((t) => (
          <button type="button" class={`tab ${screen === t.id ? 'on' : ''}`} aria-current={screen === t.id ? 'page' : undefined} onClick={() => setScreen(t.id)}>
            <span class="meta mono">{t.index}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <span class="sr-only" aria-live="polite">
        {last ? `${midiName(last.midi)} ${last.cents.toFixed(1)} cents` : ''}
      </span>
    </div>
  );
}
