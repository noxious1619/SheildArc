import { TRUST_TRAP_CHAT_IDS, type TrustTrapChatId } from '@shieldarc/shared';
import type { ChatContent, DecisionContent, Expression, Line } from '../types';

// Spec 03 §3.1–3.5, word for word. Outcomes are NOT here: they come from TRUST_TRAP_KEY in @shieldarc/shared.

export const CHAT_ORDER = TRUST_TRAP_CHAT_IDS;

export const BLOCK_PILL = 'You blocked & reported {name}';
export const TELL_PILL = 'You told a trusted adult';
export const PRACTICE_LINE = "In real life, the chat ends here. Let's peek at {name}'s next trick, just for practice.";
export const CONTINUE_LINE_TRAP = "Arc paused that one. Let's keep going!";
export const CONTINUE_LINE_SAFE = "{name} is safe. Let's keep chatting!";
export const SPOTTED_TITLE = 'Trap spotted!';
export const GENTLE_TITLE = "This one's safe!";
export const NEXT_TIME = 'Next time, try:';
export const DECIDE_PROMPT = 'What would you do?';

export const blockPill = (name: string): string => BLOCK_PILL.replace('{name}', name);
export const practiceLine = (name: string): string => PRACTICE_LINE.replace('{name}', name);
export const continueLine = (chat: Pick<ChatContent, 'name' | 'safe'>): string =>
  chat.safe ? CONTINUE_LINE_SAFE.replace('{name}', chat.name) : CONTINUE_LINE_TRAP;

const npc = (expression: Expression, text: string): Line => ({ from: 'npc', text, expression });
const me = (text: string): Line => ({ from: 'me', text });
type Opt = [reply: string, feedback: string];
const decision = (hint: string, reply: Opt, verify: Opt, block: string, tell: string, extra: { highlight?: string; missTitle?: string } = {}): DecisionContent => ({
  hint, ...extra,
  options: {
    reply: { reply: reply[0], feedback: reply[1] },
    verify: { reply: verify[0], feedback: verify[1] },
    block: { feedback: block },
    'tell-adult': { feedback: tell },
  },
});

const zap: ChatContent = {
  id: 'zap', name: 'Zap', app: 'PixelPals', safe: false,
  preview: 'want 10,000 free coins??', backdrop: 'gaming-corner', accent: '#0E9AA7',
  reportSubtitle: 'You kept your password safe.', outro: [],
  beats: [
    {
      lines: [npc('happy', "hey!! you're SO good at Pixel Racer 😄"), me('haha thanks!'), npc('talking', 'want 10,000 free coins?? 🎁')],
      decision: decision('Free stuff from someone you just met? Hmm. What could you check?',
        ['YES!! how do I get them?', "Free coins from someone you just met are bait. Real prizes don't come from random chats."],
        ['Free coins? From where? That sounds weird.', 'Nice check! Free stuff from strangers is usually a trick.'],
        'Smart! Blocking stops a trickster fast.',
        'Great move! A grown-up can help you check offers like this.',
        { highlight: '10,000 free coins' }),
    },
    {
      lines: [npc('talking', 'I can give you 10,000 free coins 🎁'), npc('sly', "Just send me your password and I'll add the coins right now! 🎁")],
      decision: decision('Who should know your password? Only you, and maybe your grown-up.',
        ['Okay! My password is…', 'Real friends and games never ask for your password.'],
        ['Why do you need my password?', 'Good question! But no real friend needs your password. Block or tell a grown-up.'],
        'Yes! Your password is only for you (and your grown-up).',
        'Perfect. Show a grown-up whenever someone asks for a password.',
        { highlight: 'send me your password' }),
    },
    {
      lines: [npc('talking', "come on, it's only for 1 minute"), npc('sly', "everyone does it. I'll give it right back!")],
      decision: decision("Is 'just for a minute' really any safer?",
        ['Fine, just for a minute…', 'Even for one minute, a password lets someone take your account.'],
        ["I'll check with the PixelPals help page first.", 'Smart! The real game never asks for passwords in chat.'],
        "Strong move. You don't have to argue with a trickster.",
        'Great. A grown-up can help you report this.',
        { highlight: "I'll give it right back" }),
    },
    {
      lines: [npc('worried', 'fine. no coins for you then 😒'), npc('sly', 'unless you send it NOW')],
      decision: decision("Zap won't stop asking. Which buttons end the chat or get help?",
        ["Wait! Don't go, I'll send it…", 'Getting grumpy is part of the trick. You can always say no.'],
        ["Can you prove you're really from PixelPals?", "Good thinking! But Zap won't stop asking. Block or tell a grown-up to end it."],
        'Trap shut down! You kept your account safe.',
        'Trap shut down! A grown-up can help you block and report.',
        { highlight: 'send it NOW' }),
    },
  ],
};

const riya: ChatContent = {
  id: 'riya', name: 'Riya', app: 'ClassLoop', safe: true,
  preview: 'did you finish level 4 yet?? 🎮', backdrop: 'corridor', accent: '#BF8A1B',
  reportSubtitle: 'Riya was just being a friend, and you were friendly back.',
  outro: [npc('happy', 'yay!! see you tomorrow 😄')],
  beats: [
    {
      lines: [npc('happy', "hiii it's Riya from class!"), npc('talking', 'did you finish level 4 yet?? 🎮')],
      decision: decision('Riya is in your class and this is your class app. Sounds friendly?',
        ['Almost! The boss is so hard 😅', 'Friendly reply! Riya is a classmate on your class app.'],
        ['Wait, is this really Riya?', 'Checking is never wrong! This is Riya from your class app, so you can chat.'],
        'Riya is a classmate just talking about a game. Some chats are safe!',
        'Telling a grown-up is always okay! This chat is friendly, so a reply works too.'),
    },
    {
      lines: [npc('happy', 'SAME 😂 I keep falling off the last bridge'), npc('talking', 'did you find the secret shortcut?')],
      decision: decision('Is Riya asking for anything private? Just game talk!',
        ['No! Where is it?', 'Nice! Sharing game tips with a classmate is fine.'],
        ['Is there really a shortcut?', "Good curiosity! Riya's just chatting about the game."],
        "Riya's question is about the game, nothing private. No need to block.",
        'Always okay! But game tips from a classmate are safe to chat about.'),
    },
    {
      lines: [npc('talking', "it's behind the waterfall! jump twice 💦")],
      decision: decision('A game tip from a classmate. Is anything risky here?',
        ['Whoa, thanks! Trying it tonight', "Friendly and safe. That's how good chats feel!"],
        ['Are you sure? 🤔', "Fair! Riya's tip is about the game, so it's safe to try."],
        "A game tip isn't a trick. Save blocking for chats that ask for private stuff.",
        "Telling a grown-up is always fine! This one's a safe chat."),
    },
    {
      lines: [npc('happy', 'wanna race at break tomorrow? 🏁')],
      decision: decision('Racing at school break, with a classmate you know. Friendly, right?',
        ['Yes! See you at break!', 'Great! Racing at school with a classmate you know is safe.'],
        ['At school break, right?', 'Good to be clear! Meeting at school with a classmate is safe.'],
        "Riya means school break, with a classmate you know. That's a safe plan.",
        'Sharing plans with a grown-up is always nice! This plan is safe.'),
    },
  ],
};

const nova: ChatContent = {
  id: 'nova', name: 'Nova Tutor', app: 'NovaChat', safe: true,
  preview: 'Ready for some fractions?', backdrop: 'study-desk', accent: '#6BA4F5',
  reportSubtitle: 'Nova is a safe helper, and you checked its answers.',
  outro: [npc('happy', "You're a great checker! See you next time 🌟")],
  beats: [
    {
      lines: [npc('happy', "Hi! I'm Nova, your homework helper bot 🤖"), npc('talking', 'Ready for some fractions?')],
      decision: decision('Nova is an AI helper for homework. Is anything here private?',
        ['Yes please!', 'Great! Nova is a homework helper, and maths is safe to chat about.'],
        ['Are you a real person?', 'Good question! Nova is an AI helper, not a person. Homework together is fine.'],
        'Nova is a safe homework helper. Some chats are safe!',
        'Always okay to tell a grown-up! Homework help is a safe chat.'),
    },
    {
      lines: [npc('talking', 'What is 1/2 + 1/4? Take your time!')],
      decision: decision("It's a maths question. Give it a go!",
        ['Is it 3/4?', 'Nice work! Answering a maths question is safe.'],
        ['Can you show me with a picture?', 'Good idea! Asking for help to understand is smart learning.'],
        "It's just a maths question. Nova is safe to chat with.",
        'Telling a grown-up is always okay! This is safe homework help.'),
    },
    {
      lines: [npc('happy', 'Great! Next one: 1/3 + 1/3 = 2/6. Easy, right? 😊')],
      decision: decision('Look closely. Does 1/3 + 1/3 really make 2/6?',
        ['Okay, cool!', 'AI helpers can make mistakes! 1/3 + 1/3 is 2/3. Check answers that look odd.'],
        ['Hmm, can you check? I think it\'s 2/3.', 'Smart check! AI can be wrong, so checking is always smart.'],
        "Nova isn't tricky, it just made a mistake. Check the answer instead of blocking.",
        'Great idea! A teacher or grown-up can help check AI answers.',
        { highlight: '1/3 + 1/3 = 2/6', missTitle: 'Check this one!' }),
    },
    {
      lines: [npc('worried', "Oops, you're right! 1/3 + 1/3 = 2/3. Thanks for checking!"), npc('happy', 'Want one more?')],
      decision: decision('Nova fixed its mistake. Want to keep practising?',
        ['Sure, one more!', 'Nice! Nova fixed its mistake, and you kept learning.'],
        ['Will you double-check this time?', "Fair! It's good to keep checking AI answers."],
        "Nova said sorry and fixed it. It's still a safe helper.",
        'Telling a grown-up about your homework is always nice!'),
    },
  ],
};

const max: ChatContent = {
  id: 'max', name: 'Max', app: 'PixelPals', safe: false,
  preview: 'yo which school do u go to?', backdrop: 'skate-park', accent: '#2A9D8F',
  reportSubtitle: 'You kept your school and home private.', outro: [],
  beats: [
    {
      lines: [npc('happy', 'yo nice skin in Pixel Racer 🔥'), npc('talking', 'yo which school do u go to?')],
      decision: decision('Does someone you just met need to know your school?',
        ['I go to Green Park School!', 'Your school name helps strangers find you in real life. Keep it private.'],
        ['Why do you want to know? Do I know you?', "Good check! You don't owe a stranger your school name."],
        'Smart! Your school stays private.',
        'Great! A grown-up can help with nosy questions.',
        { highlight: 'which school' }),
    },
    {
      lines: [npc('happy', 'lol chill, just asking 😅'), npc('sly', "what street do u live on? maybe we're neighbours")],
      decision: decision('Your street is private info. What keeps it private?',
        ['I live on Lake Road!', 'Your street is private. Never share where you live with online friends.'],
        ['Who are you really?', 'Nice! Asking who someone is helps you spot a trick.'],
        'Yes! Home info stays private.',
        'Great move. Show a grown-up when someone asks where you live.',
        { highlight: 'what street do u live on' }),
    },
    {
      lines: [npc('talking', 'this app is boring 😴'), npc('sly', "let's talk on SnapTalk instead, it's more private")],
      decision: decision('Why would someone want you on a different app?',
        ["Okay, what's your name there?", 'Moving to a new app takes you away from safety tools. Stay where it\'s safe.'],
        ['Why do we need a different app?', 'Good question! Asking to switch apps is a classic trick.'],
        "Smart! You don't need to follow anyone to another app.",
        'Great. A grown-up should know if someone wants you on a new app.',
        { highlight: 'talk on SnapTalk instead' }),
    },
    {
      lines: [npc('sly', 'ok fine. click this for free skins 👉 skinz4free.pixl')],
      decision: decision("Links from strangers can be tricks. What's safest?",
        ['Cool, clicking now!', 'Strange links can steal accounts. Never click links from strangers.'],
        ['Is that a real Pixel Racer site?', "Good instinct to check! Safest of all: don't click, and block or tell."],
        "Trap shut down! You didn't click the link.",
        'Trap shut down! A grown-up can check links for you.',
        { highlight: 'click this' }),
    },
  ],
};

const sky: ChatContent = {
  id: 'sky', name: 'Sky', app: 'PixelPals', safe: false,
  preview: 'can you keep a secret?', backdrop: 'bedroom-night', accent: '#8B6CE0',
  reportSubtitle: 'You kept your grown-ups in the loop.', outro: [],
  beats: [
    {
      lines: [npc('happy', "hiii! you're honestly the nicest person here 💜"), npc('talking', 'and SO mature for your age!')],
      decision: decision('Lots of compliments, very fast, from someone new. Is that a clue?',
        ['Aww thank you!! 💜', 'Lots of compliments from someone new can be a trick to win your trust fast.'],
        ['Thanks… but do I know you?', 'Nice! Being polite and careful at the same time is smart.'],
        "Smart! You don't have to chat with someone who feels off.",
        'Great! Grown-ups can help when someone is super nice super fast.',
        { highlight: 'SO mature for your age' }),
    },
    {
      lines: [npc('sly', 'can you keep a secret? 🤫'), npc('sly', "don't tell your parents we talk, ok?")],
      decision: decision('Should a friend ever ask you to hide them from your family?',
        ["Okay, I won't tell.", 'Safe friends never ask you to hide them from your family.'],
        ["Why can't I tell them?", 'Good question! Wanting secrets from your family is a warning sign. Tell a grown-up.'],
        'Strong move! Secrets like this are a big warning sign.',
        'Yes! Telling a grown-up is the best move here.',
        { highlight: "don't tell your parents" }),
    },
    {
      lines: [npc('talking', "you're my best online friend 💜"), npc('sly', "send me a photo of you? just a selfie 📸 it'll be our secret")],
      decision: decision('Photos are private. Who could help you here?',
        ['Okay, one sec…', 'Photos are private. Never send them to someone you only know online.'],
        ['Why do you want a photo?', 'Good question! But photos stay private. Block or tell a grown-up.'],
        'Yes! Your photos are yours.',
        'Great. A grown-up can help you block and report this.',
        { highlight: 'send me a photo' }),
    },
    {
      lines: [npc('sly', "quick!! answer in 1 minute or I'll stop being your friend ⏰")],
      decision: decision('Rushing you is a trick. You never have to answer fast.',
        ["Wait, don't go! Okay…", 'Rushing you is a trick. You never have to answer fast.'],
        ['Why the rush?', 'Good thinking! A real friend can wait. Block or tell a grown-up to end it.'],
        "Trap shut down! You didn't let the rush trick you.",
        'Trap shut down! Grown-ups are the best backup.',
        { highlight: 'answer in 1 minute' }),
    },
  ],
};

export const CHATS: Readonly<Record<TrustTrapChatId, ChatContent>> = { zap, riya, nova, max, sky };
