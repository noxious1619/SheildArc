'use client';
import type { Alert } from '@shieldarc/shared';
import Link from 'next/link';
import { timeAgo } from '@/lib/controlRoom';
import { Card } from './ui';
import { useNow } from './useNow';

const COLOURS: Record<Alert['severity'], string> = {
  critical: 'bg-red-100 text-red-800', high: 'bg-amber-100 text-amber-800', medium: 'bg-sky/40 text-navy', info: 'bg-canvas text-ink/70',
};
const LABELS: Record<Alert['severity'], string> = { critical: 'Critical', high: 'High', medium: 'Medium', info: 'Info' };

/** The newest five alerts from the socket. */
export function MiniAlertFeed({ alerts }: { alerts: Alert[] }) {
  const now = useNow(30_000);
  return (
    <Card title="Real-Time Alert Feed" right={<Link href="/alerts" className="text-sm font-semibold text-primary hover:underline">Open Tamper Audit →</Link>}>
      {alerts.length === 0 ? (
        <p className="text-ink/60">No alerts yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {alerts.slice(0, 5).map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-canvas/60 px-4 py-2.5">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLOURS[a.severity]}`}>{LABELS[a.severity]}</span>
              <span className="min-w-0 flex-1 truncate font-medium" title={a.detail}>{a.title}</span>
              <span className="shrink-0 text-sm text-ink/60">{timeAgo(a.at, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
