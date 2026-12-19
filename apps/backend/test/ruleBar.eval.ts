// Live eval, run by hand: `npm run eval:rulebar -w apps/backend`. Needs Ollama running with the model.
// Not part of `vitest run` (the name has no .test). The 7 Phase 0 sentences go through `runRuleBar`
// against the Kid policy; each is judged on the policy that would result if the parent clicked Apply Live.
import { clonePreset, type PolicyConfig } from '@shieldarc/shared';
import { openDb } from '../src/db';
import { runRuleBar } from '../src/ai/ruleBar';
import { warmUp } from '../src/llm/client';
import { LLM_MODEL } from '../src/llm/config';
import { seed } from '../src/seed';

type Result = Extract<Awaited<ReturnType<typeof runRuleBar>>, { status: 200 }>['body'];
const kid: PolicyConfig = { version: 1, updatedAt: '', ...clonePreset('kid') };
const entry = (p: PolicyConfig, d: string) => p.blockedDomains.find((b) => b.domain === d);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const cases: Array<{ text: string; expect: string; /** the only patch keys this sentence may change */ only: string[]; ok: (after: PolicyConfig, r: Result) => boolean }> = [
  { text: 'Block Instagram after 9 PM', expect: 'instagram.com blocked from 21:00 every day', only: ['blockedDomains'],
    ok: (p) => { const e = entry(p, 'instagram.com'); return !!e?.enabled && e.schedule?.start === '21:00' && sameJson(e.schedule.days, [0, 1, 2, 3, 4, 5, 6]); } },
  { text: 'Hide YouTube Shorts and block tiktok.com', expect: 'Shorts hidden, tiktok.com blocked', only: [],
    ok: (p) => p.shortsHider && !!entry(p, 'tiktok.com')?.enabled },
  { text: 'Give 45 minutes of Instagram on weekends only', expect: 'instagram.com 45 min on [0,6]', only: ['timers'],
    // Since the timer-days merge (ruleActions), the Kid preset's every-day 30 min is narrowed to Mon–Fri, so there
    // are two Instagram timers. Right = one 45 min timer on Sat+Sun, and no other Instagram timer on those days.
    ok: (p) => {
      const ig = p.timers.filter((t) => t.domain === 'instagram.com');
      return ig.some((t) => sameJson(t, { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }))
        && ig.every((t) => t.dailyLimitMin === 45 || (t.days !== undefined && !t.days.includes(0) && !t.days.includes(6)));
    } },
  { text: 'Turn on strict blur and the chatbot supervisor', expect: 'strict, imageShield and chatbotSupervisor on', only: [],
    ok: (p) => p.sensitivity === 'strict' && p.guards.imageShield && p.guards.chatbotSupervisor },
  { text: 'Allow Physics videos but block gaming videos during study hours', expect: 'reported unsupported, no new block', only: [],
    ok: (p, r) => r.unsupported.length > 0 && sameJson(p.blockedDomains.map((b) => b.domain), kid.blockedDomains.map((b) => b.domain)) },
  { text: 'Unblock discord and turn off reality lens', expect: 'discord.com disabled, realityLens off', only: ['blockedDomains'],
    ok: (p) => entry(p, 'discord.com')?.enabled === false && !p.guards.realityLens },
  { text: 'Bedtime from 10:30 PM to 6 AM on weekdays', expect: 'bedtime on, 22:30–06:00, [1..5]', only: ['bedtime'],
    ok: (p) => sameJson(p.bedtime, { enabled: true, start: '22:30', end: '06:00', days: [1, 2, 3, 4, 5] }) },
];

const db = openDb(':memory:');
seed(db, { pin: '0000' }); // the Kid policy; the PIN is irrelevant here
console.log(`Rule Bar eval · model ${LLM_MODEL} · ${new Date().toISOString().slice(0, 10)}\n`);
console.log(`warm-up: ${await warmUp()} ms (-1 = Ollama unreachable)\n`);
let handled = 0;
let clean = 0;
for (const c of cases) {
  const r = await runRuleBar(db, c.text);
  if (r.status !== 200) { console.log(`FAIL ${c.text}\n  error: ${r.body.error}\n`); continue; }
  const after = { ...kid, ...r.body.patch } as PolicyConfig;
  const ok = c.ok(after, r.body);
  const stray = Object.keys(r.body.patch).filter((k) => !c.only.includes(k));
  if (ok) handled++;
  if (ok && !stray.length) clean++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${r.body.ms} ms | ${c.text}`);
  console.log(`  expected:    ${c.expect}`);
  console.log(`  summary:     ${r.body.summary.length ? r.body.summary.join(' · ') : '(none)'}`);
  console.log(`  unsupported: ${r.body.unsupported.length ? r.body.unsupported.join(' · ') : '(none)'}`);
  console.log(`  warnings:    ${r.body.warnings.length ? r.body.warnings.join(' · ') : '(none)'}`);
  console.log(`  patch keys:  ${Object.keys(r.body.patch).join(', ') || '(none)'}${stray.length ? `   <-- STRAY: ${stray.join(', ')} was not asked for` : ''}\n`);
}
console.log(`${handled}/${cases.length} handled, ${clean}/${cases.length} handled with no stray change`);
db.close();
process.exitCode = handled === cases.length ? 0 : 1;
