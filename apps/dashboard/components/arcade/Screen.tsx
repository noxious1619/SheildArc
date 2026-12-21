'use client';
import type { ReactNode } from 'react';

/** 76 px HUD, then a 864 px stage (illustration) and a 576 px white panel; or a full-width body. */
export function Screen({ hud, stage, panel, overlay, full }: { hud: ReactNode; stage?: ReactNode; panel?: ReactNode; overlay?: ReactNode; full?: ReactNode }) {
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-x-0 top-0 z-20 h-[76px]">{hud}</div>
      {full !== undefined ? (
        <div className="absolute inset-x-0 bottom-0 top-[76px] overflow-y-auto bg-white">{full}</div>
      ) : (
        <>
          <div className="absolute bottom-0 left-0 top-[76px] w-[864px] overflow-hidden">{stage}</div>
          <div className="absolute bottom-0 right-0 top-[76px] w-[576px] overflow-hidden bg-white">{panel}</div>
        </>
      )}
      {overlay}
    </div>
  );
}
