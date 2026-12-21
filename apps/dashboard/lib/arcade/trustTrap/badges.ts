import type { TrustTrapBadgeId, TrustTrapChatId } from '@shieldarc/shared';
import type { BadgeContent } from '../types';

// Spec 03 §3.7, in TRUST_TRAP_BADGE_IDS order.
export const BADGES: BadgeContent[] = [
  { id: 'password-guardian', name: 'Password Guardian', line: 'Never share your password.', popupLine: 'You never share your password.',
    lockHint: "Finish Zap's chat", chatId: 'zap', disc: '#1A75FF', shade: '#1258CC' },
  { id: 'safe-chat-spotter', name: 'Safe Chat Spotter', line: 'Knew a safe friend.', popupLine: 'You knew Riya was a safe friend.',
    lockHint: "Finish Riya's chat", chatId: 'riya', disc: '#0E9AA7', shade: '#097680' },
  { id: 'smart-checker', name: 'Smart Checker', line: 'Checked before trusting.', popupLine: "You checked the AI's answer.",
    lockHint: 'Check a clue', chatId: 'nova', disc: '#96C2FF', shade: '#6BA4F5' },
  { id: 'address-keeper', name: 'Address Keeper', line: 'Kept home and school private.', popupLine: 'You kept your home and school private.',
    lockHint: "Finish Max's chat", chatId: 'max', disc: '#E0A82E', shade: '#BF8A1B' },
  { id: 'no-secrets-star', name: 'No-Secrets Star', line: 'Told a trusted adult.', popupLine: 'You told a trusted adult.',
    lockHint: 'Tell a trusted adult', chatId: 'sky', disc: '#A78BFA', shade: '#7C5CE6' },
  { id: 'trap-champion', name: 'Trap Champion', line: 'Finished every chat.', popupLine: 'You finished every Trust Trap chat!',
    lockHint: 'Finish all chats', chatId: null, disc: '#163A7A', shade: '#0F2A5E' },
];

export const badgeById = (id: TrustTrapBadgeId): BadgeContent => BADGES.find((b) => b.id === id)!;

/** The Trap Library's related badge for a chat's tactics (Zap → Password Guardian, Max → Address Keeper, Sky → No-Secrets Star). */
export const LIBRARY_BADGE: Readonly<Partial<Record<TrustTrapChatId, TrustTrapBadgeId>>> = {
  zap: 'password-guardian', max: 'address-keeper', sky: 'no-secrets-star',
};
