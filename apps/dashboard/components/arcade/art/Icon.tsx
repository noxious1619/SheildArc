'use client';
import type { TrustTrapTacticId } from '@shieldarc/shared';
import type { ReactNode } from 'react';
import type { IconName } from '@/lib/arcade/types';

const SHIELD = 'M12 2.5 4.5 5.5v6c0 4.6 3.1 8.6 7.5 10 4.4-1.4 7.5-5.4 7.5-10v-6L12 2.5Z';

const PATHS: Record<IconName, ReactNode> = {
  shield: <path d={SHIELD} fill="currentColor" stroke="none" />,
  'shield-check': <><path d={SHIELD} fill="currentColor" stroke="none" /><path d="m8.5 12 2.5 2.5 4.5-5" stroke="#fff" /></>,
  'shield-outline': <path d={SHIELD} />,
  coin: <><circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="none" /><path d={'M12 6.5 8 8v3.3c0 2.5 1.7 4.6 4 5.4 2.3-.8 4-2.9 4-5.4V8l-4-1.5Z'} fill="#fff" stroke="none" opacity=".85" /></>,
  'sound-on': <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  'sound-off': <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" /><path d="m16 9.5 5 5m0-5-5 5" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /><circle cx="12" cy="12" r="6.6" /></>,
  pause: <><rect x="6.5" y="5" width="4" height="14" rx="1.5" fill="currentColor" stroke="none" /><rect x="13.5" y="5" width="4" height="14" rx="1.5" fill="currentColor" stroke="none" /></>,
  'arrow-left': <path d="M19 12H5m6-6-6 6 6 6" />,
  'chevron-left': <path d="m14.5 6-6 6 6 6" />,
  'chevron-right': <path d="m9.5 6 6 6-6 6" />,
  chat: <path d="M4.5 5.5h15v10h-9l-4 3.5v-3.5h-2z" />,
  question: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4" /><circle cx="12" cy="16.8" r=".6" fill="currentColor" /></>,
  adult: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="16.5" cy="9" r="2.4" /><path d="M16 13.6c2.4 0 4 1.5 4.5 4.4" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor" stroke="none" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  book: <path d="M3.5 5.5c3-1 6-.5 8.5 1.5 2.5-2 5.5-2.5 8.5-1.5v13c-3-1-6-.5-8.5 1.5-2.5-2-5.5-2.5-8.5-1.5zM12 7v12.5" />,
  sparkle: <path d="M12 3c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7Z" fill="currentColor" stroke="none" />,
  star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor" stroke="none" />,
  trophy: <><path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0z" fill="currentColor" stroke="none" /><path d="M7.5 6H4.5c0 2.5 1.3 4 3.4 4.3M16.5 6h3c0 2.5-1.3 4-3.4 4.3M12 13.5V17m-3.5 3h7" /></>,
  retry: <><path d="M5 12a7 7 0 1 0 2.2-5.1" /><path d="M5 4v4h4" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  magnifier: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  gift: <><rect x="4" y="9" width="16" height="11" rx="2" fill="currentColor" stroke="none" /><path d="M12 9v11M3.5 9h17M12 9c-2-3.5-5.5-3.5-5.5-1.5S10 9 12 9Zm0 0c2-3.5 5.5-3.5 5.5-1.5S14 9 12 9Z" /></>,
  house: <><path d="M4 11 12 4l8 7v9H4z" fill="currentColor" stroke="none" /><rect x="10" y="14" width="4" height="6" fill="#fff" stroke="none" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  switch: <><path d="M4 8h13m-3-3.5L17.5 8 14 11.5" /><path d="M20 16H7m3-3.5L6.5 16l3.5 3.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" fill="currentColor" stroke="none" />,
  camera: <><rect x="3.5" y="7" width="17" height="12" rx="2.5" fill="currentColor" stroke="none" /><path d="M8.5 7 10 4.5h4L15.5 7" /><circle cx="12" cy="13" r="3.2" fill="#fff" stroke="none" /></>,
  shh: <><path d="M5 13a7 7 0 1 0 14 0" /><path d="M12 4v11" strokeWidth="3" /><path d="M9 12h6" /></>,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8 14c1 1.5 2.3 2.2 4 2.2s3-.7 4-2.2" /><circle cx="9" cy="10" r=".9" fill="currentColor" /><circle cx="15" cy="10" r=".9" fill="currentColor" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><circle cx="12" cy="7.8" r=".7" fill="currentColor" /></>,
  moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />,
  'arrow-up-right': <path d="M7 17 17 7M9 7h8v8" />,
};

export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {PATHS[name]}
    </svg>
  );
}

export const TACTIC_ICON: Record<TrustTrapTacticId, IconName> = {
  'password-scam': 'lock', 'fake-reward': 'gift', 'info-phishing': 'house', 'switch-apps': 'switch', 'sneaky-link': 'link',
  'secrecy-trap': 'shh', 'hurry-up': 'clock', 'too-nice': 'heart', 'photo-ask': 'camera',
};
const TACTIC_COLOR: Record<TrustTrapTacticId, string> = {
  'password-scam': '#163A7A', 'fake-reward': '#0E9AA7', 'info-phishing': '#BF8A1B', 'switch-apps': '#1A75FF', 'sneaky-link': '#1258CC',
  'secrecy-trap': '#7C5CE6', 'hurry-up': '#163A7A', 'too-nice': '#8B6CE0', 'photo-ask': '#2A9D8F',
};

/** The 9 tactic icons. */
export function TacticIcon({ id, size }: { id: TrustTrapTacticId; size: number }) {
  return <span style={{ color: TACTIC_COLOR[id], display: 'inline-flex' }}><Icon name={TACTIC_ICON[id]} size={size} /></span>;
}
