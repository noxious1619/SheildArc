'use client';
import { ArcArt } from './Arc';
import { CharacterArt } from './Character';

/* Game-card illustrations for the Hub, 300×220. */

export function TurboCardArt() {
  return (
    <svg viewBox="0 0 300 220" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={300} height={220} fill="#FFF6E5" />
      <circle cx={244} cy={44} r={24} fill="#FFC72C" />
      <path d="M0 110 Q150 70 300 110 V220 H0 Z" fill="#2A9D8F" />
      <path d="M110 100 H190 L270 220 H30 Z" fill="#3B2E66" />
      <rect x={146} y={120} width={8} height={18} rx={4} fill="#FFF6E5" /><rect x={146} y={160} width={8} height={22} rx={4} fill="#FFF6E5" />
      <rect x={72} y={70} width={44} height={44} rx={10} fill="#E0A82E" /><rect x={88} y={78} width={10} height={20} rx={4} fill="#3B2E66" /><circle cx={93} cy={104} r={4} fill="#3B2E66" />
      <rect x={184} y={70} width={44} height={44} rx={10} fill="#E0A82E" /><rect x={200} y={78} width={10} height={20} rx={4} fill="#3B2E66" /><circle cx={205} cy={104} r={4} fill="#3B2E66" />
      <path d="M150 54 l20 8 v14 c0 12 -9 20 -20 24 c-11 -4 -20 -12 -20 -24 v-14 z" fill="#1A75FF" />
      <rect x={118} y={168} width={64} height={36} rx={12} fill="#1A75FF" /><rect x={130} y={174} width={40} height={12} rx={5} fill="#96C2FF" />
      <rect x={124} y={194} width={14} height={6} rx={3} fill="#FFC72C" /><rect x={162} y={194} width={14} height={6} rx={3} fill="#FFC72C" />
    </svg>
  );
}

export function PhotoCardArt() {
  return (
    <svg viewBox="0 0 300 220" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={300} height={220} fill="#EAF2FF" />
      <circle cx={52} cy={52} r={30} fill="#D6E6FF" />
      <g transform="rotate(-5 140 120)">
        <rect x={60} y={30} width={170} height={170} rx={12} fill="#FFFFFF" />
        <rect x={74} y={44} width={142} height={120} rx={6} fill="#96C2FF" />
        <rect x={74} y={140} width={142} height={24} fill="#2A9D8F" />
        <path d="M100 100 L140 70 L180 100 Z" fill="#163A7A" /><rect x={108} y={100} width={64} height={46} fill="#E0A82E" />
        <rect x={130} y={112} width={22} height={14} rx={3} fill="#3B2E66" />
      </g>
      <circle cx={204} cy={128} r={30} fill="#FFFFFF" opacity={0.6} />
      <circle cx={204} cy={128} r={30} fill="none" stroke="#163A7A" strokeWidth={10} />
      <line x1={186} y1={152} x2={164} y2={192} stroke="#E0A82E" strokeWidth={12} strokeLinecap="round" />
    </svg>
  );
}

export function TrustTrapCardArt() {
  return (
    <svg viewBox="0 0 300 220" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={300} height={220} fill="#EAF2FF" />
      <circle cx={56} cy={96} r={44} fill="#FFF0C2" />
      <circle cx={244} cy={96} r={44} fill="#EFE8FF" />
      <svg x={8} y={46} width={96} height={110} viewBox="35 40 230 260"><CharacterArt id="riya" expression="happy" /></svg>
      <svg x={196} y={46} width={96} height={110} viewBox="35 40 230 260"><CharacterArt id="zap" expression="happy" /></svg>
      <rect x={112} y={34} width={76} height={36} rx={12} fill="#FFF6E5" /><rect x={124} y={46} width={50} height={6} rx={3} fill="#C9B79A" /><rect x={124} y={56} width={34} height={5} rx={2.5} fill="#C9B79A" />
      <rect x={106} y={84} width={80} height={36} rx={12} fill="#FFFFFF" /><rect x={118} y={96} width={54} height={6} rx={3} fill="#B8CBE6" /><rect x={118} y={106} width={36} height={5} rx={2.5} fill="#B8CBE6" />
      <svg x={118} y={128} width={64} height={86} viewBox="0 0 240 320"><ArcArt expression="happy" /></svg>
    </svg>
  );
}
