'use client';
import type { ReactNode } from 'react';

export function Card({ title, right, children, className = '', dark = false }: { title?: string; right?: ReactNode; children: ReactNode; className?: string; dark?: boolean }) {
  return (
    <section className={`rounded-3xl p-6 ${dark ? 'bg-ink text-white' : 'bg-white text-ink'} ${className}`}>
      {(title || right) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-xl font-semibold tracking-tight">{title}</h2>}
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

/** An on/off switch. `checked` always comes from the live backend state. */
export function Switch({ checked, onChange, label, busy = false, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; label: string; busy?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} aria-busy={busy}
      disabled={busy || disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-wait ${checked ? 'bg-primary' : 'bg-ink/20'} ${busy ? 'opacity-50' : ''}`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

export function Pending({ show }: { show: boolean }) {
  return show ? <span role="status" className="text-xs font-medium text-primary">Applying…</span> : null;
}

export function InlineError({ message }: { message: string }) {
  return message ? <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{message}</p> : null;
}

export const pill = 'rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50';
export const pillPrimary = `${pill} bg-primary text-white hover:bg-primary/90`;
export const pillDark = `${pill} bg-ink text-white hover:bg-ink/90`;
export const pillLight = `${pill} bg-canvas text-ink hover:bg-canvas/70`;
