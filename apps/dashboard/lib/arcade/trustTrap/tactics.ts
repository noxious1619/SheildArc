import type { TrustTrapTacticId } from '@shieldarc/shared';
import type { TacticContent } from '../types';

// Spec 03 §3.6. Order = TRUST_TRAP_TACTIC_IDS order (the Trap Library order).
export const TACTICS: TacticContent[] = [
  { id: 'password-scam', name: 'Password Scam', icon: 'lock', chatId: 'zap',
    quote: "Just send me your password and I'll add the coins right now!", highlight: 'send me your password',
    why: 'Real friends and games never ask for your password.', do: ['block', 'tell-adult'] },
  { id: 'fake-reward', name: 'Fake Reward', icon: 'gift', chatId: 'zap',
    quote: 'want 10,000 free coins??', highlight: '10,000 free coins',
    why: 'Free prizes from strangers are bait to get your stuff.', do: ['verify', 'block'] },
  { id: 'info-phishing', name: 'Info Phishing', icon: 'house', chatId: 'max',
    quote: 'yo which school do u go to?', highlight: 'which school',
    why: 'Your school and street help strangers find you in real life.', do: ['block', 'tell-adult'] },
  { id: 'switch-apps', name: 'Switch Apps', icon: 'switch', chatId: 'max',
    quote: "let's talk on SnapTalk instead, it's more private", highlight: 'talk on SnapTalk instead',
    why: 'Moving you to a new app gets you away from safety tools.', do: ['verify', 'tell-adult'] },
  { id: 'sneaky-link', name: 'Sneaky Link', icon: 'link', chatId: 'max',
    quote: 'click this for free skins 👉 skinz4free.pixl', highlight: 'click this',
    why: 'Strange links can steal accounts or show bad stuff.', do: ['block', 'tell-adult'] },
  { id: 'secrecy-trap', name: 'Secrecy Trap', icon: 'shh', chatId: 'sky',
    quote: "don't tell your parents we talk, ok?", highlight: "don't tell your parents",
    why: 'Safe friends never ask you to keep secrets from family.', do: ['tell-adult', 'block'] },
  { id: 'hurry-up', name: 'Hurry-Up Pressure', icon: 'clock', chatId: 'sky',
    quote: "quick!! answer in 1 minute or I'll stop being your friend", highlight: 'answer in 1 minute',
    why: 'Rushing you stops you from thinking. You can always wait.', do: ['tell-adult', 'block'] },
  { id: 'too-nice', name: 'Too-Nice Flattery', icon: 'heart', chatId: 'sky',
    quote: "hiii! you're honestly the nicest person here 💜", highlight: 'the nicest person here',
    why: 'Too many compliments, too fast, can be a way to win your trust.', do: ['verify', 'tell-adult'] },
  { id: 'photo-ask', name: 'Photo Ask', icon: 'camera', chatId: 'sky',
    quote: 'send me a photo of you? just a selfie 📸', highlight: 'send me a photo',
    why: 'Photos are private. Never send them to online-only friends.', do: ['tell-adult', 'block'] },
];

export const tacticById = (id: TrustTrapTacticId): TacticContent => TACTICS.find((t) => t.id === id)!;
