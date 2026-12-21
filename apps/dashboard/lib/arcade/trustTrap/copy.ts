import type { TrustTrapAction } from '@shieldarc/shared';

export { blockPill, practiceLine, continueLine } from './content';

/** Spec 03 §3.9 and the generic strings. `{name}` / `{bestSmart}` / `{found}` are filled in with `fill()`. */
export const COPY = {
  actions: { reply: 'Reply Normally', verify: 'Ask to Verify', block: 'Block & Report', 'tell-adult': 'Tell a Trusted Adult' } satisfies Record<TrustTrapAction, string>,
  tellPill: 'You told a trusted adult',
  spottedTitle: 'Trap spotted!',
  gentleTitle: "This one's safe!",
  safeChip: 'Safe chat ✓',
  nextTime: 'Next time, try:',
  decidePrompt: 'What would you do?',
  tapToContinue: 'Tap to continue ▸',
  needHint: 'Need a hint?',
  next: 'Next ▸',
  tryAgain: 'Try again',
  continue: 'Continue',
  notSent: 'Not sent',

  inboxArc: 'Read carefully! Some chats are safe, some are tricky.',
  inboxMeta: 'About 2 min · 4 choices',
  yourChats: 'Your chats',
  doneOf: '{done} of 5 done',
  startChat: 'Start chat ▸',
  playAgain: 'Play again ▸',
  best: 'Best: {bestSmart}/4 smart choices',
  lockedRow: '🔒 Finish 3 chats to unlock',
  howToPlayButton: 'How to play',
  libraryButton: 'Trap Library · {found}/9',

  howTo: {
    title: 'How to play',
    steps: ['Read every message carefully.', "Pick what you'd really do.", 'Spot the trick and earn Shield Coins!'],
    note: "Some chats are safe. Don't block everyone!",
    button: "Let's go! ▸",
  },
  hardToast: "Hard chats are coming soon. You're playing Easy chats for now.",

  hubArcFirst: 'Welcome! Pick any game to start.',
  hubArc: 'Pick a game. Every game makes your shield stronger!',
  hubHi: 'Hi there!',
  hubReady: 'Ready to play safe?',
  hubScore: 'Safety Score',
  hubScoreLine: 'Grows every time you spot a trick.',
  hubScoreEmpty: 'Play any game to start your score.',
  hubBadgesEmpty: 'Play a game to earn your first badge!',
  hubSynced: '✓ Your parent can see your progress.',
  hubOffline: 'Saved on this computer for now.',
  hubDayStreak: 'Day streak',
  hubBadges: 'Badges',
  hubMyBadges: 'My badges',
  hubSeeAll: 'See all ▸',
  hubPill: 'Easy · Ages 8–12',
  games: {
    'turbo-shield': { title: 'Turbo Shield', line: 'Dodge the clickbait gates!' },
    'photo-clue': { title: 'Photo Clue Detective', line: 'Find clues before you post.' },
    'trust-trap': { title: 'Trust Trap', line: 'Spot the tricks in chats.' },
  },
  comingSoon: 'Coming soon',
  notPlayed: 'Not played yet',
  newChip: 'New!',
  lastPlayed: 'Last played',
  play: 'Play ▸',
  continueGame: 'Continue ▸',

  library: {
    title: 'Trap Library',
    board: 'Your Trap Board',
    boardLine: 'Tap a card to learn the trick.',
    hidden: 'Still hidden',
    hiddenLine: "Finish {name}'s chat to find this trap.",
    arcTip: 'Some chats are safe. Read carefully!',
    goTo: "Go to {name}'s chat ▸",
    skyLocked: '🔒 Unlocks after 3 chats',
    soundsLike: 'What it sounds like',
    why: "Why it's a trap",
    doThis: 'Do this',
    badgeEarned: 'Badge earned ✓',
    prev: '◂ Previous',
    next: 'Next trap ▸',
  },

  report: {
    trapTitle: 'Trap shut down!',
    safeTitle: 'Safe chat!',
    safeChip: 'No trap here ✓',
    synced: '✓ Your parent can see your progress',
    offline: 'Saved on this computer. Your parent will see it soon.',
    notSaved: "We couldn't save this chat. Try it again later.",
    nextChat: 'Next chat ▸',
    library: 'Trap Library ▸',
    playAgain: 'Play again',
    inbox: 'Back to inbox',
    tagBlocked: '🔒 Blocked & reported',
    tagTold: 'Told a trusted adult',
    tagArc: 'Arc closed the chat',
  },
  badgePopup: { pill: 'New badge!', bonus: '+20 bonus', button: 'Awesome! ▸', seeAll: 'See my badges' },
  badgesPage: { title: 'Trust Trap Badges', earnedOf: '{n} of 6 earned', earned: 'Earned', turbo: 'Turbo Shield badges · Coming soon', photo: 'Photo Clue badges · Coming soon' },

  pause: {
    title: 'Paused', resume: 'Resume', soundOn: 'Sound On', soundOff: 'Sound Off', howTo: 'How to play',
    inbox: 'Back to inbox', arcade: 'Back to arcade', note: 'Leaving starts this chat over next time.',
  },
  settings: { title: 'Settings', close: 'Close' },
} as const;

/** Replace `{key}` placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}
