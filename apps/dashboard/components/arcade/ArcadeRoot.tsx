'use client';
import type { ReactNode } from 'react';
import { ArcadeProvider } from '@/lib/arcade/ArcadeProvider';
import { SoundProvider } from './sound';
import { StageScaler } from './StageScaler';

export function ArcadeRoot({ children }: { children: ReactNode }) {
  return (
    <ArcadeProvider>
      <SoundProvider>
        <StageScaler>{children}</StageScaler>
      </SoundProvider>
    </ArcadeProvider>
  );
}
