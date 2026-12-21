'use client';
import type { ArcExpression, ArcPose } from '@/lib/arcade/types';
import { Limb, Split } from './parts';

const BLUE = '#1A75FF';
const SHADE = '#1258CC';
const RIM = '#96C2FF';
const NAVY = '#163A7A';

function Face({ expression }: { expression: ArcExpression }) {
  const lb = expression === 'watch-out' ? 'rotate(-14 92 100)' : expression === 'thinking' ? 'rotate(8 92 100)' : '';
  const rb = expression === 'watch-out' ? 'rotate(14 148 100)' : expression === 'tip' ? 'translate(0 -8)' : expression === 'thinking' ? 'translate(0 -6) rotate(-8 148 100)' : '';
  const px = expression === 'thinking' ? 3 : 0;
  const py = expression === 'thinking' ? -3 : 0;
  return (
    <>
      <g fill="#FFFFFF">
        <rect x={76} y={96} width={32} height={9} rx={4.5} transform={lb} />
        <rect x={132} y={96} width={32} height={9} rx={4.5} transform={rb} />
      </g>
      <g className="arc-blink">
        <circle cx={92} cy={130} r={14} fill="#FFFFFF" /><circle cx={148} cy={130} r={14} fill="#FFFFFF" />
        <circle cx={92 + px} cy={131 + py} r={6.5} fill={NAVY} /><circle cx={148 + px} cy={131 + py} r={6.5} fill={NAVY} />
      </g>
      {expression === 'happy' && <path d="M96 160 H144 A24 22 0 0 1 96 160 Z" fill="#FFFFFF" />}
      {expression === 'tip' && <path d="M98 160 H142 A22 26 0 0 1 98 160 Z" fill="#FFFFFF" />}
      {expression === 'thinking' && <rect x={104} y={166} width={32} height={8} rx={4} fill="#FFFFFF" />}
      {expression === 'watch-out' && <ellipse cx={120} cy={172} rx={10} ry={12} fill="#FFFFFF" />}
    </>
  );
}

/** Raw Arc artwork in a 240×320 space. */
export function ArcArt({ expression = 'happy', pose = 'stand' }: { expression?: ArcExpression; pose?: ArcPose }) {
  // [shoulder, hand] for viewer-left and viewer-right arms.
  const arms: Record<ArcPose, [number[], number[]]> = {
    stand: [[44, 170, 22, 236], [196, 170, 218, 236]],
    wave: [[44, 170, 22, 236], [196, 160, 226, 74]],
    point: [[44, 170, 22, 236], [196, 168, 236, 140]],
    cheer: [[44, 160, 14, 78], [196, 160, 226, 78]],
    thumbs: [[44, 170, 22, 236], [196, 172, 230, 150]],
    sign: [[44, 170, 22, 236], [196, 172, 216, 200]],
  };
  const [l, r] = arms[pose];
  return (
    <g>
      <rect x={92} y={270} width={18} height={36} rx={9} fill={BLUE} />
      <rect x={130} y={270} width={18} height={36} rx={9} fill={SHADE} />
      <ellipse cx={100} cy={308} rx={18} ry={9} fill={RIM} /><ellipse cx={140} cy={308} rx={18} ry={9} fill={RIM} />
      <Limb x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} w={20} base={BLUE} shade={BLUE} />
      <circle cx={l[2]} cy={l[3]} r={13} fill={RIM} />
      {pose === 'sign' && (
        <g>
          <rect x={212} y={120} width={8} height={110} rx={4} fill="#7A5430" />
          <rect x={186} y={92} width={58} height={44} rx={10} fill="#FFF6E5" />
          <rect x={198} y={106} width={34} height={6} rx={3} fill={NAVY} /><rect x={198} y={118} width={24} height={6} rx={3} fill="#FFC72C" />
        </g>
      )}
      <path d="M120 6 L224 46 V150 C224 222 180 272 120 300 C60 272 16 222 16 150 V46 Z" fill={RIM} />
      <Split x={120} base={BLUE} shade={SHADE}>
        {(f) => <path d="M120 20 L210 55 V150 C210 214 172 258 120 284 C68 258 30 214 30 150 V55 Z" fill={f} />}
      </Split>
      <Face expression={expression} />
      <Limb x1={r[0]} y1={r[1]} x2={r[2]} y2={r[3]} w={20} base={SHADE} shade={SHADE} />
      <circle cx={r[2]} cy={r[3]} r={13} fill={RIM} />
      {pose === 'thumbs' && <rect x={225} y={124} width={10} height={22} rx={5} fill={RIM} />}
    </g>
  );
}

export function Arc({ expression = 'happy', pose = 'stand', height = 200, className = '' }: { expression?: ArcExpression; pose?: ArcPose; height?: number; className?: string }) {
  return (
    <svg viewBox="-10 0 260 320" width={(height * 260) / 320} height={height} role="img" aria-label="Arc" className={className}>
      <g className="arc-bob"><ArcArt expression={expression} pose={pose} /></g>
    </svg>
  );
}
