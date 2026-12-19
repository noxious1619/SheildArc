'use client';
import { dateKey, type PolicyConfig } from '@shieldarc/shared';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { gaugeText, timerToday, usedSeconds } from '@/lib/controlRoom';
import { isEntirelyBlocked, setEntireBlock } from '@/lib/policyEdits';
import { tokenStore } from '@/lib/token';
import { versionRose, useConfirmed } from '@/lib/useConfirmed';
import { Card, InlineError, Pending, pillDark, pillLight } from './ui';

const DOMAIN = 'instagram.com';
/** Usage is not broadcast by the backend, so this card asks for it every 5 s. */
const POLL_MS = 5000;
const R = 80;
const ARC = Math.PI * R; // a half circle

export function ScreenTimeGauge({ policy, judge }: { policy: PolicyConfig; judge: boolean }) {
  const action = useConfirmed(policy.version, versionRose);
  const [used, setUsed] = useState<number | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const d = new Date();
      const r = await api.getUsage(dateKey(d));
      if (!stop && r.ok) { setUsed(usedSeconds(r.data, DOMAIN)); setNow(d); }
    };
    void load();
    const id = setInterval(load, POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, []);

  const blocked = isEntirelyBlocked(policy.blockedDomains, DOMAIN);
  const timer = used === null ? null : timerToday(policy, DOMAIN, now, judge, used);
  const text = timer ? gaugeText(timer, judge) : null;
  const usedText = used === null ? null : judge ? `${used} s` : `${Math.floor(used / 60)} min`;
  const frac = timer && timer.limitSec > 0 ? Math.min(1, (timer.limitSec - timer.leftSec) / timer.limitSec) : 0;

  return (
    <Card title="Screen Time · Instagram" right={<Pending show={action.busy} />}>
      <div className="relative mx-auto w-[200px]">
        <svg viewBox="0 0 200 110" className="w-full" role="img" aria-label={text ? `${text.left} left` : 'No limit today'}>
          <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#96c2ff" strokeWidth="14" strokeLinecap="round" opacity="0.5" />
          {frac > 0 && <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#1a75ff" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${ARC * frac} ${ARC}`} />}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <p className="text-3xl font-semibold">{blocked ? 'Blocked' : text ? text.left : used !== null ? 'No limit' : '…'}</p>
          <p className="text-sm text-ink/60">{blocked ? 'Instagram is locked' : text ? 'remaining today' : 'today'}</p>
        </div>
      </div>
      <p className="mt-3 text-center text-sm text-ink/60">
        {usedText === null ? 'Waiting for usage…' : `Used today: ${usedText}`}
        {text && ` of ${text.of}`}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <button type="button" disabled={action.busy} className={pillLight} onClick={() => void action.run(() => api.grantTime(DOMAIN, 5, tokenStore.get()))}>+5m</button>
        <button
          type="button" disabled={action.busy} className={pillDark}
          onClick={() => void action.run(() => api.patchPolicy({ blockedDomains: setEntireBlock(policy.blockedDomains, DOMAIN, !blocked) }, tokenStore.get()))}
        >
          {blocked ? 'Unlock' : 'Lock Now'}
        </button>
      </div>
      <InlineError message={action.error} />
    </Card>
  );
}
