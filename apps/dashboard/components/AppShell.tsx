'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useShieldSocket } from '@/lib/ws';

const NAV = [
  { href: '/', label: 'Control Room' },
  { href: '/sites', label: 'Sites & Timers' },
  { href: '/alerts', label: 'Alert Feed & Tamper Audit' },
  { href: '/unlock', label: 'Unlock' },
];

function Wordmark() {
  return (
    <div className="flex items-center gap-2">
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" className="fill-primary" />
        <path d="m8.5 11.5 2.5 2.5 4.5-5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-xl font-bold tracking-tight text-ink">ShieldArc</span>
    </div>
  );
}

function ConnectionChip() {
  const { connected, policy } = useShieldSocket();
  return (
    <div className="flex items-center gap-3">
      {policy && (
        <span data-policy-version={policy.version} className="font-mono text-sm text-ink/60">
          policy v{policy.version}
        </span>
      )}
      <span
        role="status"
        className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${connected ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}
      >
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
        {connected ? 'Backend connected' : 'Backend offline'}
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  // The Safety Arcade is child-facing: no Control Room header or nav (it has its own full-screen stage).
  if (path.startsWith('/arcade')) return <>{children}</>;
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between px-6 py-4">
        <Wordmark />
        <ConnectionChip />
      </header>
      <div className="flex flex-1">
        <nav aria-label="Main" className="w-60 shrink-0 px-4 py-2">
          <p className="px-3 pb-2 text-xs font-medium uppercase tracking-wider text-ink/50">Control</p>
          <ul className="flex flex-col gap-1">
            {NAV.map(({ href, label }) => {
              const active = href === '/' ? path === '/' : path.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`block rounded-full px-4 py-2.5 text-sm font-medium ${active ? 'bg-ink text-white' : 'text-ink/70 hover:bg-canvas'}`}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <main className="flex-1 rounded-tl-3xl bg-canvas p-8">{children}</main>
      </div>
    </div>
  );
}
