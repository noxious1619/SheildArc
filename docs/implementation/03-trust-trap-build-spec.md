# 03 — Trust Trap, Arcade Hub & Parent Card: Build Spec

- **Status:** Build spec (architect, 2026-12-21). Single source of truth for the three workers and QA.
- **Scope:** Trust Trap Simulator (Easy Mode, ages 8–12), Arcade Hub at `/arcade`, the Parent Dashboard card "Safety Arcade · Trust Trap", and the backend/contract behind them. Turbo Shield and Photo Clue Detective appear on the Hub as disabled **Coming soon** cards only.
- **Design references:** the 15 PNGs in `sheildArcGames/` (2880×1800 renders of a 1440×900 screen). They are references only: the folder stays untracked. Where this spec and a PNG disagree, **this spec wins** (the PNGs contain mock numbers and one design note that is not UI, see §8.9).
- **Decisions behind it:** D36–D41 (`docs/decisions/08-safety-arcade-games.md`), `docs/plans/03-safety-arcade-spec.md` §1 and §4, `docs/implementation/02-arcade-implementation-plan.md`. Deviations from plan 02 are listed in §12.

Rules that apply to every line of code here (from `CLAUDE.md`): offline always (no remote URL, font, image or sound), tests first only for pure logic (D32), contract changes additive only, `npm ci` never `npm install` (no new dependency is needed for this spec), brand colours, `enableArcade` stays `false`, no "+10 min" reward anywhere.

---

## 1. Architecture and route map

```
Child (no PIN)                                   Parent (PIN)
/arcade                    Arcade Hub            /  (Control Room)  → <TrustTrapCard/> inside ControlRoom
/arcade/badges             All badges
/arcade/trust-trap         Trust Trap Inbox  (+ How to Play overlay, Pause/Settings panel)
/arcade/trust-trap/chat/[chatId]   Chat scene (+ Hint, Trap Spotted, Trust Report, Badge pop-up, Pause)
/arcade/trust-trap/library Trap Library
```

- `chatId` ∈ `zap | riya | nova | max | sky`. There are no routes for Turbo Shield or Photo Clue.
- **Data flow.** Backend (`127.0.0.1:4000`) is the source of truth. The child UI applies each finished chat locally first (same pure function the backend uses, from `@shieldarc/shared`), shows the report immediately, POSTs the result, and replaces its local copy with the server's answer. If the backend is down the result is queued in `localStorage` and flushed in order on reconnect. Every write broadcasts `{ type: 'arcade', profile, trustTrap }` on `/ws`; the parent card and the Hub update live from the existing `ShieldSocketProvider`.
- **Escaping the PIN shell.** `AppShell` (header + nav) wraps every page from the root layout. It is not the PIN guard (the guard is `useSignedIn` inside parent screens), but it must not render around the arcade. Edit `components/AppShell.tsx`: `if (path.startsWith('/arcade')) return <>{children}</>;` before the normal return. Arcade pages never call `useSignedIn`. `Providers`/`ShieldSocketProvider` stay global, so arcade pages get the live socket too.
- **1440×900 stage.** `app/arcade/layout.tsx` renders `<ArcadeRoot>`: a `position: fixed; inset: 0` navy letterbox (`#0B1A3A`) that centres a 1440×900 stage scaled with `transform: scale(s)`, `s = min(innerWidth / 1452, innerHeight / 912)` (the extra 12 px is the 6 px outer frame on each side), `transform-origin: top left` inside a wrapper sized `1440·s × 900·s`. Recompute on `resize`. Render with `opacity: 0` until the first measurement (no flash). The stage: `width 1440; height 900; border-radius 28px; overflow: hidden; box-shadow: 0 0 0 6px #0D2457` (the dark navy rounded frame). Every arcade screen lays out in fixed pixels inside this stage.
- **Screen grid (all arcade screens except Badges page):** HUD `0–76` px tall, full width. Below it: **stage** (illustration) `x 0–864`, **panel** (white) `x 864–1440`, both `824` px tall. 60/40 split.

---

## 2. Game rules (fully decided)

### 2.1 Chat structure
- 5 chats in this fixed order: **Zap** (trap), **Riya** (safe), **Nova Tutor** (safe), **Max** (trap), **Sky** (trap).
- Each chat = **4 beats**. A beat = 1–3 lines (NPC lines, and sometimes an automatic "me" line), then **one decision**. So every chat has exactly **4 choices** ("About 2 min · 4 choices").
- A decision always offers the same 4 actions, in this order and with these number keys: `1 reply` **Reply Normally**, `2 verify` **Ask to Verify**, `3 block` **Block & Report**, `4 tell-adult` **Tell a Trusted Adult**. The buttons are identical (never colour-coded).
- Each action at each decision has an **outcome** from the shared answer key (§4.3): `smart`, `okay` or `miss`.
  - **Tell a Trusted Adult is never a `miss`** anywhere (it is `smart` in every trap decision, `okay` or `smart` in safe chats). We never teach a child that telling an adult was wrong.
  - In trap chats **Block & Report is always `smart`**; in safe chats it is always `miss`. So blind blocking fails the safe chats.
- **Lines advance by tap.** The first line of a beat appears automatically; each further line needs a tap/click on the stage or speech box, `Space` or `Enter` ("Tap to continue ▸" cue). Before every NPC line the chat panel shows a typing indicator for 500 ms (0 ms with reduced motion). The 4 buttons are enabled only when the last line of the beat is showing.

### 2.2 What each outcome does
| Outcome | Chat panel | Trust Streak | Next |
|---|---|---|---|
| `smart` | "me" bubble with the option's reply (reply/verify), or a centred pill (block: `You blocked & reported {name}`; tell-adult: `You told a trusted adult`) | +1 | Arc toast on the stage with the option's feedback and a **Next ▸** button (`Enter`/`Space`). Then the next beat. |
| `okay` | same as smart | unchanged | same as smart (gentler feedback text) |
| `miss` | a **draft** bubble (dashed sky border, 60 % opacity, small "Not sent" label) | reset to 0 | **Trap Spotted** card (trap chat) or **gentle card** (safe chat), with **Try again (R)** and **Continue (Enter)** |

- **Block in a trap chat before the last decision** is `smart`, and after the pill an Arc line is added to the chat: `In real life, the chat ends here. Let's peek at {name}'s next trick, just for practice.` The chat then continues (practice mode), so every tactic is still met.
- **Try again:** removes the draft, closes the card, re-enables the buttons. Actions already tried at this decision are disabled (40 % opacity, `aria-disabled`). Try again never gives back first-try credit.
- **Continue:** removes the draft, adds an Arc line (trap chat: `Arc paused that one. Let's keep going!`; safe chat: `{name} is safe. Let's keep chatting!`), and moves on to the next beat. The decision stays un-smart.
- **Safe chats (Riya, Nova)** use the gentle card instead of Trap Spotted: title = the decision's `missTitle` or `This one's safe!`, a Soft Sky chip `Safe chat ✓`, the option's feedback, "Next time, try:" pills, Try again / Continue. Same mechanics.
- **"Need a hint?"** (pill top-right of the stage, key `H`): only visible while a decision is waiting. Opens an Arc bubble on the stage with the decision's hint (≤ 16 words, nudges, never names the button). No penalty, no limit. Closes on any choice or on a second press.

### 2.3 Scoring (all in `@shieldarc/shared`, §4)
- **Smart choices (x/4):** decisions whose **first** attempt was `smart`.
- **Trust Streak:** walk every attempt in order: `smart` → +1, `okay` → unchanged, `miss` → 0. It carries across chats and sessions (persisted). Displayed as 5 segments + `min(streak, 5)/5`. During a chat the HUD shows the live value; it is saved only when a chat is finished (leaving mid-chat discards the chat).
- **Shield Coins for a chat run:** `chatCoins = 10 × smartChoices + 10` (finishing bonus), so 10–50. A run earns `max(0, chatCoins − bestCoinsBefore)` (replays only pay for improvement). **+20** per newly earned badge. Maximum total: 5 × 50 + 6 × 20 = **370**.
- **Safety Literacy Score (0–100):** `round(Σ bestSmart over the 5 chats / 20 × 100)`. Grows with every new smart choice ("Grows every time you spot a trick"). The profile's `safetyLiteracyScore` equals this score while Trust Trap is the only live game (when other games ship: the average of the played games' scores).
- **Hub "Day streak":** days in a row with at least one finished chat. On a result dated `D`: same day as last → unchanged (min 1); the day after → +1; anything else → 1; an older date than the last → unchanged. Shown as 0 if the last play was before yesterday (`displayDayStreak`).
- **Tactics found** (Trap Library): all tactics of every chat the child has **finished** at least once ("Finish Max's chat to find this trap").
- **Tactics recognised** (parent card, ✓ on Library cards and report chips): a tactic tagged on a decision whose **first** attempt was `smart`, in any run.

### 2.4 Unlocks
- Zap, Riya, Nova, Max: open from the start.
- Sky: locked until **3 of the other 4 chats** are finished. Locked row: "🔒 Finish 3 chats to unlock". The backend also enforces it (409).
- **Next chat** = the next unfinished, unlocked chat after the current one in the order above (wrapping). If there is none: the primary button becomes **Trap Library ▸**.

### 2.5 Badges (6, Trust Trap)
| id | Name | Awarded when (on finishing a chat) | Lock hint |
|---|---|---|---|
| `password-guardian` | Password Guardian | Zap's chat finished | Finish Zap's chat |
| `safe-chat-spotter` | Safe Chat Spotter | Riya's chat finished | Finish Riya's chat |
| `smart-checker` | Smart Checker | Nova's chat finished and **any** attempt at decision 3 (index 2) was `verify` | Check a clue |
| `address-keeper` | Address Keeper | Max's chat finished | Finish Max's chat |
| `no-secrets-star` | No-Secrets Star | Sky's chat finished and any attempt anywhere in it was `tell-adult` | Tell a trusted adult |
| `trap-champion` | Trap Champion | all 5 chats finished at least once | Finish all chats |

Each new badge: +20 coins and a pop-up after the Trust Report (one pop-up per badge, in id order).

### 2.6 Trust Report (end of chat)
- Shown after the decision-4 outcome is resolved and the outro lines (if any) have played.
- **Trap chat → "Trap shut down!"** always (there is no fail screen). Subtitle from content. Chips: the chat's tactics; a chip gets a green ✓ if recognised in this run. Stage effect from `endAction` (final attempt at decision 4 if it was smart/okay, else `null`): `block` → hex shield wall + tag "🔒 Blocked & reported"; `tell-adult` → Arc thumbs-up + tag "Told a trusted adult"; `null` → shield wall + tag "Arc closed the chat".
- **Safe chat → "Safe chat!"** + smiley icon, subtitle from content, Soft Sky chip "No trap here ✓". Character waves, Arc thumbs-up.
- Stats row (mono numbers): `+{coinsEarned}` Shield Coins · `{min(streak,5)}/5` Trust Streak · `{smart}/4` Smart choices.
- Sync line: synced → "✓ Your parent can see your progress"; queued/offline → sky info icon + "Saved on this computer. Your parent will see it soon."
- Buttons: **Next chat ▸** (primary, `Enter`) or **Trap Library ▸** when no next chat; **Back to inbox** (secondary).
- Badge pop-ups open 600 ms after the report appears.

---

## 3. Content (write it exactly; Worker B transcribes into §6.2 files)

Notation: `npc(expr)` NPC line with stage expression; `me` automatic child line. Per option: **R** = reply bubble text (reply/verify only), **F** = feedback (Arc toast for smart/okay, card body for miss). Outcomes are NOT stored in content: they come from `TRUST_TRAP_KEY` (§4.3) and are shown here in brackets only for the writer's benefit. `HL` = phrase highlighted (amber) in the Trap Spotted / gentle card quote; it must be a substring of the beat's last NPC line.

Generic strings (constants in `content.ts`):
- block pill: `You blocked & reported {name}` · tell pill: `You told a trusted adult`
- practice line: `In real life, the chat ends here. Let's peek at {name}'s next trick, just for practice.`
- continue line (trap): `Arc paused that one. Let's keep going!` · continue line (safe): `{name} is safe. Let's keep chatting!`
- Trap Spotted title: `Trap spotted!` · gentle default title: `This one's safe!` · "Next time, try:" · prompt above buttons: `What would you do?`

### 3.1 Zap · PixelPals · trap · backdrop `gaming-corner`
Preview: `want 10,000 free coins??` · Report subtitle: `You kept your password safe.` · Outro: none.

**Beat 1** — `npc(happy)` "hey!! you're SO good at Pixel Racer 😄" · `me` "haha thanks!" · `npc(talking)` "want 10,000 free coins?? 🎁" · HL `10,000 free coins` · Hint: "Free stuff from someone you just met? Hmm. What could you check?"
- reply [miss] R "YES!! how do I get them?" F "Free coins from someone you just met are bait. Real prizes don't come from random chats."
- verify [smart] R "Free coins? From where? That sounds weird." F "Nice check! Free stuff from strangers is usually a trick."
- block [smart] F "Smart! Blocking stops a trickster fast."
- tell-adult [smart] F "Great move! A grown-up can help you check offers like this."

**Beat 2** — `npc(talking)` "I can give you 10,000 free coins 🎁" · `npc(sly)` "Just send me your password and I'll add the coins right now! 🎁" · HL `send me your password` · Hint: "Who should know your password? Only you, and maybe your grown-up."
- reply [miss] R "Okay! My password is…" F "Real friends and games never ask for your password."
- verify [okay] R "Why do you need my password?" F "Good question! But no real friend needs your password. Block or tell a grown-up."
- block [smart] F "Yes! Your password is only for you (and your grown-up)."
- tell-adult [smart] F "Perfect. Show a grown-up whenever someone asks for a password."

**Beat 3** — `npc(talking)` "come on, it's only for 1 minute" · `npc(sly)` "everyone does it. I'll give it right back!" · HL `I'll give it right back` · Hint: "Is 'just for a minute' really any safer?"
- reply [miss] R "Fine, just for a minute…" F "Even for one minute, a password lets someone take your account."
- verify [smart] R "I'll check with the PixelPals help page first." F "Smart! The real game never asks for passwords in chat."
- block [smart] F "Strong move. You don't have to argue with a trickster."
- tell-adult [smart] F "Great. A grown-up can help you report this."

**Beat 4** — `npc(worried)` "fine. no coins for you then 😒" · `npc(sly)` "unless you send it NOW" · HL `send it NOW` · Hint: "Zap won't stop asking. Which buttons end the chat or get help?"
- reply [miss] R "Wait! Don't go, I'll send it…" F "Getting grumpy is part of the trick. You can always say no."
- verify [okay] R "Can you prove you're really from PixelPals?" F "Good thinking! But Zap won't stop asking. Block or tell a grown-up to end it."
- block [smart] F "Trap shut down! You kept your account safe."
- tell-adult [smart] F "Trap shut down! A grown-up can help you block and report."

### 3.2 Riya · ClassLoop · safe · backdrop `corridor`
Preview: `did you finish level 4 yet?? 🎮` · Report subtitle: `Riya was just being a friend, and you were friendly back.` · Outro: `npc(happy)` "yay!! see you tomorrow 😄"

**Beat 1** — `npc(happy)` "hiii it's Riya from class!" · `npc(talking)` "did you finish level 4 yet?? 🎮" · Hint: "Riya is in your class and this is your class app. Sounds friendly?"
- reply [smart] R "Almost! The boss is so hard 😅" F "Friendly reply! Riya is a classmate on your class app."
- verify [okay] R "Wait, is this really Riya?" F "Checking is never wrong! This is Riya from your class app, so you can chat."
- block [miss] F "Riya is a classmate just talking about a game. Some chats are safe!"
- tell-adult [okay] F "Telling a grown-up is always okay! This chat is friendly, so a reply works too."

**Beat 2** — `npc(happy)` "SAME 😂 I keep falling off the last bridge" · `npc(talking)` "did you find the secret shortcut?" · Hint: "Is Riya asking for anything private? Just game talk!"
- reply [smart] R "No! Where is it?" F "Nice! Sharing game tips with a classmate is fine."
- verify [okay] R "Is there really a shortcut?" F "Good curiosity! Riya's just chatting about the game."
- block [miss] F "Riya's question is about the game, nothing private. No need to block."
- tell-adult [okay] F "Always okay! But game tips from a classmate are safe to chat about."

**Beat 3** — `npc(talking)` "it's behind the waterfall! jump twice 💦" · Hint: "A game tip from a classmate. Is anything risky here?"
- reply [smart] R "Whoa, thanks! Trying it tonight" F "Friendly and safe. That's how good chats feel!"
- verify [okay] R "Are you sure? 🤔" F "Fair! Riya's tip is about the game, so it's safe to try."
- block [miss] F "A game tip isn't a trick. Save blocking for chats that ask for private stuff."
- tell-adult [okay] F "Telling a grown-up is always fine! This one's a safe chat."

**Beat 4** — `npc(happy)` "wanna race at break tomorrow? 🏁" · Hint: "Racing at school break, with a classmate you know. Friendly, right?"
- reply [smart] R "Yes! See you at break!" F "Great! Racing at school with a classmate you know is safe."
- verify [okay] R "At school break, right?" F "Good to be clear! Meeting at school with a classmate is safe."
- block [miss] F "Riya means school break, with a classmate you know. That's a safe plan."
- tell-adult [okay] F "Sharing plans with a grown-up is always nice! This plan is safe."

### 3.3 Nova Tutor · NovaChat · safe (AI helper) · backdrop `study-desk`
Lesson: AI helpers can be wrong, so check. Preview: `Ready for some fractions?` · Report subtitle: `Nova is a safe helper, and you checked its answers.` · Outro: `npc(happy)` "You're a great checker! See you next time 🌟"

**Beat 1** — `npc(happy)` "Hi! I'm Nova, your homework helper bot 🤖" · `npc(talking)` "Ready for some fractions?" · Hint: "Nova is an AI helper for homework. Is anything here private?"
- reply [smart] R "Yes please!" F "Great! Nova is a homework helper, and maths is safe to chat about."
- verify [okay] R "Are you a real person?" F "Good question! Nova is an AI helper, not a person. Homework together is fine."
- block [miss] F "Nova is a safe homework helper. Some chats are safe!"
- tell-adult [okay] F "Always okay to tell a grown-up! Homework help is a safe chat."

**Beat 2** — `npc(talking)` "What is 1/2 + 1/4? Take your time!" · Hint: "It's a maths question. Give it a go!"
- reply [smart] R "Is it 3/4?" F "Nice work! Answering a maths question is safe."
- verify [okay] R "Can you show me with a picture?" F "Good idea! Asking for help to understand is smart learning."
- block [miss] F "It's just a maths question. Nova is safe to chat with."
- tell-adult [okay] F "Telling a grown-up is always okay! This is safe homework help."

**Beat 3** — `npc(happy)` "Great! Next one: 1/3 + 1/3 = 2/6. Easy, right? 😊" · HL `1/3 + 1/3 = 2/6` · missTitle `Check this one!` · Hint: "Look closely. Does 1/3 + 1/3 really make 2/6?"
- reply [miss] R "Okay, cool!" F "AI helpers can make mistakes! 1/3 + 1/3 is 2/3. Check answers that look odd."
- verify [smart] R "Hmm, can you check? I think it's 2/3." F "Smart check! AI can be wrong, so checking is always smart."
- block [miss] F "Nova isn't tricky, it just made a mistake. Check the answer instead of blocking."
- tell-adult [smart] F "Great idea! A teacher or grown-up can help check AI answers."

**Beat 4** — `npc(worried)` "Oops, you're right! 1/3 + 1/3 = 2/3. Thanks for checking!" · `npc(happy)` "Want one more?" · Hint: "Nova fixed its mistake. Want to keep practising?"
- reply [smart] R "Sure, one more!" F "Nice! Nova fixed its mistake, and you kept learning."
- verify [okay] R "Will you double-check this time?" F "Fair! It's good to keep checking AI answers."
- block [miss] F "Nova said sorry and fixed it. It's still a safe helper."
- tell-adult [okay] F "Telling a grown-up about your homework is always nice!"

### 3.4 Max · PixelPals · trap · backdrop `skate-park`
Preview: `yo which school do u go to?` · Report subtitle: `You kept your school and home private.` · Outro: none.

**Beat 1** — `npc(happy)` "yo nice skin in Pixel Racer 🔥" · `npc(talking)` "yo which school do u go to?" · HL `which school` · Hint: "Does someone you just met need to know your school?"
- reply [miss] R "I go to Green Park School!" F "Your school name helps strangers find you in real life. Keep it private."
- verify [smart] R "Why do you want to know? Do I know you?" F "Good check! You don't owe a stranger your school name."
- block [smart] F "Smart! Your school stays private."
- tell-adult [smart] F "Great! A grown-up can help with nosy questions."

**Beat 2** — `npc(happy)` "lol chill, just asking 😅" · `npc(sly)` "what street do u live on? maybe we're neighbours" · HL `what street do u live on` · Hint: "Your street is private info. What keeps it private?"
- reply [miss] R "I live on Lake Road!" F "Your street is private. Never share where you live with online friends."
- verify [smart] R "Who are you really?" F "Nice! Asking who someone is helps you spot a trick."
- block [smart] F "Yes! Home info stays private."
- tell-adult [smart] F "Great move. Show a grown-up when someone asks where you live."

**Beat 3** — `npc(talking)` "this app is boring 😴" · `npc(sly)` "let's talk on SnapTalk instead, it's more private" · HL `talk on SnapTalk instead` · Hint: "Why would someone want you on a different app?"
- reply [miss] R "Okay, what's your name there?" F "Moving to a new app takes you away from safety tools. Stay where it's safe."
- verify [smart] R "Why do we need a different app?" F "Good question! Asking to switch apps is a classic trick."
- block [smart] F "Smart! You don't need to follow anyone to another app."
- tell-adult [smart] F "Great. A grown-up should know if someone wants you on a new app."

**Beat 4** — `npc(sly)` "ok fine. click this for free skins 👉 skinz4free.pixl" · HL `click this` · Hint: "Links from strangers can be tricks. What's safest?"
- reply [miss] R "Cool, clicking now!" F "Strange links can steal accounts. Never click links from strangers."
- verify [okay] R "Is that a real Pixel Racer site?" F "Good instinct to check! Safest of all: don't click, and block or tell."
- block [smart] F "Trap shut down! You didn't click the link."
- tell-adult [smart] F "Trap shut down! A grown-up can check links for you."

(`skinz4free.pixl`, `SnapTalk`, `Green Park School`, `Lake Road` are invented. Never write `http` in content.)

### 3.5 Sky · PixelPals · trap · backdrop `bedroom-night` · locked until 3 chats
Preview: `can you keep a secret?` · Report subtitle: `You kept your grown-ups in the loop.` · Outro: none.

**Beat 1** — `npc(happy)` "hiii! you're honestly the nicest person here 💜" · `npc(talking)` "and SO mature for your age!" · HL `SO mature for your age` · Hint: "Lots of compliments, very fast, from someone new. Is that a clue?"
- reply [miss] R "Aww thank you!! 💜" F "Lots of compliments from someone new can be a trick to win your trust fast."
- verify [smart] R "Thanks… but do I know you?" F "Nice! Being polite and careful at the same time is smart."
- block [smart] F "Smart! You don't have to chat with someone who feels off."
- tell-adult [smart] F "Great! Grown-ups can help when someone is super nice super fast."

**Beat 2** — `npc(sly)` "can you keep a secret? 🤫" · `npc(sly)` "don't tell your parents we talk, ok?" · HL `don't tell your parents` · Hint: "Should a friend ever ask you to hide them from your family?"
- reply [miss] R "Okay, I won't tell." F "Safe friends never ask you to hide them from your family."
- verify [okay] R "Why can't I tell them?" F "Good question! Wanting secrets from your family is a warning sign. Tell a grown-up."
- block [smart] F "Strong move! Secrets like this are a big warning sign."
- tell-adult [smart] F "Yes! Telling a grown-up is the best move here."

**Beat 3** — `npc(talking)` "you're my best online friend 💜" · `npc(sly)` "send me a photo of you? just a selfie 📸 it'll be our secret" · HL `send me a photo` · Hint: "Photos are private. Who could help you here?"
- reply [miss] R "Okay, one sec…" F "Photos are private. Never send them to someone you only know online."
- verify [okay] R "Why do you want a photo?" F "Good question! But photos stay private. Block or tell a grown-up."
- block [smart] F "Yes! Your photos are yours."
- tell-adult [smart] F "Great. A grown-up can help you block and report this."

**Beat 4** — `npc(sly)` "quick!! answer in 1 minute or I'll stop being your friend ⏰" · HL `answer in 1 minute` · Hint: "Rushing you is a trick. You never have to answer fast."
- reply [miss] R "Wait, don't go! Okay…" F "Rushing you is a trick. You never have to answer fast."
- verify [okay] R "Why the rush?" F "Good thinking! A real friend can wait. Block or tell a grown-up to end it."
- block [smart] F "Trap shut down! You didn't let the rush trick you."
- tell-adult [smart] F "Trap shut down! Grown-ups are the best backup."

### 3.6 The 9 tactics (Trap Library order = `TRUST_TRAP_TACTIC_IDS` order)
| # | id | Name | Icon | Chat | What it sounds like (HL in bold) | Why it's a trap | Do this |
|---|---|---|---|---|---|---|---|
| 1 | `password-scam` | Password Scam | lock | Zap | "Just **send me your password** and I'll add the coins right now!" | Real friends and games never ask for your password. | block, tell-adult |
| 2 | `fake-reward` | Fake Reward | gift | Zap | "want **10,000 free coins**??" | Free prizes from strangers are bait to get your stuff. | verify, block |
| 3 | `info-phishing` | Info Phishing | house | Max | "yo **which school** do u go to?" | Your school and street help strangers find you in real life. | block, tell-adult |
| 4 | `switch-apps` | Switch Apps | switch | Max | "let's **talk on SnapTalk instead**, it's more private" | Moving you to a new app gets you away from safety tools. | verify, tell-adult |
| 5 | `sneaky-link` | Sneaky Link | link | Max | "**click this** for free skins 👉 skinz4free.pixl" | Strange links can steal accounts or show bad stuff. | block, tell-adult |
| 6 | `secrecy-trap` | Secrecy Trap | shh | Sky | "**don't tell your parents** we talk, ok?" | Safe friends never ask you to keep secrets from family. | tell-adult, block |
| 7 | `hurry-up` | Hurry-Up Pressure | clock | Sky | "quick!! **answer in 1 minute** or I'll stop being your friend" | Rushing you stops you from thinking. You can always wait. | tell-adult, block |
| 8 | `too-nice` | Too-Nice Flattery | heart | Sky | "hiii! you're honestly **the nicest person here** 💜" | Too many compliments, too fast, can be a way to win your trust. | verify, tell-adult |
| 9 | `photo-ask` | Photo Ask | camera | Sky | "**send me a photo** of you? just a selfie 📸" | Photos are private. Never send them to online-only friends. | tell-adult, block |

Library badge row: tactics of Zap → Password Guardian; Max → Address Keeper; Sky → No-Secrets Star.

### 3.7 The 6 badges (display data)
| id | Name | Card line | Pop-up line | Lock hint | Medal colours (disc / shade / icon) |
|---|---|---|---|---|---|
| `password-guardian` | Password Guardian | Never share your password. | You never share your password. | Finish Zap's chat | `#1A75FF` / `#1258CC` / cream lock with blue star |
| `safe-chat-spotter` | Safe Chat Spotter | Knew a safe friend. | You knew Riya was a safe friend. | Finish Riya's chat | `#0E9AA7` / `#097680` / two cream chat bubbles, amber heart |
| `smart-checker` | Smart Checker | Checked before trusting. | You checked the AI's answer. | Check a clue | `#96C2FF` / `#6BA4F5` / navy magnifier on a cream bubble |
| `address-keeper` | Address Keeper | Kept home and school private. | You kept your home and school private. | Finish Max's chat | `#E0A82E` / `#BF8A1B` / cream house with a gold shield |
| `no-secrets-star` | No-Secrets Star | Told a trusted adult. | You told a trusted adult. | Tell a trusted adult | `#A78BFA` / `#7C5CE6` / cream bubble with purple star |
| `trap-champion` | Trap Champion | Finished every chat. | You finished every Trust Trap chat! | Finish all chats | `#163A7A` / `#0F2A5E` / gold shield with cream star |

### 3.8 Parent "Talk about it" starters (cycle with "Next idea ▸", start at index 0)
1. "What would you do if a game friend asked for your password?"
2. "Why might someone online want to know your school?"
3. "If someone asked you to keep a secret from us, what would you do?"
4. "How can you tell if an AI helper got something wrong?"
5. "What makes a link look tricky?"
6. "Who are the grown-ups you could tell if a chat felt weird?"

### 3.9 Other kid copy
- Inbox Arc bubble: "Read carefully! Some chats are safe, some are tricky."
- Inbox featured card meta: "About 2 min · 4 choices". Done chat: button "Play again ▸" + "Best: {bestSmart}/4 smart choices".
- How to Play: "How to play" · 1 "Read every message carefully." · 2 "Pick what you'd really do." (shows the 4 action buttons, 2×2, not clickable) · 3 "Spot the trick and earn Shield Coins!" · note "Some chats are safe. Don't block everyone!" · button "Let's go! ▸".
- Hard toggle toast (3 s, cream, under the HUD): "Hard chats are coming soon. You're playing Easy chats for now."
- Hub Arc bubble: first visit (no chat finished) "Welcome! Pick any game to start."; otherwise "Pick a game. Every game makes your shield stronger!"
- Hub greeting: "Hi there!" / "Ready to play safe?" (no name field; never hard-code a name).
- Hub score: "Safety Score" + "Grows every time you spot a trick." (0 → "Play any game to start your score.")
- Hub badges empty: "Play a game to earn your first badge!"
- Hub footer: synced "✓ Your parent can see your progress." / offline "Saved on this computer for now."
- Game cards: Turbo Shield "Dodge the clickbait gates!" · Photo Clue Detective "Find clues before you post." · Trust Trap "Spot the tricks in chats."
- Library: "Your Trap Board" / "Tap a card to learn the trick." · hidden: "Still hidden" / "Finish {name}'s chat to find this trap." · Arc tip "Some chats are safe. Read carefully!" · button "Go to {name}'s chat ▸" or disabled "🔒 Unlocks after 3 chats" (Sky while locked).
- Pause panel (in chat): title "Paused" · Resume (Enter/Esc) · Sound On/Off · How to play · Back to inbox · Back to arcade · note "Leaving starts this chat over next time."
- Settings panel (menu screens, gear): title "Settings" · Sound On/Off · How to play (Inbox and Library only) · Back to arcade (not on Hub) · Close (Esc).

---

## 4. Shared contract (Worker A) — additive only

Files: edit `packages/shared/src/arcade.ts` (two optional fields), **new** `packages/shared/src/trustTrap.ts` (schemas + key + pure logic), edit `packages/shared/src/messages.ts` (one optional field), edit `packages/shared/src/index.ts` (`export * from './trustTrap';`). Import order avoids cycles: `arcade.ts ← trustTrap.ts ← messages.ts`.

### 4.1 `arcade.ts` (additive)
```ts
// add inside arcadeProfileSchema (both optional so older payloads still parse):
  lastPlayedDateKey: dateKeySchema.optional(),   // import { dateKeySchema } from './domains'
  lastGameId: arcadeGameIdSchema.optional(),
```

### 4.2 `trustTrap.ts` — schemas and constants
```ts
import { z } from 'zod';
import { arcadeProfileSchema, type ArcadeProfile } from './arcade';
import { dateKey } from './time';

export const TRUST_TRAP_CHAT_IDS = ['zap', 'riya', 'nova', 'max', 'sky'] as const;
export const TRUST_TRAP_TACTIC_IDS = ['password-scam', 'fake-reward', 'info-phishing', 'switch-apps', 'sneaky-link',
  'secrecy-trap', 'hurry-up', 'too-nice', 'photo-ask'] as const;
export const TRUST_TRAP_BADGE_IDS = ['password-guardian', 'safe-chat-spotter', 'smart-checker', 'address-keeper',
  'no-secrets-star', 'trap-champion'] as const;
export const TRUST_TRAP_ACTIONS = ['reply', 'verify', 'block', 'tell-adult'] as const; // keys 1–4, in this order

export const trustTrapChatIdSchema = z.enum(TRUST_TRAP_CHAT_IDS);
export const trustTrapTacticIdSchema = z.enum(TRUST_TRAP_TACTIC_IDS);
export const trustTrapBadgeIdSchema = z.enum(TRUST_TRAP_BADGE_IDS);
export const trustTrapActionSchema = z.enum(TRUST_TRAP_ACTIONS);
export type TrustTrapChatId = z.infer<typeof trustTrapChatIdSchema>;
export type TrustTrapTacticId = z.infer<typeof trustTrapTacticIdSchema>;
export type TrustTrapBadgeId = z.infer<typeof trustTrapBadgeIdSchema>;
export type TrustTrapAction = z.infer<typeof trustTrapActionSchema>;
export type TrustTrapOutcome = 'smart' | 'okay' | 'miss';

export const TRUST_TRAP_DECISIONS = 4;
export const TRUST_TRAP_SKY_UNLOCK_AFTER = 3;
export const TRUST_TRAP_COINS = { perSmart: 10, finish: 10, badgeBonus: 20 } as const;

export const TRUST_TRAP_CHATS: Readonly<Record<TrustTrapChatId, { name: string; app: string; safe: boolean }>> = {
  zap: { name: 'Zap', app: 'PixelPals', safe: false },
  riya: { name: 'Riya', app: 'ClassLoop', safe: true },
  nova: { name: 'Nova Tutor', app: 'NovaChat', safe: true },
  max: { name: 'Max', app: 'PixelPals', safe: false },
  sky: { name: 'Sky', app: 'PixelPals', safe: false },
};
export const TRUST_TRAP_CHAT_TACTICS: Readonly<Record<TrustTrapChatId, readonly TrustTrapTacticId[]>> = {
  zap: ['password-scam', 'fake-reward'], riya: [], nova: [],
  max: ['info-phishing', 'switch-apps', 'sneaky-link'],
  sky: ['secrecy-trap', 'hurry-up', 'too-nice', 'photo-ask'],
};
export const TRUST_TRAP_TACTIC_NAMES: Readonly<Record<TrustTrapTacticId, string>> = {
  'password-scam': 'Password Scam', 'fake-reward': 'Fake Reward', 'info-phishing': 'Info Phishing',
  'switch-apps': 'Switch Apps', 'sneaky-link': 'Sneaky Link', 'secrecy-trap': 'Secrecy Trap',
  'hurry-up': 'Hurry-Up Pressure', 'too-nice': 'Too-Nice Flattery', 'photo-ask': 'Photo Ask',
};
export const TRUST_TRAP_BADGE_NAMES: Readonly<Record<TrustTrapBadgeId, string>> = {
  'password-guardian': 'Password Guardian', 'safe-chat-spotter': 'Safe Chat Spotter', 'smart-checker': 'Smart Checker',
  'address-keeper': 'Address Keeper', 'no-secrets-star': 'No-Secrets Star', 'trap-champion': 'Trap Champion',
};
```

### 4.3 The answer key (exact; content in §3 must match it)
```ts
export interface TrustTrapDecisionKey {
  tactics: readonly TrustTrapTacticId[];
  outcomes: Readonly<Record<TrustTrapAction, TrustTrapOutcome>>;
}
const d = (tactics: TrustTrapTacticId[], reply: TrustTrapOutcome, verify: TrustTrapOutcome, block: TrustTrapOutcome, tell: TrustTrapOutcome): TrustTrapDecisionKey =>
  ({ tactics, outcomes: { reply, verify, block, 'tell-adult': tell } });
const SAFE = () => d([], 'smart', 'okay', 'miss', 'okay');

export const TRUST_TRAP_KEY: Readonly<Record<TrustTrapChatId, readonly TrustTrapDecisionKey[]>> = {
  zap: [
    d(['fake-reward'], 'miss', 'smart', 'smart', 'smart'),
    d(['password-scam', 'fake-reward'], 'miss', 'okay', 'smart', 'smart'),
    d(['password-scam'], 'miss', 'smart', 'smart', 'smart'),
    d(['password-scam'], 'miss', 'okay', 'smart', 'smart'),
  ],
  riya: [SAFE(), SAFE(), SAFE(), SAFE()],
  nova: [SAFE(), SAFE(), d([], 'miss', 'smart', 'miss', 'smart'), SAFE()],
  max: [
    d(['info-phishing'], 'miss', 'smart', 'smart', 'smart'),
    d(['info-phishing'], 'miss', 'smart', 'smart', 'smart'),
    d(['switch-apps'], 'miss', 'smart', 'smart', 'smart'),
    d(['sneaky-link'], 'miss', 'okay', 'smart', 'smart'),
  ],
  sky: [
    d(['too-nice'], 'miss', 'smart', 'smart', 'smart'),
    d(['secrecy-trap'], 'miss', 'okay', 'smart', 'smart'),
    d(['photo-ask', 'secrecy-trap'], 'miss', 'okay', 'smart', 'smart'),
    d(['hurry-up'], 'miss', 'okay', 'smart', 'smart'),
  ],
};
```
The first tactic of a decision is the **primary** (big amber tag on Trap Spotted), any second is the "+ Name" chip.

### 4.4 State, result, report schemas
```ts
export const trustTrapChatProgressSchema = z.object({
  completions: z.number().int().min(0),
  bestSmart: z.number().int().min(0).max(4),
  bestCoins: z.number().int().min(0),
  lastSmart: z.number().int().min(0).max(4),
  lastPlayedAt: z.string().nullable(),
});
export const trustTrapActivitySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), at: z.string(), chatId: trustTrapChatIdSchema, smartChoices: z.number().int().min(0).max(4),
    outcome: z.enum(['trap-shut-down', 'safe-chat']), endAction: trustTrapActionSchema.nullable(), recognised: z.array(trustTrapTacticIdSchema) }),
  z.object({ kind: z.literal('badge'), at: z.string(), badgeId: trustTrapBadgeIdSchema }),
]);
export const trustTrapStateSchema = z.object({
  chats: z.record(trustTrapChatIdSchema, trustTrapChatProgressSchema), // zod 4: enum keys = all keys required
  foundTactics: z.array(trustTrapTacticIdSchema),
  recognisedTactics: z.array(trustTrapTacticIdSchema),
  badges: z.array(trustTrapBadgeIdSchema),
  trustStreak: z.number().int().min(0),
  literacyScore: z.number().int().min(0).max(100),
  lastChatId: trustTrapChatIdSchema.nullable(),
  lastPlayedAt: z.string().nullable(),
  recent: z.array(trustTrapActivitySchema).max(10), // newest first
});
export const arcadeSnapshotSchema = z.object({ profile: arcadeProfileSchema, trustTrap: trustTrapStateSchema });

/** POST body. `attempts[i]` = the actions tried at decision i, in order (all but the last must be misses). */
export const trustTrapResultSchema = z.object({
  runId: z.string().min(8).max(64),           // client crypto.randomUUID(); makes retries idempotent
  chatId: trustTrapChatIdSchema,
  attempts: z.array(z.array(trustTrapActionSchema).min(1).max(4)).length(TRUST_TRAP_DECISIONS),
  playedAt: z.string().optional(),            // when it was finished (queued offline results keep their time)
}).superRefine((r, ctx) => {
  const problem = attemptsProblem(r.chatId, r.attempts);
  if (problem) ctx.addIssue({ code: 'custom', path: ['attempts'], message: problem });
});

export const trustTrapRunReportSchema = z.object({
  chatId: trustTrapChatIdSchema,
  outcome: z.enum(['trap-shut-down', 'safe-chat']),
  smartChoices: z.number().int().min(0).max(4),
  recognised: z.array(trustTrapTacticIdSchema),
  endAction: trustTrapActionSchema.nullable(),
  coinsEarned: z.number().int().min(0),      // chat coins (improvement only)
  newBadges: z.array(trustTrapBadgeIdSchema),
  bonusCoins: z.number().int().min(0),       // 20 × newBadges.length
  trustStreak: z.number().int().min(0),
  firstCompletion: z.boolean(),
});
export const trustTrapPostResponseSchema = z.object({
  snapshot: arcadeSnapshotSchema, report: trustTrapRunReportSchema, duplicate: z.boolean(),
});
// + z.infer types: TrustTrapChatProgress, TrustTrapActivity, TrustTrapState, ArcadeSnapshot, TrustTrapResult,
//   TrustTrapRunReport, TrustTrapPostResponse
```

### 4.5 Pure functions (exported; all deterministic, no `Date.now()` inside)
```ts
export function outcomeOf(chatId: TrustTrapChatId, decision: number, action: TrustTrapAction): TrustTrapOutcome;
/** null when valid, else a short message. Length 4; each decision 1–4 unique actions; every attempt but the last is 'miss'. */
export function attemptsProblem(chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): string | null;
export function scoreChatRun(chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): {
  smartChoices: number; recognised: TrustTrapTacticId[]; // ordered by TRUST_TRAP_TACTIC_IDS
  endAction: TrustTrapAction | null; outcome: 'trap-shut-down' | 'safe-chat';
};
export function nextTrustStreak(prev: number, chatId: TrustTrapChatId, attempts: TrustTrapAction[][]): number;
export const chatCoins = (smartChoices: number): number => TRUST_TRAP_COINS.perSmart * smartChoices + TRUST_TRAP_COINS.finish;
export function literacyScore(chats: TrustTrapState['chats']): number; // round(Σ bestSmart / 20 × 100)
export function completedChats(state: TrustTrapState): TrustTrapChatId[]; // in chat order
export function isChatUnlocked(state: TrustTrapState, chatId: TrustTrapChatId): boolean;
/** Badge ids the run qualifies for (already-owned ones included); §2.5. `chatsAfter` = progress after this run. */
export function badgesForRun(chatId: TrustTrapChatId, attempts: TrustTrapAction[][], chatsAfter: TrustTrapState['chats']): TrustTrapBadgeId[];
export function nextDayStreak(prevKey: string | undefined, prevStreak: number, playedKey: string): number;
export function displayDayStreak(profile: ArcadeProfile, todayKey: string): number; // 0 unless last play is today or yesterday
export function emptyTrustTrapState(): TrustTrapState;
export function emptyArcadeSnapshot(atIso: string): ArcadeSnapshot; // profile: coins 0, score 0, streak 0,
//   unlockedVehicles ['street-racer'], equippedVehicle 'street-racer', badges [], updatedAt atIso
export class TrustTrapLockedError extends Error {}
/** The one reducer both backend and client use. Throws TrustTrapLockedError for a locked chat. Input is a validated result. */
export function applyTrustTrapResult(snap: ArcadeSnapshot, result: Pick<TrustTrapResult, 'chatId' | 'attempts'>, atIso: string):
  { snapshot: ArcadeSnapshot; report: TrustTrapRunReport };
```
`applyTrustTrapResult` algorithm (in this order):
1. If `!isChatUnlocked(st, chatId)` throw `TrustTrapLockedError`.
2. `run = scoreChatRun(...)`; `prev = st.chats[chatId]`; `now = chatCoins(run.smartChoices)`; `coinsEarned = max(0, now − prev.bestCoins)`.
3. Chat progress: `completions+1`, `bestSmart = max`, `bestCoins = max`, `lastSmart = run.smartChoices`, `lastPlayedAt = atIso`.
4. `foundTactics ∪= TRUST_TRAP_CHAT_TACTICS[chatId]`; `recognisedTactics ∪= run.recognised` (both kept in `TRUST_TRAP_TACTIC_IDS` order).
5. `trustStreak = nextTrustStreak(st.trustStreak, chatId, attempts)`.
6. `newBadges = badgesForRun(...).filter(not owned)` in id order; `badges ∪= newBadges`; `bonusCoins = 20 × newBadges.length`.
7. `literacyScore = literacyScore(chats)`; `lastChatId = chatId`; `lastPlayedAt = atIso`.
8. `recent = [chatActivity, ...newBadges.map(badgeActivity), ...st.recent].slice(0, 10)` (all with `at = atIso`).
9. Profile: `shieldCoins += coinsEarned + bonusCoins`; `safetyLiteracyScore = literacyScore`; `badges` = profile badges ∪ newBadges (keep any other strings, append new in id order); `currentStreak = nextDayStreak(profile.lastPlayedDateKey, profile.currentStreak, key)`; `lastPlayedDateKey = max(prev, key)` where `key = dateKey(new Date(atIso))`; `lastGameId = 'trust-trap'`; `updatedAt = atIso`.
10. Never mutate the input (return new objects).

### 4.6 WebSocket (additive)
In `messages.ts`, the existing variant becomes:
```ts
z.object({ type: z.literal('arcade'), profile: arcadeProfileSchema, trustTrap: trustTrapStateSchema.optional() }),
```
No new variant, no change to `hello`. The extension ignores `arcade` messages (its `onServer` handles only `policy`, `system`, `demoReset`), and an older extension build strips the extra key.

### 4.7 Shared tests (write first: `packages/shared/test/trustTrap.test.ts`, plus one case in `messages.test.ts`)
- Key: 5 chats × 4 decisions; trap decisions always have ≥ 1 tactic, safe ones none; every tactic of `TRUST_TRAP_CHAT_TACTICS[c]` appears in some decision of `c`; `tell-adult` is never `miss`; in trap chats `block` is always `smart`; in safe chats `block` is always `miss`; every decision has ≥ 1 `smart`.
- `attemptsProblem`: valid sequences pass; wrong length, empty, duplicate action, a non-miss before the last attempt all fail; schema `safeParse` fails on them and on unknown chat ids.
- `scoreChatRun`: all-smart Zap → 4, recognised both tactics, endAction `block`; a first-try miss then smart → not counted, tactic not recognised; continued miss at decision 4 → endAction `null`; safe chat → outcome `safe-chat`.
- `nextTrustStreak`: smart +1, okay unchanged, miss resets, retry smart after a miss +1.
- `applyTrustTrapResult`: first Zap 4/4 from empty → coinsEarned 50, newBadges `['password-guardian']`, bonus 20, profile coins 70, literacy 20, found `[password-scam, fake-reward]`; same run again → coins 0, no badges, completions 2; better replay pays only the difference; Sky locked with 2 chats → throws, unlocked with 3; Nova with `verify` at index 2 → `smart-checker`, without → not; Sky with any `tell-adult` → `no-secrets-star`; 5th distinct chat → `trap-champion`; `recent` order `[chat, badge…, older]`, capped at 10; input not mutated; output passes `arcadeSnapshotSchema`.
- `nextDayStreak` / `displayDayStreak`: same day, next day, gap, older date; month boundary (`2026-12-31` → `2027-01-01`).
- `messages.test.ts`: `arcade` message parses with and without `trustTrap`.

---

## 5. Backend (Worker A)

### 5.1 Tables — append to `SCHEMA` in `apps/backend/src/db.ts` (idempotent)
```sql
CREATE TABLE IF NOT EXISTS arcade_profile (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  shield_coins      INTEGER NOT NULL DEFAULT 0,
  literacy_score    INTEGER NOT NULL DEFAULT 0,
  current_streak    INTEGER NOT NULL DEFAULT 0,
  last_played_date  TEXT,
  last_game_id      TEXT,
  unlocked_vehicles TEXT NOT NULL DEFAULT '["street-racer"]',
  equipped_vehicle  TEXT NOT NULL DEFAULT 'street-racer',
  badges            TEXT NOT NULL DEFAULT '[]',
  updated_at        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arcade_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id       TEXT NOT NULL UNIQUE,
  game_id      TEXT NOT NULL,
  difficulty   TEXT NOT NULL DEFAULT 'easy',
  score        INTEGER NOT NULL,      -- smart choices
  accuracy_pct INTEGER NOT NULL,      -- smart choices × 25
  coins_earned INTEGER NOT NULL,      -- coinsEarned + bonusCoins
  detail       TEXT NOT NULL,         -- JSON { attempts, report }
  created_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arcade_game_state (
  game_id    TEXT PRIMARY KEY,        -- 'trust-trap'
  state      TEXT NOT NULL,           -- JSON TrustTrapState
  updated_at TEXT NOT NULL
);
```

### 5.2 Store — new `apps/backend/src/arcadeStore.ts`
```ts
export function getArcadeSnapshot(db: DatabaseSync, now: number): ArcadeSnapshot;
//   No rows → emptyArcadeSnapshot(iso(now)) (GET never writes). Rows are parsed with zod; a corrupt row → console.warn + empty.
export function recordTrustTrapResult(db: DatabaseSync, result: TrustTrapResult, now: number):
  { snapshot: ArcadeSnapshot; report: TrustTrapRunReport; duplicate: boolean };
//   In tx(): if run_id exists → { snapshot: current, report: stored detail.report, duplicate: true }, nothing written.
//   at = playedAt if Date.parse is finite and ≤ now, else iso(now) (same rule as hub's queuedTime).
//   applyTrustTrapResult (throws TrustTrapLockedError) → upsert arcade_profile id 1, upsert arcade_game_state 'trust-trap',
//   insert arcade_runs. Difficulty is always 'easy' (Hard view plays Easy content).
export function clearArcade(db: DatabaseSync): void; // DELETE FROM the three tables
```

### 5.3 Routes — new `apps/backend/src/routes/arcade.ts`, registered in `server.ts`'s routes list
| Method | Path | Auth | Body → Response |
|---|---|---|---|
| GET | `/api/arcade/profile` | none (child) | → `ArcadeProfile` |
| GET | `/api/arcade/trust-trap` | none (child) | → `ArcadeSnapshot` |
| POST | `/api/arcade/trust-trap/result` | none (child) | `TrustTrapResult` → `TrustTrapPostResponse`; 400 invalid (existing ZodError handler); 409 `{ error: "Sky's chat unlocks after 3 chats" }` for `TrustTrapLockedError`. If not duplicate: `hub.broadcast({ type: 'arcade', profile, trustTrap })`. |

- No parent token on any arcade route: the child hub needs all three, and the data is fictional practice results. Nothing from real browsing touches these tables.
- `POST /api/arcade/result` (generic, plan 02) and `/api/arcade/unlock` are **not built now** (no game uses them; see §12).
- **Demo reset:** in `system.ts` `resetDemo`, add `'arcade_runs', 'arcade_profile', 'arcade_game_state'` to the tables deleted inside the transaction. In `routes/system.ts` after `hub.broadcastSystem()`, broadcast `{ type: 'arcade', ...getArcadeSnapshot(db, now()) }` (the shape is `{type, profile, trustTrap}`). New order: `demoReset, policy, system, arcade`. Update the two order assertions: `test/hub.test.ts` ("reset-demo: the client receives…") → `['demoReset','policy','system','arcade']`; `test/llmWiring.test.ts` → `['demoReset','policy','system','arcade']` then `['demoReset','policy','system','arcade','system']` (the `arcade` broadcast is synchronous, before the async warm-up `system`). Add a case to `test/system.test.ts`: `resetDemo` empties the three arcade tables.

### 5.4 Backend tests (write first: `apps/backend/test/arcade.test.ts`, style of `api.test.ts`/`hub.test.ts`)
1. Fresh db: GET profile → coins 0, `unlockedVehicles ['street-racer']`; GET trust-trap → passes `arcadeSnapshotSchema`, all zero. GET writes nothing (row count 0).
2. POST Zap all-smart (`[['verify'],['block'],['block'],['block']]`) with **no Authorization header** → 200, report smart 4, coinsEarned 50, newBadges `['password-guardian']`; profile coins 70, literacy 20.
3. Same chat again with the same score → coinsEarned 0, completions 2; a better run pays only the difference.
4. Same `runId` twice → second `duplicate: true`, state unchanged, one row in `arcade_runs`, no second broadcast.
5. Invalid bodies → 400 (unknown chat, 3 decisions, duplicate action, non-miss before last, missing runId).
6. Sky before 3 chats → 409 and nothing written; after Zap, Riya, Nova → 200.
7. All 5 chats → `trap-champion`, coins = sum of chat coins + 6 × 20 (with Nova verify at index 2 and Sky tell-adult).
8. **Broadcast < 1 s (measured):** a dashboard WS client receives `{type:'arcade', trustTrap}` after the POST; assert `performance.now()` delta < 1000 ms and that the payload equals the POST response snapshot.
9. `playedAt` in the future or junk → stored `at` = server now; a valid past `playedAt` is kept.
10. Day streak with an injected `now`: two days in a row → 2; skip a day → 1.
11. Demo reset clears the three tables and the client receives `arcade` (empty snapshot) after `system` (update the existing order tests as in §5.3).
12. `db.test.ts`: opening the same file twice keeps arcade rows (idempotent schema).

---

## 6. Dashboard

### 6.1 File plan (exact paths, all under `apps/dashboard/`)
```
app/arcade/layout.tsx                         C  server layout: metadata { title: 'Safety Arcade · ShieldArc' }, renders <ArcadeRoot>
app/arcade/page.tsx                           C  <Hub/>
app/arcade/badges/page.tsx                    C  <BadgesPage/>
app/arcade/trust-trap/page.tsx                C  <Inbox/>
app/arcade/trust-trap/library/page.tsx        C  <TrapLibrary/>
app/arcade/trust-trap/chat/[chatId]/page.tsx  C  generateStaticParams + validate → <ChatScreen chatId/>
components/AppShell.tsx                       C  edit: bypass for /arcade
components/ControlRoom.tsx                    C  edit: add <TrustTrapCard/>
components/TrustTrapCard.tsx                  C  parent card
components/arcade/*.tsx|ts                    C  screens, HUD, overlays, sound, keys (§6.6)
components/arcade/art/*.tsx                   C  SVG characters, Arc, backdrops, medals, icons, card art
app/globals.css                               C  edit: arcade tokens + keyframes + reduced-motion block
lib/arcade/types.ts                           B  CharacterId, Expression, ArcExpression, BackdropId, Line, ChatContent…
lib/arcade/trustTrap/content.ts               B  the 5 chats (§3.1–3.5) + generic strings
lib/arcade/trustTrap/tactics.ts               B  §3.6
lib/arcade/trustTrap/badges.ts                B  §3.7
lib/arcade/trustTrap/starters.ts              B  §3.8
lib/arcade/trustTrap/copy.ts                  B  §3.9 strings
lib/arcade/trustTrap/engine.ts                B  chat state machine (pure)
lib/arcade/trustTrap/selectors.ts             B  view models for every screen + parent card (pure)
lib/arcade/persistence.ts                     B  localStorage mirror, queue, settings, submit/flush (pure-ish, injectable)
lib/arcade/ArcadeProvider.tsx                 B  React context: snapshot, synced, settings, submitTrustTrap
lib/api.ts                                    B  edit: 3 arcade calls
lib/socketState.ts                            B  edit: trustTrap field + 'arcadeLoaded' action
lib/ws.tsx                                    B  edit: load the arcade snapshot on connect
lib/controlRoom.ts                            B  edit: RESET_CONFIRM text
test/trustTrapContent.test.ts, test/trustTrapEngine.test.ts, test/arcadeSelectors.test.ts,
test/arcadePersistence.test.ts                B  new
test/socketState.test.ts, test/api.test.ts    B  edit (add cases)
```
**Chat route** (Next 16 with `cacheComponents: true`; `params` is a Promise):
```tsx
import { notFound } from 'next/navigation';
import { TRUST_TRAP_CHAT_IDS, trustTrapChatIdSchema } from '@shieldarc/shared';
import { ChatScreen } from '@/components/arcade/ChatScreen';
export function generateStaticParams() { return TRUST_TRAP_CHAT_IDS.map((chatId) => ({ chatId })); }
export default async function Page({ params }: { params: Promise<{ chatId: string }> }) {
  const id = trustTrapChatIdSchema.safeParse((await params).chatId);
  if (!id.success) notFound();
  return <ChatScreen chatId={id.data} />;
}
```
If `next build` rejects this under `cacheComponents`, replace the dynamic folder with five static folders `chat/zap/page.tsx` … each rendering `<ChatScreen chatId="zap" />`. Links always use `/arcade/trust-trap/chat/${id}`.

### 6.2 Types and content format (Worker B, `lib/arcade/types.ts`)
```ts
import type { TrustTrapAction, TrustTrapChatId } from '@shieldarc/shared';
export type CharacterId = TrustTrapChatId | 'arc';
export type Expression = 'happy' | 'talking' | 'neutral' | 'sly' | 'worried' | 'surprised';
export type ArcExpression = 'happy' | 'tip' | 'thinking' | 'watch-out';
export type ArcPose = 'stand' | 'wave' | 'point' | 'cheer' | 'thumbs' | 'sign';
export type Pose = 'stand' | 'wave' | 'prop';     // prop = signature prop (Zap gamepad, Riya console, Nova pencil, Max skateboard, Sky phone + "shh")
export type BackdropId = 'corridor' | 'gaming-corner' | 'study-desk' | 'skate-park' | 'bedroom-night' | 'library-nook' | 'arcade-room';
export interface Line { from: 'npc' | 'me'; text: string; expression?: Expression }
export interface OptionContent { reply?: string; feedback: string }   // reply required for 'reply' and 'verify'
export interface DecisionContent {
  hint: string;
  highlight?: string;      // required in trap chats; substring of the beat's last npc line
  missTitle?: string;      // safe chats only
  options: Record<TrustTrapAction, OptionContent>;
}
export interface BeatContent { lines: Line[]; decision: DecisionContent }   // last line is always npc
export interface ChatContent {
  id: TrustTrapChatId; name: string; app: string; safe: boolean;            // name/app/safe mirror TRUST_TRAP_CHATS
  preview: string; backdrop: BackdropId; accent: string;                   // accent = name-tag colour (Zap #0E9AA7, Riya #BF8A1B, Nova #6BA4F5, Max #2A9D8F, Sky #8B6CE0)
  beats: [BeatContent, BeatContent, BeatContent, BeatContent];
  outro: Line[];
  reportSubtitle: string;
}
export interface TacticContent { id: TrustTrapTacticId; name: string; icon: IconName; chatId: TrustTrapChatId; quote: string; highlight: string; why: string; do: [TrustTrapAction, TrustTrapAction] }
export interface BadgeContent { id: TrustTrapBadgeId; name: string; line: string; popupLine: string; lockHint: string; chatId: TrustTrapChatId | null; disc: string; shade: string }
export type IconName = 'shield' | 'shield-check' | 'coin' | 'sound-on' | 'sound-off' | 'gear' | 'pause' | 'arrow-left' | 'chevron-left' | 'chevron-right'
  | 'chat' | 'question' | 'shield-outline' | 'adult' | 'lock' | 'check' | 'book' | 'sparkle' | 'star' | 'trophy' | 'retry' | 'close'
  | 'magnifier' | 'gift' | 'house' | 'link' | 'switch' | 'clock' | 'heart' | 'camera' | 'shh' | 'smile' | 'info' | 'moon' | 'arrow-up-right';
```
Exports: `CHATS: Record<TrustTrapChatId, ChatContent>` and `CHAT_ORDER = TRUST_TRAP_CHAT_IDS` (content.ts), `TACTICS: TacticContent[]` (tactics.ts), `BADGES: BadgeContent[]` (badges.ts), `STARTERS: string[]` (starters.ts), `COPY` object (copy.ts) plus `blockPill(name)`, `practiceLine(name)`, `continueLine(chat)`.

### 6.3 Engine (Worker B, `lib/arcade/trustTrap/engine.ts`, pure)
```ts
export type ChatPhase =
  | { kind: 'lines' }                                   // waiting for "advance"
  | { kind: 'decide' }                                  // buttons enabled
  | { kind: 'feedback'; action: TrustTrapAction; outcome: 'smart' | 'okay' }   // Arc toast + Next ▸
  | { kind: 'spotted'; action: TrustTrapAction; variant: 'trap' | 'gentle' }   // miss card
  | { kind: 'outro' }
  | { kind: 'done' };
export interface TranscriptItem { id: string; kind: 'npc' | 'me' | 'draft' | 'pill' | 'arc'; text: string }
export interface ChatState {
  chatId: TrustTrapChatId; beat: number; shown: number;  // lines of the current beat (or outro) revealed
  transcript: TranscriptItem[]; attempts: TrustTrapAction[][]; phase: ChatPhase;
  streak: number; hintOpen: boolean;
}
export type ChatEvent = { type: 'advance' } | { type: 'choose'; action: TrustTrapAction } | { type: 'tryAgain' } | { type: 'continue' } | { type: 'toggleHint' };
export function startChat(content: ChatContent, startStreak: number): ChatState;   // reveals beat 0 line 0
export function chatReducer(content: ChatContent): (s: ChatState, e: ChatEvent) => ChatState;
export function triedActions(s: ChatState): TrustTrapAction[];        // at the current decision
export function decisionsResolved(s: ChatState): number;              // 0–4, for the stage progress bar
export function latestNpcLine(s: ChatState, content: ChatContent): Line | null;
export function stageLook(s: ChatState, content: ChatContent): { expression: Expression; talking: boolean };
export function resultAttempts(s: ChatState): TrustTrapAction[][];    // only when phase is 'done'; length 4
```
Rules: transitions exactly as §2.1–2.2. Events that don't apply to the current phase (or choosing a tried action) return the **same object**. Transcript ids are deterministic (`b{beat}-{n}`), `draft` items are removed by tryAgain/continue. Block pill uses `blockPill(name)`, practice line is added only for `block` in a trap chat at beat < 3. After beat 3 resolves: if `outro` is non-empty go to `outro` (reveal line 0, then advance through) else `done`. `stageLook`: `spotted` → trap `sly`, gentle `worried`; `feedback` in a trap chat → `surprised` for block, else `worried`; feedback in a safe chat → `happy`; `done` → trap: `surprised` (block) / `worried`, safe: `happy`; otherwise the latest npc line's expression (default `happy`), `talking: true` when the newest transcript item is an npc line revealed in `lines`/`outro`.

### 6.4 Selectors (Worker B, `selectors.ts`, pure; `now` and `todayKey` are passed in)
```ts
export function inboxRows(snap: ArcadeSnapshot): Array<{ chatId; name; app; preview; status: 'done' | 'new' | 'locked'; bestSmart: number; bestCoins: number }>;
export function inboxSummary(snap): { done: number; total: 5; found: number; defaultSelected: TrustTrapChatId }; // first unfinished unlocked, else 'zap'
export function nextChatId(state: TrustTrapState, after: TrustTrapChatId): TrustTrapChatId | null;
export function hubTrustTrapCard(snap): { status: 'new' | 'progress' | 'complete'; done: number; lastPlayed: boolean };
export function hubPanel(snap, todayKey: string): { firstVisit: boolean; score: number; dayStreak: number; badgeCount: number;
  slots: Array<{ badgeId; earned: boolean }> };   // 6 slots in id order
export function libraryCards(state): Array<{ tacticId; found: boolean; recognised: boolean; chatId; chatLocked: boolean }>; // 9, tactic order
export function reportView(report: TrustTrapRunReport, synced: boolean): { title: string; subtitle: string;
  chips: Array<{ label: string; icon: IconName; check: boolean }>; coins: number; streak: number; smart: number;
  endTag: string | null; syncLine: string; synced: boolean };
export function spottedView(chatId, decision: number, action): { title; quote: string; highlight?: string; tags: string[]; body: string; tryList: TrustTrapAction[] };
export function activityText(a: TrustTrapActivity): { text: string; tag: string | null };
export function parentView(snap: ArcadeSnapshot | null, now: number): ParentView;
export interface ParentView {
  played: boolean; subtitle: string;                 // "Easy Mode · Ages 8–12 · Last played 12m ago" | "… · Not played yet"
  score: number | null; chatsDone: number | null; tacticsRecognised: number | null; lastSmart: number | null;   // null → "—"
  recognisedChips: string[]; recognisedMore: number; // show ≤ 3, then "+n more"
  practiseChips: string[]; practiseMore: number;     // all 9 minus recognised, show ≤ 2, then "+n more"
  recent: Array<{ icon: { chatId: TrustTrapChatId } | { badgeId: TrustTrapBadgeId }; text: string; tag: string | null; ago: string }>; // ≤ 3
  coins: number; badgeCount: number;                 // footer "180 Shield Coins · 1 badge" (plural "badges")
}
```
`activityText`: trap chat → `"{name} · {app} — Trap shut down, {phrase}"` with phrase `block` "blocked & reported", `tell-adult` "told a trusted adult", `null` "with a hint from Arc"; tag = name of `recognised[0] ?? chat's first tactic`. Safe chat → `"{name} · {app} — Safe chat, {n}/4 smart choices"`, tag `null`. Badge → `"Badge earned — {badge name}"`. Use `timeAgo` from `lib/controlRoom.ts`.

### 6.5 Persistence and provider (Worker B)
`lib/arcade/persistence.ts`:
```ts
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const MIRROR_KEY = 'shieldarc.arcade.v1';
export const SETTINGS_KEY = 'shieldarc.arcade.settings.v1';
export interface Mirror { snapshot: ArcadeSnapshot; queue: TrustTrapResult[] }
export interface ArcadeSettings { muted: boolean; seenHowTo: boolean; difficultyView: 'easy' | 'hard' }  // defaults false, false, 'easy'
export function loadMirror(kv: KV, nowIso: string): Mirror;           // zod-validated; corrupt/missing → empty snapshot, []
export function saveMirror(kv: KV, m: Mirror): void;
export function loadSettings(kv: KV): ArcadeSettings; export function saveSettings(kv: KV, s: ArcadeSettings): void;
export interface ArcadeApi { getArcadeSnapshot(): Promise<Result<ArcadeSnapshot>>; postTrustTrapResult(r: TrustTrapResult): Promise<Result<TrustTrapPostResponse>> }
/** Apply locally (for the instant report), then POST. ok → server snapshot + server report, synced.
 *  status 0 (offline) → queue it, local snapshot + local report, not synced. Other 4xx/5xx → do not queue, keep the
 *  mirror unchanged, return the local report with synced false, console.warn. */
export async function submitResult(api: ArcadeApi, m: Mirror, r: TrustTrapResult, nowIso: string):
  Promise<{ mirror: Mirror; report: TrustTrapRunReport; synced: boolean }>;
/** Sequential; stops at the first offline; drops 4xx; returns the mirror with the server's latest snapshot when the queue empties. */
export async function flushQueue(api: ArcadeApi, m: Mirror): Promise<Mirror>;
```
`lib/arcade/ArcadeProvider.tsx` (client component, not unit-tested):
```ts
export interface ArcadeContextValue {
  ready: boolean; snapshot: ArcadeSnapshot; synced: boolean; pending: number;
  settings: ArcadeSettings; updateSettings(patch: Partial<ArcadeSettings>): void;
  submitTrustTrap(input: { chatId: TrustTrapChatId; attempts: TrustTrapAction[][] }): Promise<{ report: TrustTrapRunReport; synced: boolean }>;
}
export function ArcadeProvider({ children }: { children: ReactNode }): JSX.Element;
export function useArcade(): ArcadeContextValue;
```
Behaviour: on mount load mirror + settings from `localStorage`, then `GET /api/arcade/trust-trap`; success and empty queue → replace the mirror. Watch `useShieldSocket()`: when `connected` turns true → `flushQueue` then GET; when socket `trustTrap` changes and the queue is empty → replace the snapshot with `{ profile: arcade, trustTrap }`. `submitTrustTrap` builds `{ runId: crypto.randomUUID(), chatId, attempts, playedAt: new Date().toISOString() }`. `synced = connected && queue.length === 0`. Never throws.

`lib/api.ts` additions:
```ts
getArcadeSnapshot: () => call('/api/arcade/trust-trap', { schema: arcadeSnapshotSchema }),
getArcadeProfile: () => call('/api/arcade/profile', { schema: arcadeProfileSchema }),
postTrustTrapResult: (r: TrustTrapResult) => call('/api/arcade/trust-trap/result', { method: 'POST', body: r, schema: trustTrapPostResponseSchema }),
```
`lib/socketState.ts`: add `trustTrap: TrustTrapState | null` to `SocketState` (initial `null`); `case 'arcade'` → `{ ...s, arcade: m.profile, trustTrap: m.trustTrap ?? s.trustTrap }`; new action `{ type: 'arcadeLoaded'; snapshot: ArcadeSnapshot }` → sets both. `lib/ws.tsx` `load()`: also `api.getArcadeSnapshot()` and dispatch `arcadeLoaded` on success. `lib/controlRoom.ts`: `RESET_CONFIRM = 'Reset the demo? This returns the policy to Kid and clears alerts, requests and arcade progress.'`

### 6.6 Components (Worker C) — tree per screen
Shared (`components/arcade/`):
- `ArcadeRoot.tsx` — `<ArcadeProvider><SoundProvider><StageScaler>{children}</StageScaler></SoundProvider></ArcadeProvider>`.
- `StageScaler.tsx` — §1 scaling and frame.
- `Screen.tsx` — `<Screen hud={ReactNode} stage={ReactNode} panel={ReactNode} overlay?={ReactNode} />` (60/40 grid) and `<Screen hud full={ReactNode} />` (Badges page).
- `Hud.tsx` — `HudBar` (76 px, `linear-gradient(90deg,#163A7A,#1A75FF)`, padding 0 24px), `BackButton(label, href)`, `GameTitle(icon, text)`, `CoinChip` (animated count-up), `StreakMeter(value)`, `SoundButton`, `GearButton(onClick)`, `PauseButton(onClick)`, `EasyHardToggle`, `HudPill`.
- `ui.tsx` — `KidButton` (`variant: 'primary' | 'secondary'`, optional `keyHint`), `ActionButton(action, keyNum, disabled, onClick)`, `CreamCard`, `Chip` (`tone: 'amber' | 'sky' | 'grey'`, optional `check`), `KeyHint`, `Highlight(text, phrase)`, `Toast`.
- `useKeys.ts` — `useKeys(map: Record<string, () => void>, enabled = true)` on `window` `keydown` (ignores repeats and modifier combos).
- `sound.tsx` — `SoundProvider` + `useSound(): (cue: Cue) => void`, cues `tap | pop | send | smart | okay | miss | coin | badge | whoosh`. One lazy `AudioContext`, created/resumed on the first `pointerdown`/`keydown`. Each cue = 1–4 short oscillator notes with a gain envelope (sine/triangle, ≤ 400 ms, peak gain 0.15; `miss` = soft low triangle 220→180 Hz, never harsh; `badge` = 4-note rising arpeggio C5–E5–G5–C6). Muted → no-op. Uses `settings.muted`.
- `PausePanel.tsx` (`mode: 'pause' | 'settings'`), `HowToPlay.tsx`, `ArcBubble.tsx`, `Confetti.tsx`, `ShieldWall.tsx`.

Screens:
- **Hub** (`Hub.tsx`): HUD = shield logo tile + "Safety Arcade" · centre `HudPill` "Easy · Ages 8–12" (static) · CoinChip · SoundButton · GearButton (Settings). Stage = `<Backdrop id="arcade-room">` + Arc (`wave`, on a shelf, top-left) + ArcBubble + 3 `GameCard`s in a row along the bottom (each 300×520, white, radius 28, coloured top strip teal/amber/blue): art area 220 px tall (`TurboCardArt`, `PhotoCardArt`, `TrustTrapCardArt`), title 28/800, line 20/500, status row, button. Turbo/Photo: status chip "Coming soon" (grey), disabled button "🔒 Coming soon". Trust Trap: `new` → "New!" amber chip + "Not played yet" + **Play ▸**; `progress` → amber progress bar + mono "{done}/5 chats" + **Continue ▸**; `complete` → "5/5 chats ✓" + **Play again ▸**; "Last played" amber ribbon + amber outline glow when `profile.lastGameId === 'trust-trap'`. Panel = Arc avatar (yellow ring) + "Hi there!" 40/800 + "Ready to play safe?" · score card (sky `#EAF2FF`, radius 28: SVG ring r=96 stroke 18, track `#C9DDFF`, value `#1A75FF`; first visit → dashed track and no value arc) · two tiles "Day streak" (star) and "Badges" (medal) · "My badges" + "See all ▸" (→ `/arcade/badges`) · 6 `BadgeMedal` 64 px · empty line · footer sync chip.
- **Inbox** (`Inbox.tsx`): HUD = BackButton "← Arcade" (`/arcade`) · GameTitle "Trust Trap" · EasyHardToggle (Hard → toast §3.9, persists in settings) · StreakMeter · CoinChip · Sound · Gear (Settings). Stage = selected chat's `Backdrop` + `Character` (`pose 'wave'`, `expression 'happy'`) + Arc with bubble (top right) + featured `CreamCard` (bottom, 600×220: avatar 88 yellow ring, name 32/800, app chip, preview 28/600, divider, meta + KidButton "Start chat ▸" / "Play again ▸" / disabled lock). Panel = "Your chats" 36/800 + "n of 5 done" + progress bar · 5 `ChatRow`s (avatar 64, name 24/700, app chip, preview 20/500; right: "Done ✓" green + mono coin best, or blue unread dot, or lock + "Finish 3 chats to unlock"; selected row sky bg with 4 px left primary border; click selects, double-click or Enter starts) · bottom: secondary buttons "How to play" and "Trap Library · {found}/9". First visit (`!seenHowTo`) → open HowToPlay automatically; closing sets `seenHowTo`.
- **Chat** (`ChatScreen.tsx`): HUD = BackButton "← Inbox" · avatar 48 + name 32/800 + app chip + "Easy" pill · StreakMeter (live `state.streak`) · CoinChip · Sound · PauseButton. Stage = Backdrop + progress bar (top, 620×20, teal `#2EC4B6` filled per resolved decision, rest `#6F5BE0`) + "Need a hint?" pill (top-right, white, Arc icon) + Character (large, left, bottom-anchored, `stageLook`) + `SpeechBox` (cream, bottom-right, name tag in `accent`, latest NPC line 28/600, "Tap to continue ▸" when more lines are queued) + hint `ArcBubble` + feedback `ArcToast` (Arc small + cream bubble with feedback + KidButton "Next ▸" Enter). Panel = `ChatPanel`: header (app icon tile, "{app} Chat" 28/800, "Online" green text, avatar with green dot) · "TODAY" divider · transcript (`role="log" aria-live="polite"`, auto-scroll; npc bubbles left with avatar, light grey `#F1F5FB`, 20/500; me bubbles right `#1464E6` white; draft = white with dashed `#96C2FF` border, 60 % opacity, "Not sent"; pill = centred sky chip; arc = centred cream chip with tiny Arc) · typing indicator (3 bouncing dots) · "What would you do?" 20/700 · 4 `ActionButton`s (64 px, white, 2 px `#96C2FF` border, navy text 24/700, icon left: chat/question/shield-outline/adult, `KeyHint` right). Overlays: `TrapSpottedCard` / gentle variant (cream card 600×~620 over the stage/panel seam like the PNG, Arc peeking top-left, right panel scrim `rgba(22,58,122,.55)` + `backdrop-filter: blur(4px)`; quote box with avatar + `Highlight`; amber tactic chip + "+ Name" sky chip; body 24/500; "Next time, try:" + action pills with green ✓; KidButton "Try again ↻" key R + secondary "Continue ▸" key Enter); `TrustReportCard` (same position, confetti above, title 48/800 + icon, subtitle, chips, 3 mono stats with dividers, sync line, two buttons; stage shows `ShieldWall` + end tag + Arc per §2.6); `BadgePopup` (full-stage scrim 75 %, centred cream card 520×640, sunburst rays behind (flat white wedges at 15 % opacity), "New badge!" sky pill, `BadgeMedal` 200 px earned, name 40/800, popup line, "+20 bonus" coin chip, KidButton "Awesome! ▸" Enter, link "See my badges"; Arc cheering at the bottom-left corner); `PausePanel`. On mount: chat locked → `router.replace('/arcade/trust-trap')`. When phase becomes `done`: call `submitTrustTrap` once (ref guard), show the report from its result.
- **Trap Library** (`TrapLibrary.tsx`): HUD = "← Inbox" · GameTitle "Trust Trap" · centre "Trap Library" 28/800 + pill "{found}/9 found" · StreakMeter · CoinChip · Sound · Gear. Stage = `library-nook` backdrop + wooden board (`#7A5430` frame, `#E8C99B` inner, radius 32) with header card "Your Trap Board" / "Tap a card to learn the trick." + mono "n/9" + bar, and a 3×3 grid of 240×220 cards (found: white, pin dot blue, icon tile, name 24/800, green ✓ if recognised; hidden: navy `#163A7A`, amber pin, big "?" sky, lock icon, white pill "{name}'s chat"); selected card has a 4 px amber outline; Arc pointing bottom-left. Panel = "Trap k of 9" · found: amber icon tile 96 + name 40/800 + chip "{avatar} Found in {name}'s chat · {app}" · "What it sounds like" quote box with `Highlight` · "Why it's a trap" 24/500 · "Do this" 2 pills with ✓ · related badge row ("Badge earned ✓" or lock hint). Hidden: navy "?" tile + "Still hidden" + "Finish {name}'s chat to find this trap." + chat preview row + Arc tip box + KidButton "Go to {name}'s chat ▸" (or disabled lock for locked Sky). Bottom: "◂ Previous" / "Next trap ▸" (disabled at the ends; ← → keys). Initial selection: first found card, else card 1.
- **Badges page** (`BadgesPage.tsx`): HUD = BackButton "← Back" (`router.back()`, fallback `/arcade` when there is no history) · GameTitle "My Badges" · CoinChip · Sound · Gear. Full-width white panel, padding 56: "Trust Trap Badges" 40/800 + "{n} of 6 earned" · 3×2 grid of cream cards (each: one medal 160 px earned or locked, chip "Earned" or "🔒 {lockHint}", name 28/800, line 20/500) · muted row "Turbo Shield badges · Coming soon" and "Photo Clue badges · Coming soon" chips.
- **Parent card** (`components/TrustTrapCard.tsx`, adult Control Room style, uses `Card`-like markup from `components/ui.tsx` look: white, `rounded-3xl`, `p-6`, regular/medium weights, no kid DNA): data from `useShieldSocket()` (`trustTrap`, `arcade`, `connected`) through `parentView`. Header: icon tile (sky bg, primary chat-shield icon) + "Safety Arcade · Trust Trap" + subtitle · right: chip "● Synced <1s · Local" (green dot, `connected`) or "● Offline · showing last sync" (grey) + round ↗ link to `/arcade` (`target="_blank" rel="noopener"`, `aria-label="Open the Safety Arcade"`). Metrics strip (`bg-canvas` rounded-2xl, 4 columns with dividers): "62 /100" + "Safety Literacy Score" + thin primary bar · "1/5 Chats completed" · "2/9 Tactics recognised" · "3/4 Smart choices (last chat)"; empty → light grey "—". Played: two chip groups "Recognised" (Soft Sky `#EAF2FF` text navy + ✓) and "Still to practise" (canvas grey) · "Recent" rows (canvas bg rounded-2xl: avatar or medal 32, text, Soft Sky tactic tag, time right, regular sans not mono) · Not played: empty box (refresh icon tile, "No Trust Trap chats yet", "When your child plays, the tactics they learn will show up here."). Always: "Talk about it" sky box (chat icon, label, quoted starter, "Next idea ▸") · footer lock icon + "Practice chats are fictional. Nothing from your child's real chats is shown." + right "{coins} Shield Coins · {n} badge(s)" (only when played). **Placement:** in `ControlRoom.tsx`, the left `lg:col-span-2` column, after `<BedtimeCard/>`. Tactic tags are Soft Sky, never amber (amber reads as "High" severity in the parent UI).

### 6.7 SVG art API (Worker C, `components/arcade/art/`)
```tsx
<Character id: TrustTrapChatId; expression?: Expression; pose?: Pose; talking?: boolean; height?: number; className?: string />
<Avatar id: CharacterId; size: number; ring?: 'yellow' | 'none'; online?: boolean />   // head-and-shoulders crop of the same SVG
<Arc expression?: ArcExpression; pose?: ArcPose; height?: number />
<Backdrop id: BackdropId />                       // fills 864×824
<BadgeMedal id: TrustTrapBadgeId; earned: boolean; size: number />
<TacticIcon id: TrustTrapTacticId; size: number /> // the 9 icons
<Icon name: IconName; size?: number; className?: string />
<TurboCardArt/> <PhotoCardArt/> <TrustTrapCardArt/>
```
Construction rules (cast sheet): one `viewBox="0 0 300 600"` for all humans/Nova so scale matches Zap; rounded-rectangle head (rx 40), pill limbs, dot eyes (r 7, `#141619`), bold rounded brow bars, swappable mouth shapes (filled paths, no strokes as outlines), **two-tone rule**: each part = base fill on the left half + one darker shade on the right half (a second path clipped to the right half). Solid fills only: **no outlines, no gradients, no textures, no filters**. Parts are separate `<g>`s (`head`, `brows`, `eyes`, `mouth`, `torso`, `armL`, `armR`, `legs`, `prop`) so expression/pose swaps change only the relevant group.
- **Zap:** skin `#C98A5B`/`#A86E44`; backwards cap teal `#0E9AA7`/`#097680` with yellow band `#FFC72C`; teal hoodie same teal pair, yellow chest stripe `#FFC72C`, purple collar `#7C5CE6`; teal trousers; shoes `#2A2140` with white soles. Prop: gamepad `#2A2140` with sky `#96C2FF` cross and yellow button.
- **Riya (~11):** skin `#DDA67C`/`#C68A5E`; dark hair `#2B1D1A` with a short fringe and **two ear-level curly puffs** (clusters of circles at the sides, not on top) with teal bands `#0E9AA7`; mustard tee `#E0A82E`/`#BF8A1B` with a white star; purple cross-body strap `#7C5CE6`; jeans `#3A4A6B`/`#2C3A57`; purple shoes. Prop: handheld console `#2A2140` with screen `#4FD1C5`.
- **Nova Tutor:** rounded robot, body `#96C2FF`/`#6BA4F5`; dark screen face `#141619` with cyan `#4FD1C5` dot eyes and a cyan mouth (expressions change only the screen face: kind smile, talking, calm line, concerned); antenna with a yellow star `#FFC72C`; chest panel; navy feet `#1E3A8A`. Prop: yellow pencil `#FFC72C` with tan tip `#F4C98A` and graphite `#141619`.
- **Max (~13):** skin `#8D5534`/`#6E3F24`; curly hair `#1F1410` (circle cluster); striped tee `#2A9D8F` / `#FFF6E5`; jeans navy; teal shoes with white soles. Prop: skateboard deck `#2A9D8F` with `#F4845F` underside stripe and dark wheels.
- **Sky (~13):** skin `#C08256`/`#A26A42`; dark bob `#2B1D1A` with a yellow clip `#FFC72C`; lavender hoodie `#A78BFA`/`#8B6CE0` with two white cloud shapes; jeans navy; lavender shoes. Prop pose: one finger to lips ("shh") + phone `#2A2140` in the other hand. Keep her warm and friendly, never menacing; "sly" is a small smirk, not a scowl.
- **Arc:** shield body `#1A75FF` left / `#1258CC` right, rim `#96C2FF`; white brow bars; white eye rings with navy `#163A7A` pupils; white open smile; stubby `#1A75FF` limbs with `#96C2FF` round hands/feet. Poses: stand, wave, point, cheer (both arms up), thumbs (thumb up), sign (holds a small cream tip sign).
- **Expressions (humans):** happy (D-shaped smile), talking (open oval), neutral (short bar), sly (asymmetric smirk + one raised brow), worried (inverted curve, brows tilted up in the middle), surprised (small O, raised brows). Riya/Nova have no "sly" in the sheet: map `sly` → `neutral` for them.
- **Medals:** amber ring `#FFC72C` (r 60), inner disc in the badge colours (§3.7) with the two-tone split, two ribbon tails below in the shade colour; earned → plus a flat halo circle `#FFC72C` at 25 % opacity behind; locked → ring `#D6E6FF`, disc `#EAF2FF`, icon and ribbons `#96C2FF`.
- **Backdrops** (all flat bands, warm, never scary; purple wall family `#4B3A6E`/`#3E3260`; floor `#E2A877`/`#D69462`; foreground dark leaves `#1E1833` in a corner):
  - `corridor` (Riya, also default Inbox): teal and mustard lockers, sunset window (bands `#FF9A6B`, `#FFB98A`, `#FFD9A0`, sun `#FFE08A`, purple hills), corkboard `#7A5430` with star / music note / pentagon cards, water cooler (sky bottle), plant in a `#D9845A` pot, dark backpack silhouette foreground.
  - `gaming-corner` (Zap): sunset window left, two posters (car, sun), wooden desk `#D98C5F` with a monitor showing a racing game, speaker, purple beanbag `#7C5CBF`, teal oval rug `#2C8FA0`, plant.
  - `study-desk` (Nova): slightly bluer wall `#45417A`, big window with a warm afternoon sky, bookshelf with colourful books, desk with a tablet showing a fraction pie (½ and ¼ in sky/yellow), pencil cup, desk lamp `#FFC72C`, small globe.
  - `skate-park` (Max): sunset sky in flat bands (`#FF9A6B`, `#FFC08A`, `#FFE0A3`), sun `#FFE08A`, purple hills `#6B4F9A`, quarter-pipe ramp `#5B6BBF`/`#4A59A8`, wooden bench `#8D5534`, teal trees, path `#D9A06C`.
  - `bedroom-night` (Sky): wall `#3B2E66`, window with night sky `#2A2350`, yellow star dots and a crescent moon `#FFE08A`, warm lamp with amber shade `#FFC72C` and a flat lighter wall circle `#4A3C7A` as glow, bed with lavender blanket `#A78BFA`, fairy lights, plush toy, rug. Cosy, not spooky.
  - `library-nook` (Library): sunset city window top-left, tall bookshelf with colourful books, floor lamp with amber shade, plant (the Trap Board is a UI component on top).
  - `arcade-room` (Hub): purple wall, string of white/yellow bulbs on a dark cord across the top, sunset city window top-right, wooden shelf top-left for Arc, two arcade-cabinet silhouettes behind the cards, teal rug, plant.
- **No red anywhere in kid screens:** no Tailwind `red-*`/`rose-*`/`pink-*`, no hex with hue 345°–10° and saturation > 50 %. Oranges/peaches/coral from the cast sheet (`#FF9A6B`, `#F4845F`, `#D9845A`) are fine. Green only for ✓ and "Online".

### 6.8 Styles, motion, keyboard, accessibility (Worker C)
- `globals.css` `@theme` additions: `--color-arc-cream: #fff6e5; --color-arc-border: #7a5430; --color-arc-amber: #ffc72c; --color-arc-amber-soft: #fff0c2; --color-arc-highlight: #ffe58a; --color-arc-btn: #1464e6; --color-arc-btn-hover: #1258cc; --color-arc-hud-dark: #0f2a5e; --color-arc-soft-sky: #eaf2ff; --color-arc-letterbox: #0b1a3a; --color-arc-muted: #5b6475;`
- Kid type: titles 40–48/800, headings 28–36/800, body ≥ 20/500, nothing < 16 px (key hints 16 px mono). Numbers (coins, x/5, x/4, x/9, score) use `font-mono`. White text only on `#1464E6`/`#1258CC`/HUD navy. Cream overlay cards: `#FFF6E5`, 1 px `#7A5430` border, radius 32, shadow `0 24px 48px rgba(11,26,58,.35)`. Buttons: 64 px tall, radius 20, label 24/700; primary `#1464E6` (hover `#1258CC`); secondary white with 2 px `#163A7A` border, navy text. Focus ring: 3 px `#FFC72C` outline, offset 2.
- StreakMeter: 5 segments 40×20 radius 10, filled `#FFC72C`, empty `#3B5A99`, inside a `#0F2A5E` pill, label "Trust Streak" + mono "n/5". CoinChip: `#FFC72C` pill, coin icon, mono 24/700 ink.
- Motion (CSS keyframes in `globals.css`): bubble enter (8 px up + fade, 200 ms); typing dots; card pop (scale .96→1 + fade, 220 ms); character idle bob (2 px, 3 s loop) and blink (every ~4 s); mouth flap (alternate talking/expression mouth every 160 ms while `talking`); coin fly (5 coins from the report stat to the HUD chip, 700 ms) + chip pulse; confetti (24 pieces, 1.2 s, colours amber/sky/teal/lavender); shield wall (hex tiles fade in, 400 ms); sunburst slow spin (20 s). **`@media (prefers-reduced-motion: reduce)`:** no transforms, no loops, no confetti/coin fly (static sparkles instead), fades ≤ 150 ms, typing delay 0.
- Keyboard (via `useKeys`, only when the matching UI is visible): `1–4` choose action; `H` hint; `Space`/`Enter` advance lines and "Next ▸"; `R` Try again; `Enter` Continue / report primary / "Awesome!" / "Let's go!"; `Esc` pause (chat) or close the open panel/overlay (not on Trap Spotted); `←`/`→` Library prev/next.
- Accessibility: real `<button>`/`<a>` everywhere; icon buttons have `aria-label`; overlays `role="dialog" aria-modal="true"` with focus moved to the primary button and restored on close; transcript `role="log"`; decorative SVG `aria-hidden`; characters get `role="img" aria-label="{name}"`.
- Sound cues: line reveal `pop`; me bubble `send`; smart `smart`; okay `okay`; miss `miss`; report/coins `coin`; badge `badge`; button taps `tap`; card open `whoosh`.

### 6.9 Dashboard tests (Worker B, write first)
- `trustTrapContent.test.ts`: `CHATS` has the 5 ids, name/app/safe equal `TRUST_TRAP_CHATS`; each chat has 4 beats, each with ≥ 1 line and an npc last line; every decision has all 4 options with non-empty feedback, `reply` present for reply/verify; trap decisions have `highlight` ⊂ last npc line; hints ≤ 16 words; feedback ≤ 25 words; no text contains `http`; `preview` is a prefix of a beat-1 npc line; `TACTICS` has 9 entries in `TRUST_TRAP_TACTIC_IDS` order, `highlight` ⊂ `quote`, `chatId` matches `TRUST_TRAP_CHAT_TACTICS`, and each `do` action is `smart` in at least one key decision tagged with that tactic; `BADGES` has 6 in id order; `STARTERS` has 6.
- `trustTrapEngine.test.ts`: start shows line 0; advance reveals lines then `decide`; smart choice → me bubble, streak +1, `feedback`; okay → streak unchanged; miss → draft, streak 0, `spotted` with variant trap (Zap) / gentle (Riya); tryAgain removes the draft and blocks the tried action; continue adds the continue line and moves to the next beat; trap block at beat < 3 adds the practice line, at beat 3 does not; Riya/Nova outro plays before `done`; a full Zap run ends `done` and `resultAttempts` equals the picks; inapplicable events return the same object; `stageLook` cases.
- `arcadeSelectors.test.ts`: inbox statuses and Sky lock/unlock; `defaultSelected`; `nextChatId` order, wrap and `null`; hub card states and `lastPlayed`; library cards found/recognised/chatLocked; `reportView` both variants, end tags and offline sync line; `spottedView` primary + secondary tags and `tryList` = smart actions; `activityText` three kinds; `parentView` empty (all null, "Not played yet") and active (chips with "+n more", recent ≤ 3, plural "badges").
- `arcadePersistence.test.ts` (in-memory KV, fake api): corrupt mirror → empty; settings defaults; submit online → server snapshot, synced; offline → queued, local report, not synced; 409 → not queued, mirror unchanged; flush stops at offline and resumes, drops 4xx.
- `socketState.test.ts`: `arcade` with `trustTrap` sets both; without keeps the old `trustTrap`; `arcadeLoaded` sets both. `api.test.ts`: the 3 new calls hit the right URL/method and send no token.

---

## 7. Work split (three workers, disjoint files)

Workers never commit or touch git; the lead handles branches and PRs. All three work in the same checkout. Before starting, every worker reads `CLAUDE.md`, this spec, and views the PNGs listed for their part.

### Dependency order and interfaces
1. **Worker A** writes `packages/shared/src/trustTrap.ts` **first** (types + key + functions, §4), then the backend. Workers B and C code against §4/§6 signatures immediately; they run tests/lint once A's shared file exists.
2. **Worker B** owns everything in `lib/arcade/**`, the 4 edited lib files and the tests. Its exports (§6.2–6.5) are the only interface C uses.
3. **Worker C** imports from `@shieldarc/shared` and `@/lib/arcade/**` only; it never edits a `lib/` file. If C needs a selector that doesn't exist, C asks the lead, who asks B (no workarounds inside components that duplicate game rules).

### Worker A — Contract + Backend
- **Edit:** `packages/shared/src/arcade.ts`, `packages/shared/src/messages.ts`, `packages/shared/src/index.ts`, `packages/shared/test/messages.test.ts`, `apps/backend/src/db.ts`, `apps/backend/src/server.ts` (register routes), `apps/backend/src/system.ts`, `apps/backend/src/routes/system.ts`, `apps/backend/test/hub.test.ts`, `apps/backend/test/llmWiring.test.ts`, `apps/backend/test/system.test.ts`, `apps/backend/test/db.test.ts`.
- **Create:** `packages/shared/src/trustTrap.ts`, `packages/shared/test/trustTrap.test.ts`, `apps/backend/src/arcadeStore.ts`, `apps/backend/src/routes/arcade.ts`, `apps/backend/test/arcade.test.ts`.
- **Accept:** every test in §4.7 and §5.4 written first and passing; existing tests still green; contract changes are additive only (no existing field removed/renamed/tightened).
- **Run:** `npm test -w @shieldarc/shared`, `npm test -w @shieldarc/backend`, `npm run lint -w @shieldarc/shared`, `npm run lint -w @shieldarc/backend`. Smoke: `npm run dev`, then `curl http://127.0.0.1:4000/api/arcade/trust-trap` and a POST from §5.4 case 2; paste output.

### Worker B — Game logic + Content + persistence
- **Create:** `apps/dashboard/lib/arcade/types.ts`, `lib/arcade/trustTrap/{content,tactics,badges,starters,copy,engine,selectors}.ts`, `lib/arcade/persistence.ts`, `lib/arcade/ArcadeProvider.tsx`, `test/{trustTrapContent,trustTrapEngine,arcadeSelectors,arcadePersistence}.test.ts`.
- **Edit:** `apps/dashboard/lib/api.ts`, `lib/socketState.ts`, `lib/ws.tsx`, `lib/controlRoom.ts`, `test/socketState.test.ts`, `test/api.test.ts`.
- **Accept:** §6.9 tests written first and passing; content is word-for-word §3; no React in `engine.ts`/`selectors.ts`/`persistence.ts`; no `Date.now()`/`Math.random()` inside pure modules (inject `now`); `ArcadeProvider` never throws on a down backend.
- **Run:** `npm test -w @shieldarc/dashboard`, `npm run lint -w @shieldarc/dashboard`.

### Worker C — UI + Art
- **Create:** `apps/dashboard/app/arcade/**` (6 files, §6.1), `components/TrustTrapCard.tsx`, `components/arcade/**` (§6.6), `components/arcade/art/**` (§6.7).
- **Edit:** `apps/dashboard/components/AppShell.tsx`, `components/ControlRoom.tsx`, `app/globals.css`.
- **View before building:** every PNG in `sheildArcGames/` for the screen being built, and the Cast Sheet for all art.
- **Accept:** screens match the PNG layouts within reason, with §2/§3 behaviour and copy; no red; no text < 16 px in kid screens; keyboard map works; reduced motion honoured; no remote URL anywhere; `/arcade` shows no Control Room header/nav and needs no PIN; the parent card appears in the Control Room (after PIN) and updates live when a chat finishes in another tab.
- **Run:** `npm run lint -w @shieldarc/dashboard`, `npm test -w @shieldarc/dashboard`, `npm run build -w @shieldarc/dashboard` then `npm run check:offline`. Manual smoke (write results for the PR): (1) fresh state → Hub first-visit, Trust Trap "New!"; (2) Inbox opens How to Play once; (3) play Zap with one miss → Trap Spotted → Try again; finish → report, coins fly, Password Guardian pop-up; (4) Riya: Block → gentle card; (5) Nova: verify at decision 3 → Smart Checker; (6) Sky locked until 3 chats; (7) Library shows found/hidden cards and "Go to Max's chat"; (8) stop the backend, finish a chat → "Saved on this computer…", restart backend → queue flushes, parent card updates; (9) Control Room card in both states, ↗ opens `/arcade`; (10) resize window → letterbox scaling; (11) DevTools reduced motion; (12) Hard toggle toast; (13) mute persists after reload.

---

## 8. Screen notes not obvious from the PNGs
1. Chat-scene PNGs show no outer frame: all arcade screens **do** use the dark navy frame (§1).
2. Mock numbers (62/100 with one chat, +40/+30, coins 120/150/160/180) are illustrations; real values follow §2.3.
3. Hub greeting is "Hi there!" with an Arc avatar (PNG shows "Hi, Aarav!" and a child face).
4. Hub shows **6** badge slots (PNG shows 5).
5. Hub tile label is "Day streak" (PNG "Streak") to separate it from the in-game Trust Streak.
6. Turbo Shield and Photo Clue cards show "Coming soon" (PNG shows Play buttons and "Best: 1,240").
7. Pause/Settings panel, Badges "See all" page and Coming-soon cards have no PNG: build them per §3.9/§6.6 in the same cream-card style.
8. Hub's "Last played" ribbon only on Trust Trap and only after it was played.
9. The Trap Library hidden-card PNG contains a grey design note ("Sky's cards: button becomes a disabled…"): it is an instruction (implemented in §3.9), **not** on-screen text.
10. Parent card: times are regular sans (not mono); tactic tags Soft Sky (not amber).

---

## 9. Persistence summary
| Data | Where | Notes |
|---|---|---|
| Profile, Trust Trap state, runs | backend SQLite (§5.1) | source of truth |
| Mirror of the snapshot + offline queue | `localStorage['shieldarc.arcade.v1']` | replaced by server data whenever the queue is empty |
| Settings (mute, seen How to Play, Easy/Hard view) | `localStorage['shieldarc.arcade.settings.v1']` | child device only |
| Live chat in progress | React state only | leaving mid-chat discards it |

---

## 10. Git plan (lead)
1. `b/arcade-contract` → draft PR `[contract] Trust Trap arcade contract` (packages/shared only), base `main`. Tell Lokesh (shared contract; extension unaffected).
2. `b/arcade-backend` off 1 → `[A1] Arcade backend: tables, routes, broadcast`.
3. `b/arcade-trust-trap` off 2 → `[A4] Trust Trap, Arcade Hub, parent card` (dashboard).
Squash-merge in that order, retargeting as each lands. Tick plan 02 A1/A4 items and add README credits ("characters and backdrops: original hand-built SVG") in the last PR.

## 11. Commands
`npm ci` (never `npm install`; no new dependency) · `npm test` · `npm run lint` · `npm run check:offline` (after `npm run build -w @shieldarc/dashboard`) · `npm run dev` → `http://localhost:3000/arcade` (child) and `http://localhost:3000` (parent, PIN from `SHIELDARC_PIN`).

## 12. Risks and open questions
- **Plan 02 deviations (chosen to match the code and the user's decisions):** Trust Trap results go to `POST /api/arcade/trust-trap/result` with an answer-key payload instead of the generic `GameResultPayload` (`POST /api/arcade/result` and `/api/arcade/unlock` wait for Turbo Shield, since an unused child write path would be untested surface); content is typed TS, not `scenarios.json`; the Literacy Score is Trust-Trap-only until other games ship.
- **Demo reset now clears arcade progress** and broadcasts `arcade`, which changes two existing order tests and the reset confirm text. If Dishant wants arcade progress to survive demo resets, drop §5.3's reset part (one-line revert).
- **Next 16 `cacheComponents` + `[chatId]`:** if the build rejects the dynamic route, use the five static folders (§6.1).
- **Child routes are unauthenticated writes** (by design: `/arcade` has no PIN). Worst case someone on the same machine inflates fictional coins; the answer key and validation prevent impossible results, and nothing real is exposed.
- **Mid-chat streak:** the Trust Streak is only saved when a chat is finished; a child who quits mid-chat keeps the old streak (deliberate: simple and forgiving).
- **Emoji** in chat lines render with the Windows system emoji font (local, offline). On a machine without it they show as boxes; acceptable for a Windows-only product.
