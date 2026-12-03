import { midiName } from '../analysis/notes';
import { signed, statusOf, type Status } from '../format';
import { KEY_RANGE, pickupStats, type Readings } from '../store';
import { distanceToZone, DYNAMICS, zoneById, type ZoneId } from '../analysis/zones';
import { growthVsNeighbours } from '../analysis/dynamics';
import { KeyboardDynamics } from './KeyboardDynamics';
import { Segmented } from './parts';

export type MapMeasure = 'pitch' | 'voicing' | 'pickup' | 'dynamics';

export interface KeyMapProps {
  readings: Readings;
  target: 'reference' | ZoneId;
  tolerance: number;
  measure: MapMeasure;
  selected: number | null;
  onMeasure: (m: MapMeasure) => void;
  onSelect: (midi: number) => void;
  onTune: (midi: number) => void;
  onWalkFrom: (midi: number) => void;
}

function deviation(r: Readings, measure: MapMeasure, midi: number, target: 'reference' | ZoneId = 'reference'): number | undefined {
  if (measure === 'pitch') return r.cents[midi];
  if (measure === 'dynamics') return growthVsNeighbours(r.dynamics ?? {}, midi);
  if (measure === 'pickup') {
    const st = pickupStats(r.pickup?.[midi]);
    const zone = target === 'reference' ? undefined : zoneById(target);
    if (zone) return st === null ? undefined : distanceToZone(st.mean, zone);
    const ref = r.reference?.offset;
    return st === null || ref === undefined ? undefined : st.mean - ref;
  }
  const v = r.voicing[midi];
  return v === undefined || !r.reference ? undefined : v - r.reference.h2;
}

export function KeyMap(p: KeyMapProps) {
  const limits: [number, number] = p.measure === 'pitch' ? [p.tolerance, 3] : p.measure === 'pickup' ? (p.target === 'reference' ? [0.1, 0.25] : [0.001, 0.15]) : p.measure === 'dynamics' ? [2, 4] : [1, 3];
  const counts: Record<Status, number> = { good: 0, close: 0, out: 0, none: 0 };
  const rows: { label: string; keys: { midi: number; status: Status }[] }[] = [];
  for (let start = KEY_RANGE.lowest; start <= KEY_RANGE.highest; start += 12) {
    const keys = [];
    for (let m = start; m < start + 12 && m <= KEY_RANGE.highest; m++) {
      const status = statusOf(deviation(p.readings, p.measure, m, p.target), limits[0], limits[1]);
      counts[status]++;
      keys.push({ midi: m, status });
    }
    rows.push({ label: midiName(start), keys });
  }
  const sel = p.selected;
  const selDev = sel === null ? undefined : deviation(p.readings, p.measure, sel, p.target);
  const unit = p.measure === 'pitch' ? 'cents' : p.measure === 'dynamics' ? 'dB p→ff growth vs neighbours' : p.measure === 'pickup' ? (p.target === 'reference' ? 'w vs reference' : `w from the ${zoneById(p.target)?.name} zone`) : 'dB vs reference';

  return (
    <div class="stack-16">
      <Segmented
        label="Measure"
        value={p.measure}
        options={[{ value: 'pitch', label: 'Pitch' }, { value: 'voicing', label: 'Voicing' }, { value: 'pickup', label: 'Pickup' }, { value: 'dynamics', label: 'p·f·ff' }]}
        onChange={p.onMeasure}
      />
      <div class="meta mono">
        {counts.good} in tolerance · {counts.close} close · {counts.out} need work · {counts.none} not measured
      </div>
      {p.measure === 'voicing' && !p.readings.reference && <p class="meta muted">Capture a reference on the Voice screen first.</p>}
      {p.measure === 'dynamics' && (
        <>
          <KeyboardDynamics dynamics={p.readings.dynamics ?? {}} selected={p.selected} />
          <p class="meta muted">Each key is compared with its neighbours: how much brighter it gets from p to ff. A key that turns bright much faster (tine too close to centre) or stays dull (too far) stands out. Needs p and ff on the key and on at least two neighbours.</p>
        </>
      )}
      {p.measure === 'pickup' && p.target !== 'reference' && (
        <p class="meta muted">Target: {zoneById(p.target)?.name} zone. Change it on the Voice screen.</p>
      )}
      {p.measure === 'voicing' && p.readings.reference?.strength && (() => {
        const n = Object.entries(p.readings.strength ?? {}).filter(([, st]) => st !== p.readings.reference!.strength).length;
        return n > 0 ? <p class="meta muted">{n} keys were played at a different dynamic than the reference ({p.readings.reference!.strength}). Their voicing is not like for like.</p> : null;
      })()}
      {p.measure === 'pickup' && p.target === 'reference' && p.readings.reference?.offset === undefined && (
        <p class="meta muted">Strike the reference key a few times on the Voice screen, then capture it, so it carries a pickup estimate.</p>
      )}
      <div class="keymap">
        {rows.map((r) => (
          <div class="keymap-row">
            <span class="meta mono muted keymap-label">{r.label}</span>
            <div class="keymap-keys">
              {r.keys.map((k) => (
                <button
                  type="button"
                  class={`key ${k.status} ${sel === k.midi ? 'selected' : ''}`}
                  aria-label={`${midiName(k.midi)}, ${k.status === 'none' ? 'not measured' : k.status}`}
                  onClick={() => p.onSelect(k.midi)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div class="legend meta muted">
        <span><i class="key good" />In tolerance</span>
        <span><i class="key close" />Close</span>
        <span><i class="key out" />Needs work</span>
        <span><i class="key none" />Not measured</span>
      </div>
      {sel !== null ? (
        <div class="section stack-12">
          <div class="split end">
            <span class="title">{midiName(sel)}</span>
            {p.measure === 'dynamics' && (
              <span class="meta mono muted">
                {DYNAMICS.map((k) => {
                  const r = p.readings.dynamics?.[sel]?.[k];
                  return `${k} ${r ? signed(r.h2, 0) : '—'}`;
                }).join(' · ')}
              </span>
            )}
            <span class="mono">{selDev === undefined ? 'Not measured' : `${signed(selDev, p.measure === 'pickup' ? 2 : 1)} ${unit}`}</span>
          </div>
          <div class="pair">
            <button type="button" class="btn primary" onClick={() => p.onTune(sel)}>Tune this key</button>
            <button type="button" class="btn" onClick={() => p.onWalkFrom(sel)}>Guided walk from here</button>
          </div>
        </div>
      ) : (
        <p class="muted">Tap a key for its reading. One row per octave, E1 to E7.</p>
      )}
    </div>
  );
}
