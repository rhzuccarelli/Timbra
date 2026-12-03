import type { PickupFit } from '../analysis/pickup';
import { flux } from '../analysis/pickup';

// The pickup's flux curve, phi(u) = 1/(1+u²), with the estimated tine rest
// position and its swing. The sign of the offset can't be heard, so the tine
// is always drawn on the right of the centre.

const W = 320;
const H = 120;
const U = 3; // drawn range, ±U curve widths
const PAD = 8;

const x = (u: number) => PAD + ((u + U) / (2 * U)) * (W - 2 * PAD);
const y = (phi: number) => H - 20 - phi * (H - 36);

export function PickupCurve({ fit, offset }: { fit: PickupFit | null; offset: number | null }) {
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const u = -U + (2 * U * i) / 120;
    pts.push(`${x(u).toFixed(1)},${y(flux(u)).toFixed(1)}`);
  }
  const off = offset !== null ? Math.min(U, offset) : null;
  const band = (lo: number, hi: number) => {
    const a = Math.max(-U, lo);
    const b = Math.min(U, hi);
    return { x: x(a), w: Math.max(1, x(b) - x(a)) };
  };
  const swing = fit && off !== null ? band(off - fit.swing, off + fit.swing) : null;
  const swingEnd = fit && off !== null ? band(off - fit.swingEnd, off + fit.swingEnd) : null;

  return (
    <svg class="pickup-curve" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={off === null ? 'Pickup curve, no estimate yet' : `Pickup curve with the tine about ${off.toFixed(2)} curve widths off centre`}>
      <defs>
        <pattern id="pk-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-opacity="0.45" stroke-width="1" />
        </pattern>
      </defs>
      {swing && <rect x={swing.x} y={12} width={swing.w} height={H - 32} fill="url(#pk-hatch)" />}
      {swingEnd && <rect x={swingEnd.x} y={12} width={swingEnd.w} height={H - 32} fill="none" stroke="currentColor" stroke-dasharray="1 3" />}
      <line x1={PAD} x2={W - PAD} y1={H - 20} y2={H - 20} stroke="currentColor" />
      <line x1={x(0)} x2={x(0)} y1={8} y2={H - 16} stroke="currentColor" stroke-opacity="0.3" />
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" stroke-width="1.5" />
      {off !== null && (
        <>
          <line x1={x(off)} x2={x(off)} y1={y(flux(off)) - 10} y2={H - 16} stroke="currentColor" stroke-width="3" />
          <circle cx={x(off)} cy={y(flux(off))} r="3.5" fill="currentColor" />
        </>
      )}
      <text x={PAD} y={H - 4} class="svg-meta">−3 w</text>
      <text x={x(0)} y={H - 4} text-anchor="middle" class="svg-meta">centre</text>
      <text x={W - PAD} y={H - 4} text-anchor="end" class="svg-meta">+3 w</text>
    </svg>
  );
}
