import type { ComponentChildren } from 'preact';
import type { StrikeResult } from '../analysis/analyzer';
import { midiName } from '../analysis/notes';
import { num, signed } from '../format';
import { Needle, Row, Section, Tick } from './parts';
import { PickupCurve } from './PickupCurve';
import { PICKUP_STRIKES, pickupStats } from '../store';
import { barks, distanceToZone, zoneById, zoneOf, ZONES, type Dynamic, type ZoneId } from '../analysis/zones';

export interface VoiceProps {
  last: StrikeResult | null;
  /** Dynamic of the last strike, from its level. */
  lastDynamic: Dynamic | null;
  reference: { midi: number; h2: number; offset?: number; strength?: Dynamic } | null;
  /** Recent offset estimates for the last key, newest last. */
  pickupHistory?: number[];
  target: 'reference' | ZoneId;
  onTarget: (t: 'reference' | ZoneId) => void;
  onCapture: () => void;
  /** Extra sections (Dynamics), drawn after the pickup curve. */
  children?: ComponentChildren;
  onClearReference: () => void;
}

const MATCH_DB = 1;

export function Voice(p: VoiceProps) {
  const h = p.last?.harmonicsDb ?? [];
  const h2 = p.last ? h[1] : NaN;
  const hasH2 = Number.isFinite(h2);
  const ref = p.reference;
  const ok = ref !== null && hasH2 && Math.abs(h2 - ref.h2) <= MATCH_DB;

  const fit = p.last?.pickup ?? null;
  const stats = pickupStats(p.pickupHistory);
  const refOffset = ref?.offset;
  const strength = p.lastDynamic;
  const sameStrength = !ref?.strength || !strength || ref.strength === strength;
  const targetZone = p.target === 'reference' ? null : zoneById(p.target) ?? null;
  const zone = stats ? zoneOf(stats.mean) : null;
  // Distance to the target: to the zone's nearest edge, or to the reference's offset.
  const dist = stats
    ? targetZone
      ? distanceToZone(stats.mean, targetZone)
      : refOffset !== undefined
        ? stats.mean - refOffset
        : null
    : null;
  const onTarget = dist !== null && Math.abs(dist) <= (targetZone ? 0 : 0.1);

  let pickupHint = `Strike this key ${PICKUP_STRIKES} times, soft to hard. The estimate averages them; the offset does not depend on how hard you play.`;
  if (fit && !fit.confident) pickupHint = 'The decay did not fit the model well. Let the note ring, avoid touching the tine, and strike again.';
  else if (stats && dist !== null) {
    const what = targetZone ? `the ${targetZone.name} zone` : 'the reference';
    if (onTarget) pickupHint = `On target: ${what}. Next key.`;
    else if (dist < 0) pickupHint = `${num(-dist, 2)} w too close to the centre for ${what}. Move the tine tip away from the pickup centre.`;
    else pickupHint = `${num(dist, 2)} w too far from the centre for ${what}. Move the tine tip toward the pickup centre.`;
  } else if (!targetZone && refOffset === undefined) pickupHint = 'Pick a target zone, or capture a reference key, to match against.';

  let hint = 'Strike a key you like and capture it as the reference. Then match the others to it by moving each tine sideways at the pickup.';
  if (ref && hasH2) {
    if (ok) hint = 'Matches the reference. Next key.';
    else if (h2 > ref.h2) hint = 'Too hollow. Move the tine tip further off the pickup centre, then strike again.';
    else hint = 'Too round. Move the tine tip toward the pickup centre, then strike again.';
  }

  return (
    <div class="stack-16">
      <div class="split end">
        <span class="name">{p.last ? p.last.name : '—'}</span>
        <span class="meta mono muted">{ref ? `Ref. ${midiName(ref.midi)} · ${signed(ref.h2, 1)} dB` : 'Ref. [none yet]'}</span>
      </div>

      <Section index="01" title="Harmonics" aside={<span class="muted">dB vs fundamental</span>}>
        <div class="bars" role="img" aria-label="Harmonic levels of the last strike">
          {Array.from({ length: 8 }, (_, k) => {
            const db = h[k];
            const ok = Number.isFinite(db);
            const height = ok ? Math.round(Math.max(0.04, Math.min(1, (db + 45) / 45)) * 108) : 0;
            return (
              <div class="bar-col">
                <span class="meta mono">{ok ? (k === 0 ? '0' : signed(db, 0)) : ''}</span>
                <div class={`bar ${k === 0 ? 'solid' : k === 1 ? 'hatch' : ''}`} style={{ height: `${height}px` }} />
              </div>
            );
          })}
        </div>
        <div class="bar-labels">
          {Array.from({ length: 8 }, (_, k) => (
            <span class="meta mono muted">H{k + 1}</span>
          ))}
        </div>
      </Section>

      <Section index="02" title="Voicing, H2 − H1" aside={<>
        <span class="mono">{hasH2 ? `${signed(h2, 1)} dB` : '—'}</span>
        {ok && <Tick label="Matches the reference" />}
      </>}>
        <Needle
          value={hasH2 ? Math.max(-20, Math.min(4, h2)) + 8 : null}
          range={12}
          zoneCenter={ref ? ref.h2 + 8 : undefined}
          zoneHalf={ref ? MATCH_DB : undefined}
          labels={['−20 dB · round', '+4 dB · hollow']}
        />
        {strength && (
          <p class="meta muted">
            Played {strength}. Louder playing always reads more hollow here.
            {ref && !sameStrength && <> <span class="comment">The reference was played {ref.strength}: play {ref.strength} to compare.</span></>}
          </p>
        )}
      </Section>

      <Section index="03" title="Strike">
        <Row index="03.1" label="Level, peak">
          <span class="mono">{p.last ? `${num(p.last.peakDb, 1)} dBFS` : '—'}</span>
        </Row>
      </Section>

      <Section index="04" title="Pickup curve" aside={<span class="muted">estimate</span>}>
        <PickupCurve fit={fit} offset={stats ? stats.mean : fit?.offset ?? null} target={targetZone} refOffset={targetZone ? undefined : refOffset} />
        <div class="zone-list">
          {ZONES.map((z) => (
            <>
              <span class={`mono ${targetZone?.id === z.id ? 'on' : 'muted'}`}>{z.index}</span>
              <span class={targetZone?.id === z.id || zone?.id === z.id ? 'on' : ''}>{z.name}</span>
              <span class="muted">{z.sound}</span>
            </>
          ))}
        </div>
        <p class="meta muted">One side of the centre is drawn: from the sound alone, left and right are the same.</p>
        <Row index="04.1" label="Target">
          <select class="field" aria-label="Voicing target" value={p.target} onChange={(e) => p.onTarget((e.target as HTMLSelectElement).value as 'reference' | ZoneId)}>
            <option value="reference">Reference key{ref ? ` (${midiName(ref.midi)})` : ''}</option>
            {ZONES.map((z) => (
              <option value={z.id}>{z.index} · {z.name}</option>
            ))}
          </select>
        </Row>
        <Row index="04.2" label="Offset from centre">
          <span class="mono">{stats ? `${num(stats.mean, 2)} w · ${zone!.name}` : '—'}</span>
        </Row>
        <Row index="04.3" label="To target">
          <span class="mono">{dist === null ? '—' : onTarget ? 'on target' : `${signed(dist, 2)} w`}</span>
          {onTarget && <Tick label="On target" />}
        </Row>
        <Row index="04.4" label={`Spread, ${stats?.n ?? 0} of ${PICKUP_STRIKES} strikes`}>
          <span class="mono">{stats && stats.n > 1 ? `±${num(stats.spread / 2, 2)} w` : '—'}</span>
        </Row>
        <Row index="04.5" label="Last strike">
          <span class="mono">{fit ? `${strength} · swing ${num(fit.swing, 2)} w${barks(stats?.mean ?? fit.offset, fit.swing) ? ' · barked' : ''}` : '—'}</span>
        </Row>
        <Row index="04.6" label="Fit error">
          <span class="mono">{fit ? `${num(fit.errorDb, 1)} dB${fit.confident ? '' : ' · weak'}` : '—'}</span>
        </Row>
        <p class="hint">{pickupHint}</p>
      </Section>

      {p.children}

      <div class="pair">
        <button type="button" class="btn primary" disabled={!hasH2} onClick={p.onCapture}>Capture as reference</button>
        <button type="button" class="btn" disabled={!ref} onClick={p.onClearReference}>Clear reference</button>
      </div>
      <p class="hint">{hint}</p>
      <p class="meta muted">Decay time and the bell and bark measures arrive in the next milestone.</p>
    </div>
  );
}
