'use client';
import { useEffect, useState, type ReactNode } from 'react';

/** Navy letterbox that centres a fixed 1440×900 stage, scaled to fit (spec 03 §1). */
export function StageScaler({ children }: { children: ReactNode }) {
  const [s, setS] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => setS(Math.min(window.innerWidth / 1452, window.innerHeight / 912));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const scale = s ?? 1;
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-arc-letterbox font-sans text-ink" style={{ opacity: s === null ? 0 : 1 }}>
      <div style={{ width: 1440 * scale, height: 900 * scale }}>
        <div
          className="arc-stage relative overflow-clip bg-white"
          style={{ width: 1440, height: 900, borderRadius: 28, boxShadow: '0 0 0 6px #0D2457', transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
