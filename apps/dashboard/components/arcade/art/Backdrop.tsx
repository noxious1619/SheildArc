'use client';
import type { ReactNode } from 'react';
import type { BackdropId } from '@/lib/arcade/types';

/* Flat-band backdrops, 864×824. Warm, never scary. Purple wall family, peach floor, dark leaves in a corner. */

const WALL = '#4B3A6E';
const WALL_DARK = '#3E3260';
const FLOOR = '#E2A877';
const FLOOR_DARK = '#D69462';
const LEAF = '#1E1833';

function Room({ wall = WALL, floorY = 690, children }: { wall?: string; floorY?: number; children: ReactNode }) {
  return (
    <>
      <rect width={864} height={824} fill={wall} />
      <rect width={120} height={floorY} fill={WALL_DARK} opacity={0.6} />
      <rect y={floorY} width={864} height={824 - floorY} fill={FLOOR} />
      <rect y={floorY} width={864} height={14} fill={FLOOR_DARK} />
      {children}
    </>
  );
}

function SunsetWindow({ x, y, w, h, city = false }: { x: number; y: number; w: number; h: number; city?: boolean }) {
  const b = h / 5;
  return (
    <g>
      <rect x={x - 14} y={y - 14} width={w + 28} height={h + 28} rx={14} fill="#2E2450" />
      <rect x={x} y={y} width={w} height={b * 2} fill="#FF9A6B" />
      <rect x={x} y={y + b * 2} width={w} height={b} fill="#FFB98A" />
      <rect x={x} y={y + b * 3} width={w} height={b * 2} fill="#FFD9A0" />
      <circle cx={x + w * 0.5} cy={y + h * 0.6} r={Math.min(w, h) * 0.18} fill="#FFE08A" />
      {city ? (
        <path d={`M${x} ${y + h} V${y + h * 0.72} h${w * 0.18} v${-h * 0.12} h${w * 0.16} v${h * 0.08} h${w * 0.2} v${-h * 0.16} h${w * 0.18} v${h * 0.12} h${w * 0.28} V${y + h} Z`} fill="#5B4A8A" />
      ) : (
        <path d={`M${x} ${y + h} V${y + h * 0.82} Q${x + w * 0.25} ${y + h * 0.66} ${x + w * 0.5} ${y + h * 0.82} Q${x + w * 0.75} ${y + h * 0.68} ${x + w} ${y + h * 0.8} V${y + h} Z`} fill="#6B4F9A" />
      )}
      <rect x={x + w / 2 - 6} y={y} width={12} height={h} fill="#2E2450" />
      <rect x={x} y={y + h / 2 - 6} width={w} height={12} fill="#2E2450" />
      <rect x={x - 24} y={y + h + 12} width={w + 48} height={16} rx={8} fill="#5E4C86" />
    </g>
  );
}

function Plant({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 C-60 -30 -50 -100 -10 -110 C0 -60 0 -30 0 0Z" fill="#2A9D8F" />
      <path d="M0 0 C60 -40 60 -120 20 -130 C8 -80 4 -40 0 0Z" fill="#22857A" />
      <path d="M0 0 C-20 -50 -10 -140 10 -160 C20 -100 14 -40 0 0Z" fill="#2A9D8F" />
      <rect x={-40} y={-4} width={80} height={18} rx={8} fill="#E07D5A" />
      <path d="M-34 14 H34 L26 80 H-26 Z" fill="#D9845A" />
    </g>
  );
}

function Leaves({ right = false }: { right?: boolean }) {
  return (
    <g transform={right ? 'translate(864 0) scale(-1 1)' : undefined} fill={LEAF}>
      <path d="M0 824 C10 720 60 680 90 690 C80 750 50 800 0 824Z" />
      <path d="M0 824 C60 760 130 750 150 770 C110 810 60 824 0 824Z" />
    </g>
  );
}

function Lockers() {
  const cols: [string, string][] = [['#0E9AA7', '#097680'], ['#E0A82E', '#BF8A1B'], ['#0E9AA7', '#097680']];
  return (
    <g>
      {cols.map(([b, s], i) => (
        <g key={i} transform={`translate(${40 + i * 110} 340)`}>
          <rect width={104} height={350} rx={10} fill={b} /><rect x={52} width={52} height={350} rx={10} fill={s} />
          <rect x={20} y={40} width={64} height={9} rx={4.5} fill={s} opacity={0.9} /><rect x={20} y={58} width={64} height={9} rx={4.5} fill={s} opacity={0.9} />
          <rect x={80} y={170} width={8} height={36} rx={4} fill="#FFF6E5" />
        </g>
      ))}
    </g>
  );
}

function Corkboard({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect width={300} height={230} rx={16} fill="#7A5430" /><rect x={16} y={16} width={268} height={198} rx={10} fill="#E8C99B" />
      <rect x={34} y={36} width={70} height={90} rx={8} fill="#FFF6E5" /><path d="M69 56 l7 14 15 2 -11 10 3 15 -14 -7 -14 7 3 -15 -11 -10 15 -2z" fill="#FFC72C" />
      <rect x={118} y={36} width={70} height={90} rx={8} fill="#BFEDE8" /><rect x={150} y={52} width={7} height={44} rx={3} fill="#0E9AA7" /><circle cx={146} cy={96} r={9} fill="#0E9AA7" />
      <rect x={202} y={36} width={70} height={90} rx={8} fill="#EFE8FF" /><path d="M237 62 l14 10 -5 16 h-18 l-5 -16z" fill="#2A2140" />
    </g>
  );
}

function Bookshelf({ x, y, w = 220, rows = 3 }: { x: number; y: number; w?: number; rows?: number }) {
  const colors = ['#0E9AA7', '#E0A82E', '#96C2FF', '#A78BFA', '#FFF6E5', '#2A9D8F', '#F4845F', '#1A75FF'];
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={rows * 130 + 20} rx={10} fill="#2E2450" />
      {Array.from({ length: rows }, (_, r) => (
        <g key={r} transform={`translate(14 ${14 + r * 130})`}>
          {Array.from({ length: 6 }, (_, i) => {
            const h = 80 + ((i * 37 + r * 13) % 30);
            return <rect key={i} x={i * ((w - 28) / 6)} y={110 - h} width={(w - 28) / 6 - 6} height={h} rx={4} fill={colors[(i + r * 3) % colors.length]} />;
          })}
          <rect x={-14} y={110} width={w} height={12} fill="#5E4C86" />
        </g>
      ))}
    </g>
  );
}

function corridor() {
  return (
    <Room>
      <Lockers />
      <SunsetWindow x={410} y={150} w={200} h={280} />
      <Corkboard x={640} y={170} s={0.7} />
      <g transform="translate(660 400)">
        <rect x={10} width={60} height={110} rx={24} fill="#96C2FF" /><rect x={40} width={30} height={110} rx={14} fill="#6BA4F5" />
        <rect y={110} width={80} height={180} rx={12} fill="#E5ECF7" /><rect x={40} y={110} width={40} height={180} rx={12} fill="#CBD7EA" />
        <rect x={24} y={160} width={32} height={22} rx={6} fill="#2A2140" />
      </g>
      <Plant x={790} y={610} />
      <g fill={LEAF}><rect x={10} y={720} width={170} height={110} rx={40} /><rect x={60} y={690} width={60} height={50} rx={20} /></g>
      <Leaves right />
    </Room>
  );
}

function gamingCorner() {
  return (
    <Room>
      <SunsetWindow x={110} y={160} w={240} h={300} city />
      <g><rect x={440} y={170} width={170} height={210} rx={14} fill="#2E2450" /><rect x={454} y={184} width={142} height={110} rx={8} fill="#1A8FB0" /><rect x={482} y={226} width={86} height={34} rx={12} fill="#FFC72C" /><circle cx={500} cy={266} r={10} fill="#2A2140" /><circle cx={550} cy={266} r={10} fill="#2A2140" /><rect x={474} y={196} width={100} height={10} rx={5} fill="#FFF6E5" /></g>
      <g><rect x={650} y={200} width={150} height={190} rx={14} fill="#2E2450" /><rect x={664} y={214} width={122} height={162} rx={8} fill="#F4845F" /><circle cx={725} cy={280} r={40} fill="#FFE08A" /><rect x={700} y={340} width={50} height={10} rx={5} fill="#6B4F9A" /></g>
      <ellipse cx={500} cy={760} rx={330} ry={56} fill="#2C8FA0" />
      <path d="M300 700 C300 600 420 600 430 700 Z" fill="#7C5CBF" />
      <rect x={420} y={565} width={420} height={26} rx={10} fill="#D98C5F" /><rect x={450} y={591} width={20} height={130} fill="#8D5534" /><rect x={790} y={591} width={20} height={130} fill="#8D5534" />
      <rect x={520} y={420} width={240} height={150} rx={14} fill="#2A2140" /><rect x={534} y={434} width={212} height={44} fill="#4FD1C5" /><path d="M534 478 H746 V556 H534 Z" fill="#1A75FF" /><path d="M590 556 L640 478 L690 556 Z" fill="#2A2140" /><rect x={618} y={510} width={44} height={22} rx={6} fill="#FFC72C" />
      <rect x={770} y={470} width={56} height={95} rx={10} fill="#2A2140" /><rect x={790} y={490} width={10} height={30} rx={5} fill="#4FD1C5" />
      <Plant x={800} y={640} s={0.8} />
      <Leaves />
    </Room>
  );
}

function studyDesk() {
  return (
    <Room wall="#45417A">
      <SunsetWindow x={330} y={130} w={320} h={280} />
      <Bookshelf x={60} y={160} w={210} rows={3} />
      <rect x={300} y={560} width={540} height={26} rx={10} fill="#D98C5F" /><rect x={330} y={586} width={20} height={120} fill="#8D5534" /><rect x={790} y={586} width={20} height={120} fill="#8D5534" />
      <g><rect x={460} y={440} width={190} height={120} rx={14} fill="#2A2140" /><rect x={472} y={452} width={166} height={96} rx={8} fill="#FFF6E5" />
        <circle cx={555} cy={500} r={36} fill="#96C2FF" /><path d="M555 500 V464 A36 36 0 0 1 591 500 Z" fill="#FFC72C" /><path d="M555 500 V536 A36 36 0 0 1 519 500 Z" fill="#6BA4F5" /></g>
      <g><rect x={680} y={500} width={40} height={60} rx={8} fill="#0E9AA7" /><rect x={688} y={470} width={7} height={40} rx={3} fill="#FFC72C" /><rect x={702} y={476} width={7} height={34} rx={3} fill="#F4845F" /></g>
      <g><rect x={760} y={420} width={10} height={140} fill="#2A2140" /><path d="M730 400 H810 L790 440 H750 Z" fill="#FFC72C" /><rect x={740} y={550} width={50} height={12} rx={6} fill="#2A2140" /></g>
      <g><circle cx={380} cy={510} r={32} fill="#2A9D8F" /><path d="M360 498 q20 -10 40 4 q-8 18 -30 14z" fill="#96C2FF" /><rect x={376} y={540} width={8} height={18} fill="#8D5534" /></g>
      <Leaves />
    </Room>
  );
}

function skatePark() {
  return (
    <g>
      <rect width={864} height={260} fill="#FF9A6B" /><rect y={260} width={864} height={150} fill="#FFC08A" /><rect y={410} width={864} height={150} fill="#FFE0A3" />
      <circle cx={600} cy={330} r={70} fill="#FFE08A" />
      <path d="M0 560 Q200 430 420 540 Q620 440 864 530 V700 H0 Z" fill="#6B4F9A" />
      <rect y={620} width={864} height={204} fill="#E2A877" />
      <path d="M260 824 Q420 700 600 824 Z" fill="#D9A06C" />
      <path d="M520 680 H820 V620 Q700 620 640 520 H600 V680 Z" fill="#5B6BBF" /><path d="M700 680 H820 V620 Q760 620 720 580 Z" fill="#4A59A8" />
      <g><rect x={60} y={640} width={230} height={22} rx={8} fill="#8D5534" /><rect x={80} y={662} width={16} height={50} fill="#6E3F24" /><rect x={254} y={662} width={16} height={50} fill="#6E3F24" /></g>
      <g><rect x={110} y={420} width={16} height={130} fill="#6E3F24" /><circle cx={118} cy={400} r={60} fill="#2A9D8F" /><circle cx={92} cy={430} r={40} fill="#22857A" /></g>
      <g><rect x={780} y={430} width={14} height={110} fill="#6E3F24" /><circle cx={787} cy={410} r={50} fill="#2A9D8F" /></g>
      <Leaves />
    </g>
  );
}

function bedroomNight() {
  return (
    <Room wall="#3B2E66">
      <circle cx={700} cy={400} r={150} fill="#4A3C7A" />
      <g><rect x={186} y={136} width={268} height={268} rx={14} fill="#2E2450" /><rect x={200} y={150} width={240} height={240} fill="#2A2350" />
        {[[230, 190], [300, 230], [390, 180], [260, 300], [360, 320], [410, 260]].map(([cx, cy]) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={4} fill="#FFE08A" />)}
        <circle cx={360} cy={220} r={30} fill="#FFE08A" /><circle cx={374} cy={210} r={28} fill="#2A2350" />
        <rect x={314} y={150} width={12} height={240} fill="#2E2450" /><rect x={200} y={264} width={240} height={12} fill="#2E2450" /></g>
      <path d="M40 90 Q240 130 440 90 Q640 130 864 90" fill="none" stroke="#2A2140" strokeWidth={4} />
      {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={60 + i * 68} cy={104 + (i % 2) * 8} r={8} fill={i % 2 ? '#FFC72C' : '#FFF6E5'} />)}
      <g><rect x={694} y={420} width={12} height={180} fill="#2A2140" /><path d="M650 380 H750 L730 440 H670 Z" fill="#FFC72C" /><rect x={660} y={596} width={80} height={16} rx={8} fill="#2A2140" /></g>
      <g><rect x={380} y={520} width={420} height={100} rx={20} fill="#2E2450" /><rect x={380} y={560} width={420} height={110} rx={24} fill="#A78BFA" /><rect x={590} y={560} width={210} height={110} rx={24} fill="#8B6CE0" /><rect x={400} y={530} width={110} height={44} rx={20} fill="#FFF6E5" /></g>
      <g><circle cx={560} cy={540} r={26} fill="#E0A82E" /><circle cx={542} cy={518} r={10} fill="#E0A82E" /><circle cx={578} cy={518} r={10} fill="#E0A82E" /><circle cx={552} cy={538} r={3} fill="#2A2140" /><circle cx={568} cy={538} r={3} fill="#2A2140" /></g>
      <ellipse cx={360} cy={760} rx={260} ry={46} fill="#6B4F9A" />
      <Leaves />
    </Room>
  );
}

function libraryNook() {
  return (
    <Room>
      <SunsetWindow x={60} y={100} w={210} h={240} city />
      <Bookshelf x={50} y={430} w={230} rows={2} />
      <g><rect x={300} y={560} width={10} height={210} fill="#2A2140" /><path d="M262 520 H348 L332 570 H278 Z" fill="#FFC72C" /><rect x={278} y={762} width={56} height={14} rx={7} fill="#2A2140" /></g>
      <Plant x={800} y={700} s={0.9} />
      <Leaves right />
    </Room>
  );
}

function arcadeRoom() {
  return (
    <Room floorY={720}>
      <path d="M0 50 Q120 80 240 60 Q380 90 520 55 Q660 85 864 50" fill="none" stroke="#2A2140" strokeWidth={4} />
      {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={40 + i * 72} cy={66 + (i % 3) * 6} r={11} fill={i % 2 ? '#FFC72C' : '#FFF6E5'} />)}
      <SunsetWindow x={650} y={120} w={160} h={180} city />
      <rect x={40} y={290} width={200} height={20} rx={6} fill="#7A5430" /><rect x={70} y={310} width={20} height={20} fill="#5E3F22" /><rect x={190} y={310} width={20} height={20} fill="#5E3F22" />
      <g fill="#352A55">
        <path d="M110 400 H250 L270 430 V720 H110 Z" /><rect x={130} y={420} width={100} height={70} rx={8} fill="#5E5A8A" />
        <path d="M560 400 H700 L720 430 V720 H560 Z" /><rect x={580} y={420} width={100} height={70} rx={8} fill="#5E5A8A" />
      </g>
      <rect x={20} y={760} width={824} height={44} rx={22} fill="#2C8FA0" />
      <Plant x={830} y={650} s={0.8} />
    </Room>
  );
}

const MAP: Record<BackdropId, () => ReactNode> = {
  corridor, 'gaming-corner': gamingCorner, 'study-desk': studyDesk, 'skate-park': skatePark,
  'bedroom-night': bedroomNight, 'library-nook': libraryNook, 'arcade-room': arcadeRoom,
};

export function Backdrop({ id }: { id: BackdropId }) {
  return (
    <svg viewBox="0 0 864 824" width={864} height={824} aria-hidden="true" className="absolute inset-0" preserveAspectRatio="xMidYMid slice">
      {MAP[id]()}
    </svg>
  );
}
