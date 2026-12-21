'use client';
import { TRUST_TRAP_BADGE_NAMES, type TrustTrapBadgeId } from '@shieldarc/shared';
import { Split } from './parts';

const COLORS: Record<TrustTrapBadgeId, [string, string]> = {
  'password-guardian': ['#1A75FF', '#1258CC'],
  'safe-chat-spotter': ['#0E9AA7', '#097680'],
  'smart-checker': ['#96C2FF', '#6BA4F5'],
  'address-keeper': ['#E0A82E', '#BF8A1B'],
  'no-secrets-star': ['#A78BFA', '#7C5CE6'],
  'trap-champion': ['#163A7A', '#0F2A5E'],
};
const CREAM = '#FFF6E5';
const STAR = (cx: number, cy: number, r: number) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};

function Emblem({ id, locked }: { id: TrustTrapBadgeId; locked: boolean }) {
  const c = locked ? '#96C2FF' : CREAM;
  const accent = (col: string) => (locked ? '#96C2FF' : col);
  switch (id) {
    case 'password-guardian': return (
      <g>
        <path d="M66 70 V62 a14 14 0 0 1 28 0 V70" fill="none" stroke={c} strokeWidth={7} />
        <rect x={58} y={68} width={44} height={36} rx={9} fill={c} />
        <polygon points={STAR(80, 86, 9)} fill={accent('#1A75FF')} />
      </g>
    );
    case 'safe-chat-spotter': return (
      <g>
        <rect x={50} y={58} width={40} height={28} rx={10} fill={c} /><path d="M58 84 l-4 10 12 -8 z" fill={c} />
        <rect x={72} y={76} width={40} height={28} rx={10} fill={c} opacity={locked ? 1 : 0.92} /><path d="M104 102 l4 10 -12 -8 z" fill={c} />
        <path d="M92 96 c-6 -4 -9 -7 -9 -10 a4 4 0 0 1 9 -2 a4 4 0 0 1 9 2 c0 3 -3 6 -9 10z" fill={accent('#FFC72C')} />
      </g>
    );
    case 'smart-checker': return (
      <g>
        <rect x={52} y={58} width={56} height={44} rx={14} fill={c} />
        <circle cx={77} cy={78} r={11} fill="none" stroke={accent('#163A7A')} strokeWidth={6} />
        <line x1={85} y1={86} x2={96} y2={97} stroke={accent('#163A7A')} strokeWidth={7} strokeLinecap="round" />
      </g>
    );
    case 'address-keeper': return (
      <g>
        <path d="M54 80 80 58 106 80 V106 H54 Z" fill={c} />
        <path d="M80 78 l12 4 v8 c0 7 -5 12 -12 14 c-7 -2 -12 -7 -12 -14 v-8 z" fill={accent('#E0A82E')} />
      </g>
    );
    case 'no-secrets-star': return (
      <g>
        <rect x={52} y={58} width={56} height={40} rx={14} fill={c} /><path d="M62 96 l-4 12 14 -10 z" fill={c} />
        <polygon points={STAR(80, 78, 13)} fill={accent('#7C5CE6')} />
      </g>
    );
    case 'trap-champion': return (
      <g>
        <path d="M80 52 l26 10 v18 c0 15 -11 25 -26 30 c-15 -5 -26 -15 -26 -30 v-18 z" fill={locked ? '#96C2FF' : '#FFC72C'} />
        <polygon points={STAR(80, 80, 13)} fill={locked ? '#EAF2FF' : CREAM} />
      </g>
    );
  }
}

/** Badge medal: amber ring, two-tone disc, emblem, two ribbon tails. Locked = soft sky. */
export function BadgeMedal({ id, earned, size }: { id: TrustTrapBadgeId; earned: boolean; size: number }) {
  const [disc, shade] = earned ? COLORS[id] : ['#EAF2FF', '#EAF2FF'];
  const ring = earned ? '#FFC72C' : '#D6E6FF';
  const ribbon = earned ? COLORS[id][1] : '#96C2FF';
  return (
    <svg viewBox="0 0 160 180" width={size} height={(size * 180) / 160} role="img" aria-label={`${TRUST_TRAP_BADGE_NAMES[id]}${earned ? '' : ' (locked)'}`}>
      {earned && <circle cx={80} cy={80} r={78} fill="#FFC72C" opacity={0.25} />}
      <path d="M52 120 L40 176 L58 166 L68 178 L76 130 Z" fill={ribbon} />
      <path d="M108 120 L120 176 L102 166 L92 178 L84 130 Z" fill={ribbon} />
      <circle cx={80} cy={80} r={60} fill={ring} />
      <Split x={80} base={disc} shade={shade}>{(f) => <circle cx={80} cy={80} r={47} fill={f} />}</Split>
      {earned ? <Emblem id={id} locked={false} /> : (
        <g>
          <path d="M70 78 V70 a10 10 0 0 1 20 0 V78" fill="none" stroke="#96C2FF" strokeWidth={6} />
          <rect x={63} y={76} width={34} height={28} rx={7} fill="#96C2FF" />
        </g>
      )}
    </svg>
  );
}
