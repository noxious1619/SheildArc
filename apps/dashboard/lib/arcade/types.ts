import type { TrustTrapAction, TrustTrapBadgeId, TrustTrapChatId, TrustTrapTacticId } from '@shieldarc/shared';

export type CharacterId = TrustTrapChatId | 'arc';
export type Expression = 'happy' | 'talking' | 'neutral' | 'sly' | 'worried' | 'surprised';
export type ArcExpression = 'happy' | 'tip' | 'thinking' | 'watch-out';
export type ArcPose = 'stand' | 'wave' | 'point' | 'cheer' | 'thumbs' | 'sign';
/** prop = signature prop (Zap gamepad, Riya console, Nova pencil, Max skateboard, Sky phone + "shh"). */
export type Pose = 'stand' | 'wave' | 'prop';
export type BackdropId = 'corridor' | 'gaming-corner' | 'study-desk' | 'skate-park' | 'bedroom-night' | 'library-nook' | 'arcade-room';

export interface Line { from: 'npc' | 'me'; text: string; expression?: Expression }
/** `reply` is required for the 'reply' and 'verify' options. */
export interface OptionContent { reply?: string; feedback: string }
export interface DecisionContent {
  hint: string;
  /** Required in trap chats; a substring of the beat's last npc line. */
  highlight?: string;
  /** Safe chats only. */
  missTitle?: string;
  options: Record<TrustTrapAction, OptionContent>;
}
/** The last line is always npc. */
export interface BeatContent { lines: Line[]; decision: DecisionContent }
export interface ChatContent {
  id: TrustTrapChatId; name: string; app: string; safe: boolean;
  preview: string; backdrop: BackdropId;
  /** Name-tag colour. */
  accent: string;
  beats: [BeatContent, BeatContent, BeatContent, BeatContent];
  outro: Line[];
  reportSubtitle: string;
}
export interface TacticContent {
  id: TrustTrapTacticId; name: string; icon: IconName; chatId: TrustTrapChatId;
  quote: string; highlight: string; why: string; do: [TrustTrapAction, TrustTrapAction];
}
export interface BadgeContent {
  id: TrustTrapBadgeId; name: string; line: string; popupLine: string; lockHint: string;
  chatId: TrustTrapChatId | null; disc: string; shade: string;
}
export type IconName = 'shield' | 'shield-check' | 'coin' | 'sound-on' | 'sound-off' | 'gear' | 'pause' | 'arrow-left' | 'chevron-left' | 'chevron-right'
  | 'chat' | 'question' | 'shield-outline' | 'adult' | 'lock' | 'check' | 'book' | 'sparkle' | 'star' | 'trophy' | 'retry' | 'close'
  | 'magnifier' | 'gift' | 'house' | 'link' | 'switch' | 'clock' | 'heart' | 'camera' | 'shh' | 'smile' | 'info' | 'moon' | 'arrow-up-right';
