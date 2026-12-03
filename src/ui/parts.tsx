import type { ComponentChildren } from 'preact';

/** The one hand-drawn inspection tick a screen may carry. */
export function Tick({ label, size = 1 }: { label: string; size?: number }) {
  return (
    <svg class="tick" width={30 * size} height={22 * size} viewBox="0 0 30 22" role="img" aria-label={label}>
      <path d="M2 12 L10 19 L28 3" />
    </svg>
  );
}

export function Section(props: { index: string; title: string; aside?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <section class="section">
      <div class="section-head">
        <span class="mono idx">{props.index}</span>
        <span class="strong grow">{props.title}</span>
        {props.aside}
      </div>
      {props.children}
    </section>
  );
}

export function Row(props: { index: string; label: string; children: ComponentChildren }) {
  return (
    <div class="row">
      <span class="mono idx muted">{props.index}</span>
      <span class="row-label muted">{props.label}</span>
      <span class="row-value">{props.children}</span>
    </div>
  );
}

export function Toggle(props: { on: boolean; onClick: () => void; children: ComponentChildren; class?: string }) {
  return (
    <button type="button" class={`btn ${props.on ? 'on' : ''} ${props.class ?? ''}`} aria-pressed={props.on} onClick={props.onClick}>
      {props.children}
    </button>
  );
}

export function Segmented<T extends string | number>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; mono?: boolean; label: string }) {
  return (
    <div class="segmented" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          type="button"
          class={`btn ${props.mono ? 'mono' : ''} ${o.value === props.value ? 'on' : ''}`}
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Horizontal meter: a line, a hatched tolerance zone, and a needle. Value and range in the same unit. */
export function Needle(props: { value: number | null; range: number; zoneCenter?: number; zoneHalf?: number; labels: [string, string, string?] }) {
  const pct = (v: number) => Math.max(0.5, Math.min(99.5, 50 + (v / props.range) * 50));
  const zc = props.zoneCenter ?? 0;
  return (
    <div class="needle" aria-hidden="true">
      {props.zoneHalf !== undefined && (
        <div class="needle-zone" style={{ left: `${pct(zc - props.zoneHalf)}%`, width: `${pct(zc + props.zoneHalf) - pct(zc - props.zoneHalf)}%` }} />
      )}
      <div class="needle-line" />
      <div class="needle-end left" />
      <div class="needle-end right" />
      {props.value !== null && <div class="needle-hand" style={{ left: `${pct(props.value)}%` }} />}
      <span class="needle-label meta mono left">{props.labels[0]}</span>
      {props.labels[2] && <span class="needle-label meta mono mid">{props.labels[2]}</span>}
      <span class="needle-label meta mono right">{props.labels[1]}</span>
    </div>
  );
}
