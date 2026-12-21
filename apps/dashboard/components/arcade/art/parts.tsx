'use client';
import { useId, type ReactNode } from 'react';

/**
 * The cast sheet's two-tone rule: a part is drawn in its base colour, then drawn again in one darker shade,
 * clipped to everything right of `x`. Solid fills only: no outlines, gradients, textures or filters.
 */
export function Split({ x, base, shade, children }: { x: number; base: string; shade: string; children: (fill: string) => ReactNode }) {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <clipPath id={`r${id}`}><rect x={x} y={-2000} width={4000} height={4000} /></clipPath>
      {children(base)}
      <g clipPath={`url(#r${id})`}>{children(shade)}</g>
    </>
  );
}

/** A pill limb from (x1,y1) to (x2,y2), split in two tones across its own centre line. */
export function Limb({ x1, y1, x2, y2, w, base, shade }: { x1: number; y1: number; x2: number; y2: number; w: number; base: string; shade: string }) {
  const cx = (x1 + x2) / 2;
  return (
    <Split x={cx} base={base} shade={shade}>
      {(fill) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={fill} strokeWidth={w} strokeLinecap="round" />}
    </Split>
  );
}

export const INK = '#141619';
