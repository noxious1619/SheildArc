import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ArcadeRoot } from '@/components/arcade/ArcadeRoot';

export const metadata: Metadata = { title: 'Safety Arcade · ShieldArc' };

/** Child-facing (no PIN). AppShell skips its header and nav for /arcade. */
export default function ArcadeLayout({ children }: { children: ReactNode }) {
  return <ArcadeRoot>{children}</ArcadeRoot>;
}
