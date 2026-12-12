# 03 — ShieldArc Safety Arcade: Product & Design Spec

- **Status:** Locked (Hackathon Fast-Mode: **Easy Mode Ages 8–12 ONLY**)
- **Decision:** [08-safety-arcade-games.md](../decisions/08-safety-arcade-games.md) (D36–D40)
- **Host:** Local Next.js web portal (`apps/dashboard/`), 100% offline-capable

---

## 1. Shared Arcade Shell & Economy

- **Hub Route (`/arcade`):** Displays player's **Shield Coins**, **Safety Literacy Score (0–100)**, current **Streak**, earned **Badges**, and cards for all 3 games in build order.
- **Unified Progression Economy:**
  - **Shield Coins:** Earned in all 3 games; spent in Turbo Shield's Vehicle Garage (and future V2 cosmetics).
  - **Safety Literacy Score:** Weighted rolling average across the 3 games' accuracy/reflex/trust metrics, synced to `http://127.0.0.1:4000` and surfaced on the Parent Dashboard.
  - **Play-to-Earn Hook (Feature-Flagged):** Behind `ENABLE_ARCADE` (D8). When enabled, completing a run with ≥ 70% accuracy can grant a `+10m` Instagram bonus request; when `false`, the core **Ask Parent** loop is completely unaffected.
- **Offline & Font Rule:** Bundle `Plus Jakarta Sans` locally (`next/font/local` or `@fontsource-variable/plus-jakarta-sans`) and all SVGs/audio locally. Zero external CDNs.

---

## 2. Game 1 (Build First — Most Difficult): Turbo Shield *(High-Speed 3-Lane Racer)*

- **Core Loop (Easy Mode · Ages 8–12):**
  - 60 FPS HTML5 Canvas 3-lane highway racer (`ArrowLeft/Right`, `A/D`, or screen tap).
  - Guaranteed-solvable waves spawn 3 road gates: **1 verified safe lane + 2 tempting trap lanes**.
  - **Safe gates:** Boost speed, build combo streaks, award Shield Coins (`+10` base × combo multiplier).
  - **Trap gates:** Crack 1 of 3 energy-shield bars and flash a 1-line plain-English safety tip (`< 12` words).
  - **Run End:** ~60-second timer completes or all 3 shields deplete.
- **Easy Mode Content:** Bright, upbeat arcade highway, friendly driving speed, obvious bait gates (*"FREE 10,000 COINS!"*, *"CLICK FOR SECRET VIDEO!"*, *"5 VIRUSES FOUND!"*) vs. calm verified lanes (*"Official Game Store"*, *"Verified Help Page"*). Zero scary or explicit vocabulary.
- **Deferred (V2 — Hard Mode 13–16):** Dark neon cyber highway, higher speed, uniform neutral-tech gate frames, subtle lookalike URLs (`instagrarn-login.xyz`), fake giveaway portals.
- **Vehicle Garage:** **Street Racer** (free starter), **Neon Hover-Bike** (60 coins), **Cyber-Drone** (150 coins). In **Judge Demo Mode**, the run timer shortens from `60s` to `20s` with a `2x` coin multiplier for fast live stage demos.
- **Safety Tie-In:** Reinforces split-second clickbait and popup skepticism (aligns with ShieldArc's **Lookalike Banner** & **Reality Lens**).

### Turbo Shield — Design in Stitch (UI Screens & Overlays)
- [ ] **1. Start & Difficulty Screen:** Landing screen wrapping the game canvas, featuring the Turbo Shield logo, an Easy (Ages 8–12, active) versus Hard (Ages 13–16, disabled "Coming Soon" for hackathon fast mode) mode toggle, current Shield Coins balance, best score badge, a prominent Play button, and a quick Garage button. Clean, responsive, and consistent with ShieldArc's visual identity.
- [ ] **2. Vehicle Garage Modal:** Clean modal or drawer showing all three unlockable rides: **Street Racer** (free starter), **Neon Hover-Bike**, and **Cyber-Drone**. Each card needs a vehicle preview, coin unlock price, locked/unlocked/equipped badge, and one-tap select button. Compact so players can unlock rides and jump straight back into a race.
- [ ] **3. In-Game HUD & Tip Banner:** Lightweight transparent top overlay over the canvas that never blocks incoming road gates. Includes a three-bar shield health meter, sixty-second countdown timer, live score, combo streak badge, Shield Coins counter, and mute/pause buttons, plus a slim top toast bar that flashes one-line safety tips after trap hits.
- [ ] **4. Post-Race Summary Screen:** End-of-run results card showing final score, Clickbait Reflex accuracy percentage, best combo streak, and Shield Coins earned. Includes a compact **"Traps to Remember"** list summarizing any missed bait gates in one line each, a **"Synced to Parent Dashboard"** status badge, plus crisp **Play Again** and **Open Garage** buttons.

### Turbo Shield — Pre-Assets to Prepare Before Coding (Sprites, Data & Offline Files)
- [ ] **1. Three Top-Down Vehicle Sprites (SVG/PNG):** Three crisp top-down vehicle graphics on transparent backgrounds: sporty **Street Racer**, sleek **Neon Hover-Bike**, and futuristic **Cyber-Drone**. Exported facing straight up at consistent dimensions (~`128x192` px) with an optional glowing energy-shield ring state so Canvas animations, lane tilts, and hit flashes render smoothly.
- [ ] **2. Highway Visual Theme (Easy Mode Active; Hard Mode Deferred to V2):** Define color palette and roadside accents for the **Easy Mode** track—a bright, upbeat arcade road with crisp lane dividers and friendly cyan glow. Record the dark-navy cyber highway with subtle neon grid rails strictly as a deferred V2 spec so we don't build unused tracks during the hackathon.
- [ ] **3. Gate Frames & Shield Coin Sprites:** High-contrast Easy Mode gate banner templates sized to span one highway lane without clipping text, using friendly visual cues, plus one crisp glowing **Shield Coin** icon. *(Uniform neutral-tech Hard Mode frames deferred to V2.)*
- [ ] **4. Feedback Effects & Local Icon Pack:** Locally bundled SVG icons for shields (full and cracked), coins, padlocks, trophy medals, verified checkmarks, warning triangles, pause, and sound toggles—zero external icon CDNs so Airplane Mode never breaks. Also include simple red screen-edge flash and blue turbo-boost trail specs for instant visual feedback on Canvas.
- [ ] **5. Curated Gate & Tip Content Bank (`waves.json`):** Write **15–20 curated Easy Mode safe-versus-trap gate sets** before coding (fake free coins, urgent virus warnings, mystery links), pairing every single trap with a short, plain-English safety tip under 12 words for instant reading. *(Hard Mode lookalike-URL wave sets deferred to V2.)*
- [ ] **6. Offline Audio & Local Font Bundle:** Six short, punchy sound effects—**lane swerve, coin pickup, safe-gate boost, shield crack, vehicle unlock, and race finish**—either as tiny local `.mp3` files or synthesized Web Audio API tones so nothing fetches online. Bundle local **Plus Jakarta Sans** font files inside the project so every Canvas label and Stitch screen renders offline.

---

## 3. Game 2 (Build Second — Medium Difficulty): Photo Clue Detective *(Pre-Upload Privacy Scanner)*

- **Core Loop (Easy Mode · Ages 8–12):**
  - Pictorial quiz styled like a friendly social upload screen (photo + caption + simplified file-info card).
  - **Step 1:** Tap bold, clearly visible privacy leaks directly on the photo (glowing scanner box locks on + 1-line explanation).
  - **Step 2:** Check the caption and simplified file-info card (e.g., visible location tag or *"nobody is home"* caption).
  - **Step 3:** Make the final safety call: *Post Publicly*, *Close Family Only*, *Strip Private Details First*, or *Cancel Upload*.
- **Easy Mode Content:** Bright, friendly, uncluttered everyday scenes (smiling photo in front of house, school backpack on desk, park birthday) with bold clues (house number, school ID badge, street sign), no countdown clock, and an optional **Hint** button.
- **Deferred (V2 — Hard Mode 13–16):** Dark social UI, ticking timer, subtle leaks (hoodie school name, concert ticket barcode, raw EXIF coordinates).
- **Badges:** *Metadata Spotter*, *Zero Leak Pro*.
- **Safety Tie-In:** Directly trains the habit behind ShieldArc's **Pre-Upload Anti-Doxxing Shield** (EXIF GPS stripping + OCR PII check).

### Photo Clue Detective — Stitch & Pre-Asset Checklist (Easy Mode)
- [ ] **Stitch Screens:** Start/Mission Select (with disabled Hard "Coming Soon" pill), Interactive Photo Scanner + Caption/File-Info Card, and Post-Round Privacy Report.
- [ ] **Custom SVG/Local Pictorial Scenes (4–6 rounds):** Everyday scenes with percentage-based clickable hitboxes (so targets never drift across screen sizes).
- [ ] **Content Bank (`rounds.json`):** 4–6 Easy Mode rounds with hotspot coordinates, 1-line explanations, caption/metadata clues, and correct final safety call.

---

## 4. Game 3 (Build Third — Least Difficult): Trust Trap Simulator *(AI & Stranger Chat Defender)*

- **Core Loop (Easy Mode · Ages 8–12):**
  - Pure-React interactive messaging simulator powered by branching JSON dialogue trees and short realistic typing indicators.
  - Mixes genuinely safe chats (friendly study helper, normal gaming classmate) with obvious manipulation so players cannot win by blindly spamming Block.
  - **Actions:** *Reply Normally*, *Ask to Verify*, *Set a Boundary*, *Block & Report*, *Tell a Trusted Adult*.
  - Risky choices escalate one safe step before pausing to highlight the tactic.
- **Easy Mode Content:** Warm, friendly cartoon-style chat UI with clear, age-appropriate tricks (promising 10,000 free game coins for a password, asking for school name/home address, *"keep this secret from your parents"*) + friendly side tips.
- **Deferred (V2 — Hard Mode 13–16):** Dark-mode AI chat & social inbox with subtle emotional isolation and fake brand-recruiter giveaways.
- **Post-Round Output:** Compact **Trust Report** naming exact tactics spotted (*Password Scam*, *Secrecy Trap*, *Info Phishing*), Trust Streak, Shield Coins, and Safety Literacy sync.
- **Safety Tie-In:** Directly reinforces ShieldArc's **AI Chatbot Supervisor**.

### Trust Trap Simulator — Stitch & Pre-Asset Checklist (Easy Mode)
- [ ] **Stitch Screens:** Chat Inbox / Scenario Picker (with disabled Hard "Coming Soon" pill), Cartoon Chat UI with typing indicator & action bar, and Post-Round Trust Report.
- [ ] **Local Avatars & Icons:** 4–6 local SVG character avatars + tactic badge icons.
- [ ] **Content Bank (`scenarios.json`):** 4–6 Easy Mode branching JSON dialogue trees (mix of safe & manipulative chats).
