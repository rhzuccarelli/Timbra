// Numbers as the design system writes them: real minus sign, decimal comma.
export function signed(v: number, digits = 1): string {
  const s = Math.abs(v).toFixed(digits).replace('.', ',');
  if (Number(Math.abs(v).toFixed(digits)) === 0) return s;
  return (v > 0 ? '+' : '−') + s;
}

export function num(v: number, digits = 1): string {
  return (v < 0 ? '−' : '') + Math.abs(v).toFixed(digits).replace('.', ',');
}

export type Status = 'good' | 'close' | 'out' | 'none';

export function statusOf(dev: number | undefined, good: number, close: number): Status {
  if (dev === undefined || Number.isNaN(dev)) return 'none';
  const d = Math.abs(dev);
  return d <= good ? 'good' : d <= close ? 'close' : 'out';
}
