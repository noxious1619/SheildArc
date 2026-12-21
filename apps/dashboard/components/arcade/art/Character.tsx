'use client';
import type { TrustTrapChatId } from '@shieldarc/shared';
import type { CharacterId, Expression, Pose } from '@/lib/arcade/types';
import { ArcArt } from './Arc';
import { INK, Limb, Split } from './parts';

/* Flat cut-out puppets (cast sheet). One viewBox 0 0 300 600 for everyone so scale matches Zap. */

interface Palette {
  skin: [string, string]; top: [string, string]; legs: [string, string]; shoes: string; sole?: string; sleeve?: [string, string];
}
const PAL: Record<Exclude<TrustTrapChatId, 'nova'>, Palette> = {
  zap: { skin: ['#C98A5B', '#A86E44'], top: ['#0E9AA7', '#097680'], legs: ['#0E9AA7', '#097680'], shoes: '#2A2140', sole: '#FFFFFF', sleeve: ['#0E9AA7', '#097680'] },
  riya: { skin: ['#DDA67C', '#C68A5E'], top: ['#E0A82E', '#BF8A1B'], legs: ['#3A4A6B', '#2C3A57'], shoes: '#7C5CE6' },
  max: { skin: ['#8D5534', '#6E3F24'], top: ['#2A9D8F', '#22857A'], legs: ['#2E3D66', '#243156'], shoes: '#2A9D8F', sole: '#FFFFFF' },
  sky: { skin: ['#C08256', '#A26A42'], top: ['#A78BFA', '#8B6CE0'], legs: ['#2E3D66', '#243156'], shoes: '#A78BFA', sleeve: ['#A78BFA', '#8B6CE0'] },
};
export const CHARACTER_NAMES: Record<CharacterId, string> = { zap: 'Zap', riya: 'Riya', nova: 'Nova Tutor', max: 'Max', sky: 'Sky', arc: 'Arc' };

function Mouth({ e, color = INK }: { e: Expression; color?: string }) {
  switch (e) {
    case 'happy': return <path d="M126 190 L174 190 A24 20 0 0 1 126 190 Z" fill={color} />;
    case 'talking': return <ellipse cx={150} cy={202} rx={13} ry={15} fill={color} />;
    case 'neutral': return <rect x={134} y={198} width={32} height={9} rx={4.5} fill={color} />;
    case 'sly': return <path d="M130 200 Q154 212 174 190" fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" />;
    case 'worried': return <path d="M132 210 Q150 194 168 210" fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" />;
    case 'surprised': return <circle cx={150} cy={204} r={10} fill={color} />;
  }
}

function Brows({ e, color = INK }: { e: Expression; color?: string }) {
  const l = e === 'worried' ? 'rotate(-14 125 140)' : e === 'surprised' ? 'translate(0 -10)' : '';
  const r = e === 'worried' ? 'rotate(14 175 140)' : e === 'surprised' ? 'translate(0 -10)' : e === 'sly' ? 'translate(0 -9) rotate(-10 175 140)' : '';
  return (
    <g>
      <rect x={110} y={135} width={30} height={10} rx={5} fill={color} transform={l} />
      <rect x={160} y={135} width={30} height={10} rx={5} fill={color} transform={r} />
    </g>
  );
}

function Face({ expression, talking }: { expression: Expression; talking: boolean }) {
  return (
    <>
      <g><Brows e={expression} /></g>
      <g className="arc-blink"><circle cx={125} cy={165} r={8} fill={INK} /><circle cx={175} cy={165} r={8} fill={INK} /></g>
      {talking && expression !== 'talking' ? (
        <g><g className="arc-flap-a"><Mouth e="talking" /></g><g className="arc-flap-b"><Mouth e={expression} /></g></g>
      ) : (
        <g><Mouth e={expression} /></g>
      )}
    </>
  );
}

function HairBack({ id }: { id: TrustTrapChatId }) {
  if (id === 'sky') return <Split x={150} base="#2B1D1A" shade="#21150F">{(f) => <rect x={76} y={58} width={148} height={175} rx={52} fill={f} />}</Split>;
  if (id === 'riya') return (
    <g fill="#2B1D1A">
      {[[70, 150], [58, 172], [74, 192], [230, 150], [242, 172], [226, 192]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={17} />)}
      <rect x={82} y={146} width={14} height={14} rx={4} fill="#0E9AA7" />
      <rect x={204} y={146} width={14} height={14} rx={4} fill="#0E9AA7" />
    </g>
  );
  return null;
}

function HairFront({ id }: { id: TrustTrapChatId }) {
  switch (id) {
    case 'zap': return (
      <g>
        <Split x={150} base="#0E9AA7" shade="#097680">{(f) => <rect x={80} y={52} width={140} height={62} rx={30} fill={f} />}</Split>
        <rect x={148} y={84} width={84} height={22} rx={11} fill="#FFC72C" />
      </g>
    );
    case 'riya': return (
      <g>
        <Split x={150} base="#2B1D1A" shade="#21150F">{(f) => <path d="M84 125 V110 A42 42 0 0 1 126 66 H174 A42 42 0 0 1 216 110 V125 Z" fill={f} />}</Split>
        <circle cx={130} cy={82} r={5} fill="#7C5CE6" />
      </g>
    );
    case 'max': return (
      <g fill="#1F1410">
        {[[96, 92], [118, 72], [146, 64], [176, 68], [202, 86], [108, 108], [192, 108], [150, 86]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={24} />)}
      </g>
    );
    case 'sky': return (
      <g>
        <Split x={150} base="#2B1D1A" shade="#21150F">{(f) => <path d="M84 120 V108 A42 42 0 0 1 126 66 H174 A42 42 0 0 1 216 108 V120 Z" fill={f} />}</Split>
        <rect x={168} y={92} width={30} height={11} rx={5.5} fill="#FFC72C" />
      </g>
    );
    default: return null;
  }
}

function TorsoDetail({ id }: { id: TrustTrapChatId }) {
  switch (id) {
    case 'zap': return (
      <g>
        <ellipse cx={150} cy={256} rx={34} ry={13} fill="#7C5CE6" />
        <rect x={116} y={300} width={68} height={22} rx={11} fill="#FFC72C" />
      </g>
    );
    case 'riya': return (
      <g>
        <line x1={112} y1={262} x2={186} y2={404} stroke="#7C5CE6" strokeWidth={18} strokeLinecap="round" />
        <path d="M150 290 l7 15 16 2 -12 11 3 16 -14 -8 -14 8 3 -16 -12 -11 16 -2 z" fill="#FFFFFF" />
      </g>
    );
    case 'max': return (
      <g fill="#FFF6E5">
        {[292, 330, 368].map((y) => <rect key={y} x={95} y={y} width={110} height={18} />)}
        <path d="M150 292 V386 H205 V368 H150 V348 H205 V330 H150 V310 H205 V292 Z" fill="#E8DDC8" />
      </g>
    );
    case 'sky': return (
      <g fill="#FFFFFF">
        <circle cx={122} cy={300} r={9} /><circle cx={134} cy={294} r={11} /><circle cx={146} cy={301} r={8} /><rect x={116} y={298} width={34} height={11} rx={5.5} />
        <circle cx={168} cy={360} r={8} /><circle cx={179} cy={354} r={10} /><circle cx={190} cy={361} r={7} /><rect x={163} y={358} width={32} height={10} rx={5} />
      </g>
    );
    default: return null;
  }
}

function Prop({ id }: { id: TrustTrapChatId }) {
  switch (id) {
    case 'zap': return (
      <g>
        <rect x={98} y={318} width={104} height={46} rx={23} fill="#2A2140" />
        <rect x={116} y={336} width={22} height={8} rx={2} fill="#96C2FF" /><rect x={123} y={329} width={8} height={22} rx={2} fill="#96C2FF" />
        <circle cx={176} cy={340} r={7} fill="#FFC72C" />
      </g>
    );
    case 'riya': return (
      <g>
        <rect x={104} y={318} width={92} height={50} rx={14} fill="#2A2140" />
        <rect x={124} y={328} width={52} height={30} rx={6} fill="#4FD1C5" />
      </g>
    );
    case 'max': return (
      <g transform="rotate(-12 68 380)">
        <rect x={50} y={290} width={34} height={170} rx={17} fill="#2A9D8F" />
        <rect x={74} y={300} width={10} height={150} rx={5} fill="#F4845F" />
        <circle cx={46} cy={315} r={9} fill="#2A2140" /><circle cx={46} cy={435} r={9} fill="#2A2140" />
      </g>
    );
    case 'sky': return (
      <g>
        <rect x={210} y={360} width={30} height={50} rx={7} fill="#2A2140" />
        <rect x={215} y={366} width={20} height={34} rx={3} fill="#96C2FF" />
      </g>
    );
    default: return null;
  }
}

function Human({ id, expression, pose, talking }: { id: Exclude<TrustTrapChatId, 'nova'>; expression: Expression; pose: Pose; talking: boolean }) {
  const p = PAL[id];
  const sleeve = p.sleeve ?? p.skin;
  // Arm end points per pose: [shoulder, hand] for the left (viewer) and right arms.
  const left = pose === 'prop' && id !== 'max' && id !== 'sky' ? [108, 275, 128, 340] : [102, 275, 78, 395];
  let right = pose === 'wave' ? [198, 272, 246, 168] : pose === 'prop' && id !== 'max' ? [192, 275, 172, 340] : [198, 275, 222, 395];
  if (pose === 'prop' && id === 'sky') right = [198, 275, 225, 385];
  const skyShh = pose === 'prop' && id === 'sky';
  const leftArm = skyShh ? [104, 275, 140, 214] : left;
  const expr: Expression = expression;
  return (
    <g>
      <g>{/* legs */}
        <Limb x1={128} y1={410} x2={128} y2={548} w={34} base={p.legs[0]} shade={p.legs[1]} />
        <Limb x1={172} y1={410} x2={172} y2={548} w={34} base={p.legs[0]} shade={p.legs[1]} />
        <rect x={104} y={548} width={46} height={24} rx={12} fill={p.shoes} />
        <rect x={150} y={548} width={46} height={24} rx={12} fill={p.shoes} />
        {p.sole && <><rect x={104} y={566} width={46} height={10} rx={5} fill={p.sole} /><rect x={150} y={566} width={46} height={10} rx={5} fill={p.sole} /></>}
      </g>
      <HairBack id={id} />
      <g>{/* neck + torso */}
        <rect x={134} y={225} width={32} height={40} fill={p.skin[1]} />
        <Split x={150} base={p.top[0]} shade={p.top[1]}>{(f) => <rect x={95} y={250} width={110} height={170} rx={40} fill={f} />}</Split>
        <TorsoDetail id={id} />
      </g>
      <g>{/* arms */}
        <Limb x1={leftArm[0]} y1={leftArm[1]} x2={leftArm[2]} y2={leftArm[3]} w={30} base={sleeve[0]} shade={sleeve[1]} />
        <circle cx={leftArm[2]} cy={leftArm[3]} r={17} fill={p.skin[0]} />
        {skyShh && <rect x={136} y={176} width={9} height={30} rx={4.5} fill={p.skin[0]} />}
        <Limb x1={right[0]} y1={right[1]} x2={right[2]} y2={right[3]} w={30} base={sleeve[0]} shade={sleeve[1]} />
        <circle cx={right[2]} cy={right[3]} r={17} fill={p.skin[1]} />
      </g>
      <g>{/* head */}
        <Split x={150} base={p.skin[0]} shade={p.skin[1]}>{(f) => <rect x={85} y={70} width={130} height={170} rx={40} fill={f} />}</Split>
        <Face expression={expr} talking={talking && !skyShh} />
      </g>
      <HairFront id={id} />
      {pose === 'prop' && <g><Prop id={id} /></g>}
      {pose === 'prop' && id !== 'max' && id !== 'sky' && (
        <g><circle cx={left[2]} cy={left[3]} r={17} fill={p.skin[0]} /><circle cx={right[2]} cy={right[3]} r={17} fill={p.skin[1]} /></g>
      )}
      {pose === 'prop' && id === 'sky' && <circle cx={right[2]} cy={right[3]} r={17} fill={p.skin[1]} />}
    </g>
  );
}

function NovaMouth({ e }: { e: Expression }) {
  const c = '#4FD1C5';
  switch (e) {
    case 'talking': return <ellipse cx={150} cy={178} rx={10} ry={11} fill={c} />;
    case 'worried': return <path d="M134 184 Q150 170 166 184" fill="none" stroke={c} strokeWidth={7} strokeLinecap="round" />;
    case 'surprised': return <circle cx={150} cy={180} r={8} fill={c} />;
    case 'neutral': case 'sly': return <rect x={134} y={175} width={32} height={7} rx={3.5} fill={c} />;
    default: return <path d="M132 172 Q150 192 168 172" fill="none" stroke={c} strokeWidth={7} strokeLinecap="round" />;
  }
}

function Nova({ expression, pose, talking }: { expression: Expression; pose: Pose; talking: boolean }) {
  const b: [string, string] = ['#96C2FF', '#6BA4F5'];
  const right = pose === 'wave' ? [200, 280, 244, 190] : pose === 'prop' ? [200, 280, 214, 360] : [202, 280, 220, 380];
  return (
    <g>
      <g>
        <Limb x1={130} y1={420} x2={130} y2={530} w={32} base={b[0]} shade={b[1]} />
        <Limb x1={170} y1={420} x2={170} y2={530} w={32} base={b[0]} shade={b[1]} />
        <rect x={104} y={528} width={46} height={30} rx={15} fill="#1E3A8A" />
        <rect x={150} y={528} width={46} height={30} rx={15} fill="#1E3A8A" />
      </g>
      <Limb x1={100} y1={280} x2={80} y2={380} w={32} base={b[0]} shade={b[1]} />
      <Split x={150} base={b[0]} shade={b[1]}>{(f) => <rect x={94} y={240} width={112} height={190} rx={50} fill={f} />}</Split>
      <rect x={124} y={300} width={52} height={34} rx={17} fill={INK} />
      <rect x={136} y={312} width={28} height={10} rx={5} fill="#4FD1C5" />
      <Limb x1={right[0]} y1={right[1]} x2={right[2]} y2={right[3]} w={32} base={b[0]} shade={b[1]} />
      <g>
        <rect x={146} y={52} width={8} height={40} rx={4} fill="#6BA4F5" />
        <path d="M150 28 l6 12 13 2 -9.5 9 2.5 13 -12 -6.5 -12 6.5 2.5 -13 -9.5 -9 13 -2 z" fill="#FFC72C" />
        <Split x={150} base={b[0]} shade={b[1]}>{(f) => <rect x={78} y={88} width={144} height={136} rx={42} fill={f} />}</Split>
        <rect x={98} y={108} width={104} height={96} rx={28} fill={INK} />
        <g className="arc-blink"><circle cx={128} cy={146} r={10} fill="#4FD1C5" /><circle cx={172} cy={146} r={10} fill="#4FD1C5" /></g>
        {talking && expression !== 'talking'
          ? <g><g className="arc-flap-a"><NovaMouth e="talking" /></g><g className="arc-flap-b"><NovaMouth e={expression} /></g></g>
          : <g><NovaMouth e={expression} /></g>}
      </g>
      {pose === 'prop' && (
        <g transform="rotate(30 214 360)">
          <rect x={206} y={290} width={16} height={84} rx={3} fill="#FFC72C" />
          <path d="M206 374 h16 l-8 18 z" fill="#F4C98A" /><path d="M211 385 h6 l-3 7 z" fill={INK} />
        </g>
      )}
    </g>
  );
}

export function CharacterArt({ id, expression = 'happy', pose = 'stand', talking = false }: { id: TrustTrapChatId; expression?: Expression; pose?: Pose; talking?: boolean }) {
  // Riya and Nova have no "sly" in the sheet.
  const e: Expression = expression === 'sly' && (id === 'riya' || id === 'nova') ? 'neutral' : expression;
  return id === 'nova' ? <Nova expression={e} pose={pose} talking={talking} /> : <Human id={id} expression={e} pose={pose} talking={talking} />;
}

export function Character({ id, expression, pose, talking, height = 560, className = '' }: { id: TrustTrapChatId; expression?: Expression; pose?: Pose; talking?: boolean; height?: number; className?: string }) {
  return (
    <svg viewBox="0 0 300 600" width={height / 2} height={height} role="img" aria-label={CHARACTER_NAMES[id]} className={className}>
      <ellipse cx={150} cy={580} rx={95} ry={12} fill="#000" opacity={0.12} />
      <g className="arc-bob"><CharacterArt id={id} expression={expression} pose={pose} talking={talking} /></g>
    </svg>
  );
}

const AVATAR_BG: Record<CharacterId, string> = { zap: '#FFE3CC', riya: '#EDE6FF', nova: '#DFF5F2', max: '#DCF2EC', sky: '#EFE8FF', arc: '#EAF2FF' };

/** Head-and-shoulders crop of the same puppet, in a round tile. */
export function Avatar({ id, size, ring = 'none', online = false }: { id: CharacterId; size: number; ring?: 'yellow' | 'none'; online?: boolean }) {
  const ringW = ring === 'yellow' ? Math.max(3, Math.round(size / 18)) : 0;
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span
        className="block overflow-hidden rounded-full"
        style={{ width: size, height: size, background: AVATAR_BG[id], boxShadow: ringW ? `inset 0 0 0 ${ringW}px #FFC72C` : undefined }}
      >
        <svg viewBox={id === 'arc' ? '20 0 200 200' : '35 40 230 230'} width={size} height={size} role="img" aria-label={CHARACTER_NAMES[id]} style={{ display: 'block' }}>
          {id === 'arc' ? <ArcArt expression="happy" pose="stand" />
            : <g transform="translate(0 0)"><CharacterArt id={id} expression="happy" /></g>}
        </svg>
      </span>
      {online && <span className="absolute bottom-0 right-0 block rounded-full border-2 border-white bg-emerald-600" style={{ width: size / 4, height: size / 4 }} />}
    </span>
  );
}
