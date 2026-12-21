'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useArcade } from '@/lib/arcade/ArcadeProvider';
import { BADGES } from '@/lib/arcade/trustTrap/badges';
import { COPY, fill } from '@/lib/arcade/trustTrap/copy';
import { BadgeMedal } from './art/BadgeMedal';
import { BackButton, CoinChip, GameTitle, GearButton, HudBar, HudDivider, SoundButton } from './Hud';
import { PausePanel } from './overlays';
import { Screen } from './Screen';
import { Chip } from './ui';
import { useKeys } from './useKeys';

export function BadgesPage() {
  const { snapshot } = useArcade();
  const router = useRouter();
  const [settings, setSettings] = useState(false);
  const back = () => { if (window.history.length > 1) router.back(); else router.push('/arcade'); };
  useKeys({ Escape: back }, !settings);
  const owned = snapshot.trustTrap.badges;
  const B = COPY.badgesPage;
  return (
    <Screen
      hud={
        <HudBar
          left={<><BackButton label="Back" onClick={back} /><HudDivider /><GameTitle icon="trophy" text="My Badges" /></>}
          right={<><CoinChip /><SoundButton /><GearButton onClick={() => setSettings(true)} /></>}
        />
      }
      full={
        <div className="p-14">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[40px] font-extrabold text-ink">{B.title}</h2>
            <span className="font-mono text-2xl font-bold text-navy">{fill(B.earnedOf, { n: owned.length })}</span>
          </div>
          <ul className="mt-6 grid grid-cols-3 gap-6">
            {BADGES.map((b) => {
              const earned = owned.includes(b.id);
              return (
                <li key={b.id} className="flex flex-col items-center rounded-[32px] border border-[#E6D6BC] bg-arc-cream px-6 pb-6 pt-4 text-center">
                  <BadgeMedal id={b.id} earned={earned} size={120} />
                  <div className="mt-2">{earned ? <Chip check>{B.earned}</Chip> : <Chip tone="grey">🔒 {b.lockHint}</Chip>}</div>
                  <h3 className="mt-2 text-[28px] font-extrabold text-ink">{b.name}</h3>
                  <p className="text-xl font-medium text-arc-muted">{b.line}</p>
                </li>
              );
            })}
          </ul>
          <div className="mt-8 flex gap-4"><Chip tone="grey">{B.turbo}</Chip><Chip tone="grey">{B.photo}</Chip></div>
        </div>
      }
      overlay={settings ? <PausePanel mode="settings" onClose={() => setSettings(false)} /> : null}
    />
  );
}
