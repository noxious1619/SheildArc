# 02 — Safety Arcade Implementation Plan (Hackathon Fast-Mode)

- **Decision:** [08-safety-arcade-games.md](../decisions/08-safety-arcade-games.md) (D36–D40)
- **Spec:** [03-safety-arcade-spec.md](../plans/03-safety-arcade-spec.md)
- **Scope:** **Easy Mode (Ages 8–12) ONLY**. Hard Mode (`'hard'`) is typed for V2 readiness but not seeded or built.

---

## 1. Monorepo Folder Structure

```text
packages/shared/src/
  arcade.ts                  # Zod schemas + TS types (ArcadeProfile, GameResultPayload, etc.)

apps/backend/src/
  routes/arcade.ts           # GET /api/arcade/profile, POST /api/arcade/result, POST /api/arcade/unlock
  arcadeStore.ts             # Additive SQLite queries (node:sqlite)

apps/dashboard/              # Next.js 16 App Router (no src/)
  app/arcade/
    page.tsx                 # Shared Arcade Hub (Shield Coins, Literacy Score, 3 game cards)
    turbo-shield/page.tsx    # Game 1: HTML5 Canvas 3-lane racer + Garage modal
    photo-clue/page.tsx      # Game 2: Pictorial pre-upload privacy scanner
    trust-trap/page.tsx      # Game 3: Branching chat defender
  components/arcade/
    ArcadeShell.tsx          # Shared header, coin counter, offline audio/font provider
    TurboCanvas.tsx          # 60 FPS Canvas loop
    GarageModal.tsx          # 3-vehicle unlock/equip modal
  data/arcade/
    waves.json               # 15–20 Easy Mode Turbo Shield gate sets
    rounds.json              # 4–6 Easy Mode Photo Clue Detective rounds
    scenarios.json           # 4–6 Easy Mode Trust Trap branching dialogue trees
  public/arcade/
    sprites/                 # Top-down vehicles, coin, gate frames (SVG/PNG)
    scenes/                  # Photo Clue Detective SVG scenes
    avatars/                 # Trust Trap character SVGs
    icons/                   # Local SVG icon pack (shields, locks, checkmarks, etc.)
    audio/                   # Local .mp3 SFX (or Web Audio API synthesis module)
    fonts/                   # Local Plus Jakarta Sans .woff2 (if not via @fontsource-variable)
```

---

## 2. TypeScript Data Contracts (`packages/shared/src/arcade.ts`)

```ts
export type ArcadeDifficulty = 'easy' | 'hard'; // V2-ready; hackathon seeds 'easy' only
export type ArcadeGameId = 'turbo-shield' | 'photo-clue' | 'trust-trap';

export interface ArcadeProfile {
  shieldCoins: number;
  safetyLiteracyScore: number; // 0-100 rolling score
  currentStreak: number;
  unlockedVehicles: string[];  // e.g. ['street-racer']
  equippedVehicle: string;
  badges: string[];            // e.g. ['metadata-spotter', 'zero-leak-pro']
  updatedAt: string;
}

export interface GameResultPayload {
  gameId: ArcadeGameId;
  difficulty: ArcadeDifficulty; // always 'easy' in hackathon build
  score: number;
  accuracyPct: number;          // 0-100
  bestStreak: number;
  coinsEarned: number;
  tacticsOrTraps: string[];     // 1-line summary items for Parent Dashboard / Post-Run
}

export interface TurboWave {
  id: string;
  difficulty: ArcadeDifficulty;
  safeLane: 0 | 1 | 2;
  gates: [
    { label: string; isSafe: boolean; tip?: string },
    { label: string; isSafe: boolean; tip?: string },
    { label: string; isSafe: boolean; tip?: string }
  ];
}

export interface PhotoClueRound {
  id: string;
  difficulty: ArcadeDifficulty;
  sceneAsset: string;           // local path under /arcade/scenes/
  caption: string;
  fileInfo: { locationTag?: string; device?: string };
  hotspots: Array<{
    id: string;
    xPct: number; yPct: number; wPct: number; hPct: number;
    label: string;
    explanation: string;
  }>;
  correctAction: 'post-public' | 'close-family' | 'strip-details' | 'cancel-upload';
}

export interface TrustChatNode {
  id: string;
  sender: 'npc' | 'system';
  text: string;
  tacticTag?: string;           // e.g. 'Password Scam', 'Secrecy Trap'
  choices?: Array<{
    label: string;
    actionType: 'reply' | 'verify' | 'boundary' | 'block' | 'tell-adult';
    nextNodeId: string | null;
    isSafe: boolean;
    feedback: string;
  }>;
}
```

---

## 3. Additive SQLite Schema (`apps/backend/src/db.ts`)

Additive only — zero changes to Phase 1 tables (`kv`, `alerts`, `ledger`, `permissions`, `usage`, `pin`):

```sql
CREATE TABLE IF NOT EXISTS arcade_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shield_coins INTEGER NOT NULL DEFAULT 0,
  literacy_score INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  unlocked_vehicles TEXT NOT NULL DEFAULT '["street-racer"]',
  equipped_vehicle TEXT NOT NULL DEFAULT 'street-racer',
  badges TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arcade_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'easy',
  score INTEGER NOT NULL,
  accuracy_pct INTEGER NOT NULL,
  coins_earned INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
```

---

## 4. REST & WebSocket Sync

- `GET /api/arcade/profile` → returns `ArcadeProfile` (auto-seeds row `id = 1` if missing).
- `POST /api/arcade/result` → validates `GameResultPayload` with Zod, inserts into `arcade_runs`, updates `arcade_profile` (`shield_coins`, `literacy_score`, `current_streak`, `badges`), and broadcasts `{ type: 'arcade', profile: ArcadeProfile }` over `@fastify/websocket` (added to `ServerMsg` in `packages/shared/src/messages.ts` by a contract PR, per the team workflow in [plan 01](01-implementation-plan.md#team-workflow-read-before-every-task)) so the Parent Dashboard updates live (`< 1s`).
- `POST /api/arcade/unlock` → unlocks/equips a vehicle (`neon-hover-bike` = 60, `cyber-drone` = 150) if `shield_coins` is sufficient.
- **Audio & Autoplay:** Use synthesized Web Audio API tones (zero `.mp3` files); initialize/resume `AudioContext` on the **Play** button click.
- **Judge Demo Mode:** Shortens Turbo Shield timer from `60s` to `20s` with a `2x` coin multiplier.
- **Play-to-Earn Hook:** Only when `ENABLE_ARCADE === true` and `accuracyPct >= 70`, the client may surface a `+10m` bonus button that calls `POST /api/permissions` with `{ domain: 'instagram.com', reason: 'arcade' }`; the parent still approves it in the Control Room.

---

## 5. Phased Build Plan & Cut-Line

- **Strict Cut-Line:** Core safety deliverables (Screens 1–8, Round 1 on **2026-12-17**) are never put at risk. Arcade work lives on `feat/safety-arcade` after core gates are green.
- **Schedule (plan 01, Phase 9):** A1–A2 on 18 Dec; A3–A4 during the finale only if A1–A2 are solid. `/arcade` is a child-facing route and is **not** behind the parent PIN.
- **Lane Alignment (D30):** Dishant (Lane B) owns `packages/shared/src/arcade.ts`, `apps/backend/src/routes/arcade.ts`, and `apps/dashboard/app/arcade/*`; Lokesh (Lane A) reviews offline CSP/extension link and runs Airplane Mode smoke checks.

1. **Phase A1 — Shared Shell & Backend:** `arcade.ts` schemas, SQLite tables, `/api/arcade/*` routes, `/arcade` hub, local `Plus Jakarta Sans` + Web Audio/SFX helper.
   - [x] **Done (Dec 2026)** for Trust Trap: 3 tables, `GET /api/arcade/profile`, `GET /api/arcade/trust-trap`, `POST /api/arcade/trust-trap/result` (idempotent on `runId`, broadcasts `arcade`), Arcade Hub at `/arcade`, Web Audio SFX. `POST /api/arcade/result` and `/api/arcade/unlock` wait for Turbo Shield. Details: [03-trust-trap-build-spec.md](03-trust-trap-build-spec.md).
2. **Phase A2 — Turbo Shield (Easy):** 60 FPS Canvas 3-lane racer, `waves.json` (15–20 sets), 4 Stitch screens, Garage modal.
3. **Phase A3 — Photo Clue Detective (Easy):** Percentage-based SVG hotspot scanner, `rounds.json` (4–6 rounds), Privacy Report.
4. **Phase A4 — Trust Trap Simulator (Easy):** Pure-React branching chat UI, `scenarios.json` (4–6 trees), Trust Report.
   - [x] **Done (Dec 2026):** 5 chats (Zap, Riya, Max, Sky, Nova), Trust Report, badge pop-ups, Trap Library, Badges page, parent card in the Control Room. Content is typed TS rather than `scenarios.json`; art is original hand-built SVG. Turbo Shield and Photo Clue show "Coming soon".

---

## 6. Offline / Airplane Mode Verification Checklist

- [ ] Turn Wi-Fi **OFF** (Airplane Mode) on primary demo laptop.
- [ ] Open `http://127.0.0.1:3000/arcade` in Chrome; verify DevTools Network tab shows **0 failed requests** and **0 external domains**.
- [ ] Verify `Plus Jakarta Sans` renders in both DOM UI and HTML5 Canvas labels.
- [ ] Play 1 full run of **Turbo Shield** (Easy), unlock/equip a vehicle, and verify `POST /api/arcade/result` updates `shieldCoins` and `safetyLiteracyScore` on the Parent Dashboard.
- [ ] Play 1 round each of **Photo Clue Detective** and **Trust Trap Simulator**; confirm all SVGs, avatars, and SFX play cleanly offline.
