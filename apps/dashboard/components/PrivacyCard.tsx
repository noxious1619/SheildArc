'use client';
import type { SystemState } from '@shieldarc/shared';
import { PRIVACY_TEXT } from '@/lib/controlRoom';
import { Card } from './ui';

export function PrivacyCard({ state }: { state: SystemState | null }) {
  return (
    <Card title="Zero-Cloud Privacy">
      <p className="text-ink/80">{PRIVACY_TEXT}</p>
      <p className="mt-4 font-mono text-sm text-ink/70">
        Requests to the internet by ShieldArc: {state ? state.egressCount : '…'}
      </p>
    </Card>
  );
}
