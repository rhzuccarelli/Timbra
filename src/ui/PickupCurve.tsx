import type { PickupFit } from '../analysis/pickup';
import { flux } from '../analysis/pickup';
import { ZONES, type Zone } from '../analysis/zones';

// The pickup's flux curve, phi(u) = 1/(1+u²), from just left of the centre out
// to 2,6 curve widths, with the voicing zones, the target zone, the estimated
// rest position and the swing. The sign of the offset can't be heard, so only
// one side of the centre is drawn: the other side is its mirror image.

const W = 320;
const H = 150;
const U0 = -0.5;
const U1 = 2.6;
const PAD = 8;
const TOP = 22; // zone numbers sit above the plot
const BASE = H - 22;

const x = (u: number) => PAD + ((u - U0) / (U1 - U0)) * (W - 2 * PAD);
const y = (phi: number) => BASE - phi * (BASE - TOP - 8);

export interface PickupCurveProps {
  fit: PickupFit | null;
  offset: number | null;
  target: Zone | null;
  /** Reference offset, shown as a dashed line when matching the reference. */
  refOffset?: number;
}

export function PickupCurve({ fit, offset, target, refOffset }: PickupCurveProps) {
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const u = U0 + ((U1 - U0) * i) / 120;
    pts.push(`${x(u).toFixed(1)},${y(flux(u)).toFixed(1)}`);
  }
  const off = offset !== null ? Math.min(U1, offset) : null;
  const band = (lo: number, hi: number) => {
    const a = Math.max(U0, lo);
    const b = Math.min(U1, hi);
    return { x: x(a), w: Math.max(1, x(b) - x(a)) };
  };
  const swing = fit && off !== null ? band(off - fit.swing, off + fit.swing) : null;
  const swingEnd = fit && off !== null ? band(off - fit.swingEnd, off + fit.swingEnd) : null;

  return (
    <svg class="pickup-curve" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={off === null ? 'Pickup curve with voicing zones, no estimate yet' : `Pickup curve: tine about ${off.toFixed(2)} curve widths off centre`}>
      <defs>
        <pattern id="pk-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-opacity="0.45" stroke-width="1" />
        </pattern>
      </defs>
      {target && <rect x={x(target.from)} y={TOP - 4} width={x(target.to) - x(target.from)} height={BASE - TOP + 4} class="pk-target" />}
      {ZONES.map((z) => (
        <>
          <line x1={x(z.to)} x2={x(z.to)} y1={TOP - 4} y2={BASE} class="pk-zone-edge" />
          <text x={(x(z.from) + x(Math.min(U1, z.to))) / 2} y={TOP - 8} text-anchor="middle" class={`svg-meta ${target?.id === z.id ? 'pk-on' : ''}`}>{z.index}</text>
        </>
      ))}
      {swing && <rect x={swing.x} y={TOP} width={swing.w} height={BASE - TOP} fill="url(#pk-hatch)" />}
      {swingEnd && <rect x={swingEnd.x} y={TOP} width={swingEnd.w} height={BASE - TOP} fill="none" stroke="currentColor" stroke-dasharray="1 3" />}
      <line x1={PAD} x2={W - PAD} y1={BASE} y2={BASE} stroke="currentColor" />
      <line x1={x(0)} x2={x(0)} y1={TOP - 4} y2={BASE + 4} stroke="currentColor" />
      {refOffset !== undefined && <line x1={x(refOffset)} x2={x(refOffset)} y1={TOP} y2={BASE} stroke="currentColor" stroke-dasharray="4 3" />}
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" stroke-width="1.5" />
      {off !== null && (
        <>
          <line x1={x(off)} x2={x(off)} y1={y(flux(off)) - 10} y2={BASE + 4} stroke="currentColor" stroke-width="3" />
          <circle cx={x(off)} cy={y(flux(off))} r="3.5" fill="currentColor" />
        </>
      )}
      <text x={x(0)} y={H - 6} text-anchor="middle" class="svg-meta">centre</text>
      <text x={x(1)} y={H - 6} text-anchor="middle" class="svg-meta">1 w</text>
      <text x={x(2)} y={H - 6} text-anchor="middle" class="svg-meta">2 w</text>
    </svg>
  );
}
