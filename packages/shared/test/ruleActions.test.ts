import { describe, expect, test } from 'vitest';
import { actionsToPatch, clonePreset, GUARD_IDS, KNOWN_SITES, policyPatchSchema, ruleActionsJsonSchema, ruleActionsSchema, type PolicyConfig, type RuleAction } from '../src';

const policy = (preset: 'kid' | 'teen' | 'focus' | 'senior' = 'kid'): PolicyConfig => ({ version: 1, updatedAt: '2026-12-16T00:00:00.000Z', ...clonePreset(preset) });
const run = (actions: RuleAction[], text: string, current = policy()) => actionsToPatch(current, actions, text);
const GUARD_IDS_LIST = [...GUARD_IDS];
const ALL = [0, 1, 2, 3, 4, 5, 6];

describe('plan tests', () => {
  test('invented domain not in text or alias table → unsupported, not blocked (the Phase 0 gaming.com miss)', () => {
    const r = run([{ action: 'block_site', site: 'gaming.com' }], 'block gaming videos');
    expect(r.patch).toEqual({});
    expect(r.unsupported).toEqual(["Can't block 'gaming.com': only whole sites you name can be blocked"]);
    expect(r.summary).toEqual([]);
  });

  test('block_during instagram 21:00–06:00 → blockedDomains entry with schedule; other entries unchanged', () => {
    const cur = policy();
    const r = run([{ action: 'block_during', site: 'instagram.com', start: '21:00', end: '06:00' }], 'Block Instagram after 9 PM', cur);
    expect(Object.keys(r.patch)).toEqual(['blockedDomains']);
    expect(r.patch.blockedDomains).toEqual([
      ...cur.blockedDomains,
      { domain: 'instagram.com', category: 'social', enabled: true, schedule: { start: '21:00', end: '06:00', days: ALL } },
    ]);
  });

  test('time_limit instagram 45 days [0,6] → timer {instagram.com, 45, [0,6]}', () => {
    // Since the #12 review, the Kid preset's every-day 30 min narrows to Mon–Fri (see 'review fixes').
    const r = run([{ action: 'time_limit', site: 'instagram.com', minutes: 45, days: [0, 6] }], 'Give 45 minutes of Instagram on weekends only');
    expect(r.patch.timers).toContainEqual({ domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] });
  });

  test('set_blur_strict → sensitivity strict + imageShield on', () => {
    const cur = policy('teen');
    cur.guards.imageShield = false;
    const r = run([{ action: 'set_blur_strict' }], 'Turn on strict blur', cur);
    expect(r.patch).toEqual({ sensitivity: 'strict', guards: { ...cur.guards, imageShield: true } });
  });

  test('removing all blocks without explicit wording → warning, empty patch (Review Focus #4)', () => {
    const r = run([{ action: 'unblock_site', site: 'tiktok.com' }, { action: 'unblock_site', site: 'discord.com' }], 'let them use tiktok and discord');
    expect(r.patch).toEqual({});
    expect(r.summary).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/every block|all blocks|no block/i);
  });

  test('summary has one line per change', () => {
    const cur = policy();
    cur.shortsHider = false;
    const r = run([
      { action: 'block_during', site: 'instagram.com', start: '21:00', end: '06:00' },
      { action: 'time_limit', site: 'youtube.com', minutes: 45, days: [0, 6] },
      { action: 'hide_shorts' },
    ], 'Block Instagram after 9, 45 minutes of YouTube on weekends, hide shorts', cur);
    expect(r.summary).toEqual([
      'Instagram blocked 21:00–06:00 every day',
      'YouTube limited to 45 min on Sat, Sun',
      'YouTube Shorts hidden',
    ]);
  });
});

describe('site check', () => {
  test('a bare label is not a domain: "gaming" in the text does not make gaming.com valid, and neither does the label alone', () => {
    expect(run([{ action: 'block_site', site: 'gaming.com' }], 'block gaming videos').unsupported).toHaveLength(1);
    expect(run([{ action: 'block_site', site: 'gaming' }], 'block gaming').unsupported).toHaveLength(1);
  });

  test('the full domain written in the text is accepted', () => {
    const r = run([{ action: 'block_site', site: 'gaming.com' }], 'Please block GAMING.com for me');
    expect(r.unsupported).toEqual([]);
    expect(r.patch.blockedDomains?.at(-1)).toEqual({ domain: 'gaming.com', category: 'custom', enabled: true });
  });

  test('tiktok.com written in the text is accepted (and is a known site)', () => {
    const r = run([{ action: 'block_site', site: 'tiktok.com' }], 'block tiktok.com', policy('teen'));
    expect(r.unsupported).toEqual([]);
    expect(r.patch.blockedDomains).toEqual([{ domain: 'tiktok.com', category: 'social', enabled: true }]);
  });

  test('a domain that only contains the text domain is not accepted (notgaming.com vs gaming.com, gaming.com.au)', () => {
    expect(run([{ action: 'block_site', site: 'gaming.com' }], 'block notgaming.com').unsupported).toHaveLength(1);
    expect(run([{ action: 'block_site', site: 'gaming.com' }], 'block gaming.com.au').unsupported).toHaveLength(1);
    expect(run([{ action: 'block_site', site: 'gaming.com' }], 'block gaming.com.').unsupported).toEqual([]);
  });

  test('alias discord → discord.com, with its category', () => {
    const r = run([{ action: 'block_site', site: 'discord' }], 'block discord', policy('teen'));
    expect(r.patch.blockedDomains).toEqual([{ domain: 'discord.com', category: 'chat', enabled: true }]);
  });

  test('KNOWN_SITES covers the required sites and every preset-blocked domain', () => {
    for (const k of ['instagram', 'tiktok', 'youtube', 'discord', 'snapchat', 'facebook', 'x', 'twitter', 'reddit', 'whatsapp', 'netflix', 'roblox']) expect(KNOWN_SITES[k], k).toBeDefined();
    const known = new Set(Object.values(KNOWN_SITES).map((s) => s.domain));
    for (const id of ['kid', 'teen', 'focus', 'senior'] as const) {
      for (const b of clonePreset(id).blockedDomains) expect(known.has(b.domain), b.domain).toBe(true);
    }
  });
});

describe('the parent must name the site (15 Dec eval)', () => {
  test('the Physics/gaming sentence with an invented YouTube limit → no timer change, both reported as unsupported', () => {
    const r = run(
      [{ action: 'time_limit', site: 'youtube.com', minutes: 60 }, { action: 'block_site', site: 'gaming.com' }],
      'Allow Physics videos but block gaming videos during study hours',
    );
    expect(r.patch).toEqual({});
    expect(r.summary).toEqual([]);
    expect(r.unsupported).toEqual([
      'Ignored a change for YouTube: the request didn\'t mention it',
      "Can't block 'gaming.com': only whole sites you name can be blocked",
    ]);
  });

  test('the rest of the actions still apply when one site is not named', () => {
    const r = run([{ action: 'time_limit', site: 'youtube.com', minutes: 60 }, { action: 'time_limit', site: 'instagram.com', minutes: 20 }], 'Limit Instagram to 20 minutes');
    expect(r.patch).toEqual({ timers: [{ domain: 'instagram.com', dailyLimitMin: 20 }] });
    expect(r.unsupported).toEqual(["Ignored a change for YouTube: the request didn't mention it"]);
  });

  test('"Block Instagram after 9 PM" with block_during instagram.com is still accepted (the alias is in the text)', () => {
    const r = run([{ action: 'block_during', site: 'instagram.com', start: '21:00', end: '06:00' }], 'Block Instagram after 9 PM');
    expect(r.unsupported).toEqual([]);
    expect(r.patch.blockedDomains!.at(-1)).toMatchObject({ domain: 'instagram.com', enabled: true });
  });

  test('"Block X" → x.com accepted; "Block 10 sites" with x.com → rejected', () => {
    expect(run([{ action: 'block_site', site: 'x.com' }], 'Block X', policy('teen')).patch.blockedDomains).toEqual([{ domain: 'x.com', category: 'social', enabled: true }]);
    const no = run([{ action: 'block_site', site: 'x.com' }], 'Block 10 sites', policy('teen'));
    expect(no.patch).toEqual({});
    expect(no.unsupported).toEqual(["Ignored a change for X: the request didn't mention it"]);
  });

  test('twitter, x.com and twitter.com all count for X; an "x" inside another word does not', () => {
    for (const text of ['block twitter', 'Block x.com', 'block twitter.com please']) {
      expect(run([{ action: 'block_site', site: 'x.com' }], text, policy('teen')).unsupported, text).toEqual([]);
    }
    for (const text of ['block x-rated sites', 'block box sites', 'block tiktok.com']) {
      expect(run([{ action: 'block_site', site: 'x.com' }], text, policy('teen')).unsupported, text).toHaveLength(1);
    }
  });

  test('an action for tiktok.com when the text says only "instagram" → rejected', () => {
    const r = run([{ action: 'block_site', site: 'tiktok.com' }, { action: 'block_site', site: 'tiktok' }], 'block instagram', policy('teen'));
    expect(r.patch).toEqual({});
    expect(r.unsupported).toHaveLength(2);
  });

  test('a site is named by its alias, its domain or a www. form, in any case', () => {
    for (const text of ['no TikTok', 'block tiktok.com', 'block www.tiktok.com', 'Tiktok\'s too much']) {
      expect(run([{ action: 'block_site', site: 'tiktok' }], text, policy('teen')).unsupported, text).toEqual([]);
    }
  });

  test('"unblock all" counts as naming every site on the block list, but only for unblock_site', () => {
    const r = run([{ action: 'unblock_site', site: 'tiktok.com' }, { action: 'unblock_site', site: 'discord.com' }, { action: 'block_site', site: 'reddit.com' }], 'Unblock all sites');
    expect(r.patch.blockedDomains).toEqual([{ domain: 'tiktok.com', category: 'social', enabled: false }, { domain: 'discord.com', category: 'chat', enabled: false }]);
    expect(r.unsupported).toEqual(["Ignored a change for Reddit: the request didn't mention it"]);
  });
});

describe('actions', () => {
  test('block_site makes the entry enabled with no schedule (always blocked)', () => {
    const cur = policy('focus');
    cur.blockedDomains[0] = { domain: 'instagram.com', category: 'social', enabled: false, schedule: { start: '20:00', end: '22:00', days: [1] } };
    const r = run([{ action: 'block_site', site: 'instagram' }], 'block instagram', cur);
    expect(r.patch.blockedDomains![0]).toEqual({ domain: 'instagram.com', category: 'social', enabled: true });
  });

  test('unblock_site keeps the entry and disables it', () => {
    const r = run([{ action: 'unblock_site', site: 'discord' }], 'unblock discord');
    expect(r.patch.blockedDomains).toEqual([
      { domain: 'tiktok.com', category: 'social', enabled: true },
      { domain: 'discord.com', category: 'chat', enabled: false },
    ]);
    expect(r.summary).toEqual(['Discord unblocked']);
  });

  test("unblocking a site that isn't on the list → warning, no change", () => {
    const r = run([{ action: 'unblock_site', site: 'reddit' }], 'unblock reddit');
    expect(r.patch).toEqual({});
    expect(r.warnings).toEqual(["reddit.com isn't on the block list"]);
  });

  test('block_during without days → every day [0..6]', () => {
    const r = run([{ action: 'block_during', site: 'youtube', start: '20:00', end: '06:00' }], 'no youtube at night');
    expect(r.patch.blockedDomains!.at(-1)!.schedule).toEqual({ start: '20:00', end: '06:00', days: ALL });
  });

  test('time_limit without days leaves days absent (every day) and replaces the old timer', () => {
    const r = run([{ action: 'time_limit', site: 'instagram', minutes: 45 }], '45 minutes of instagram');
    expect(r.patch.timers).toEqual([{ domain: 'instagram.com', dailyLimitMin: 45 }]);
    expect(r.summary).toEqual(['Instagram limited to 45 min every day']);
  });

  test('times: 9:00 → 09:00; anything else invalid → warning and that action is skipped', () => {
    const ok = run([{ action: 'block_during', site: 'youtube', start: '9:00', end: '17:30' }], 'Block YouTube from 9:00 to 17:30');
    expect(ok.patch.blockedDomains!.at(-1)!.schedule).toMatchObject({ start: '09:00', end: '17:30' });
    for (const bad of ['25:00', '9pm', '21:60', '']) {
      const r = run([{ action: 'block_during', site: 'youtube', start: bad, end: '06:00' }], 'Block YouTube from then until 06:00');
      expect(r.patch, bad).toEqual({});
      expect(r.warnings, bad).toHaveLength(1);
    }
  });

  test('set_bedtime sets enabled, times and days (default every day)', () => {
    const r = run([{ action: 'set_bedtime', start: '22:30', end: '6:00', days: [1, 2, 3, 4, 5] }], 'bedtime', policy('focus'));
    expect(r.patch).toEqual({ bedtime: { enabled: true, start: '22:30', end: '06:00', days: [1, 2, 3, 4, 5] } });
    expect(run([{ action: 'set_bedtime', start: '22:30', end: '06:00' }], 'bedtime', policy('focus')).patch.bedtime!.days).toEqual(ALL);
  });

  test('guard_on / guard_off / set_blur_balanced / show_shorts', () => {
    const cur = policy();
    const r = run([
      { action: 'guard_on', guard: 'realityLens' },
      { action: 'guard_off', guard: 'antiDoxxing' },
      { action: 'set_blur_balanced' },
      { action: 'show_shorts' },
    ], 'turn on reality lens, turn off anti-doxxing, balanced blur, show shorts', cur);
    expect(r.patch).toEqual({ guards: { ...cur.guards, realityLens: true, antiDoxxing: false }, sensitivity: 'balanced', shortsHider: false });
  });

  test('unsupported actions put their note in unsupported', () => {
    const r = run([{ action: 'unsupported', note: 'Only whole sites can be blocked.' }], 'allow physics videos');
    expect(r.unsupported).toEqual(['Only whole sites can be blocked.']);
    expect(r.patch).toEqual({});
  });

  test('later actions win over earlier ones', () => {
    const r = run([{ action: 'time_limit', site: 'instagram', minutes: 20 }, { action: 'time_limit', site: 'instagram', minutes: 50 }], 'Limit Instagram to 20 minutes, no, make it 50');
    expect(r.patch.timers).toEqual([{ domain: 'instagram.com', dailyLimitMin: 50 }]);
  });

  test('an action that changes nothing is a warning, not a summary line, and the patch stays empty', () => {
    const r = run([{ action: 'block_site', site: 'tiktok' }], 'block tiktok');
    expect(r.patch).toEqual({});
    expect(r.summary).toEqual([]);
    expect(r.warnings).toHaveLength(1);
  });

  test('the current policy is never mutated', () => {
    const cur = policy();
    const before = JSON.stringify(cur);
    run([{ action: 'block_site', site: 'reddit' }, { action: 'guard_off', guard: 'antiDoxxing' }, { action: 'time_limit', site: 'instagram', minutes: 5 }], 'Block reddit, turn off anti-doxxing and limit Instagram to 5 minutes', cur);
    expect(JSON.stringify(cur)).toBe(before);
  });
});

describe('safety (Review Focus #4)', () => {
  const three: RuleAction[] = [
    { action: 'guard_off', guard: 'imageShield' }, { action: 'guard_off', guard: 'selfHarmShield' }, { action: 'guard_off', guard: 'lookalikeShield' },
  ];

  test('three guard_off without explicit wording → nothing applied, each one reported', () => {
    const r = run(three, 'relax the protections a bit');
    expect(r.patch).toEqual({});
    expect(r.summary).toEqual([]);
    expect(r.unsupported).toHaveLength(3);
  });

  test('three guards named but no "turn off" wording → the more-than-2 backstop still refuses', () => {
    const r = run(three, 'no image blur, no self-harm shield, no phishing banner');
    expect(r.patch).toEqual({});
    expect(r.warnings.join(' ')).toMatch(/3 guards/);
  });

  test('two named guard_off are fine; three are fine with "turn off" in the text', () => {
    expect(run(three.slice(0, 2), 'no image blur and no self-harm shield').patch.guards).toBeDefined();
    expect(run(three, 'Turn off the image blur, the self-harm shield and the phishing banner').patch.guards).toBeDefined();
  });

  test('"unblock all" wording allows removing every block', () => {
    const r = run([{ action: 'unblock_site', site: 'tiktok.com' }, { action: 'unblock_site', site: 'discord.com' }], 'Unblock all sites');
    expect(r.patch.blockedDomains!.every((b) => !b.enabled)).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  test("a policy that had no blocks isn't held back by the block rule", () => {
    expect(() => run([{ action: 'unblock_site', site: 'reddit' }], 'x', policy('teen'))).not.toThrow();
  });
});

describe('contract', () => {
  test('the patch always parses with policyPatchSchema', () => {
    const scenarios: Array<[RuleAction[], string, PolicyConfig]> = [
      [[{ action: 'block_during', site: 'instagram', start: '9:00', end: '17:00', days: [1, 3] }, { action: 'time_limit', site: 'youtube', minutes: 30 }], 'Block Instagram 9 to 5 on Mon and Wed, limit YouTube to 30 min', policy()],
      [[{ action: 'set_blur_strict' }, { action: 'hide_shorts' }, { action: 'set_bedtime', start: '21:00', end: '06:00' }], 'x', policy('senior')],
      [[{ action: 'block_site', site: 'gaming.com' }], 'block gaming.com', policy('teen')],
      [[{ action: 'guard_off', guard: 'imageShield' }, { action: 'unblock_site', site: 'tiktok' }], 'Turn off image shield and unblock tiktok', policy()],
    ];
    for (const [actions, text, cur] of scenarios) {
      const r = run(actions, text, cur);
      expect(policyPatchSchema.safeParse(r.patch).success).toBe(true);
    }
  });

  test('ruleActionsSchema accepts the shape measured in Phase 0, and the JSON schema has no $schema key', () => {
    const sample = { actions: [{ action: 'block_during', site: 'youtube.com', start: '20:00', end: '06:00', days: [0, 1, 2, 3, 4] }, { action: 'set_blur_strict' }] };
    expect(ruleActionsSchema.safeParse(sample).success).toBe(true);
    expect(ruleActionsSchema.safeParse({ actions: [{ action: 'delete_everything' }] }).success).toBe(false);
    expect(ruleActionsJsonSchema).not.toHaveProperty('$schema');
    expect(ruleActionsJsonSchema).toHaveProperty('properties.actions');
  });
});

describe('review fixes (#12)', () => {
  test('blocker: a weekend limit keeps the weekday limit (timers never overlap)', () => {
    const r = run([{ action: 'time_limit', site: 'instagram.com', minutes: 45, days: [0, 6] }], 'Give 45 minutes of Instagram on weekends only');
    expect(r.patch.timers).toEqual([
      { domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] },
      { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] },
    ]);
    expect(r.summary).toEqual(['Instagram limited to 45 min on Sat, Sun; 30 min stays on Mon, Tue, Wed, Thu, Fri']);
  });

  test('a limit covering every day of an older timer removes it; an every-day limit replaces all', () => {
    const cur = policy();
    cur.timers = [{ domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] }, { domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }];
    const wk = run([{ action: 'time_limit', site: 'instagram', minutes: 60, days: [0, 6] }], 'make it 60 minutes of instagram on weekends', cur);
    expect(wk.patch.timers).toEqual([{ domain: 'instagram.com', dailyLimitMin: 30, days: [1, 2, 3, 4, 5] }, { domain: 'instagram.com', dailyLimitMin: 60, days: [0, 6] }]);
    const all = run([{ action: 'time_limit', site: 'instagram', minutes: 20 }], 'limit instagram to 20 minutes', cur);
    expect(all.patch.timers).toEqual([{ domain: 'instagram.com', dailyLimitMin: 20 }]);
  });

  test('no two timers for one domain share a day, whatever the order of actions', () => {
    const r = run([
      { action: 'time_limit', site: 'instagram', minutes: 45, days: [0, 6] },
      { action: 'time_limit', site: 'instagram', minutes: 10, days: [5, 6] },
    ], 'Instagram 45 minutes at weekends, but only 10 on Friday and Saturday');
    const days = r.patch.timers!.filter((t) => t.domain === 'instagram.com').flatMap((t) => t.days ?? ALL);
    expect(new Set(days).size).toBe(days.length);
    expect(r.patch.timers!.find((t) => t.days?.includes(6))!.dailyLimitMin).toBe(10);
  });

  test('medium: guard_off needs the guard named (or "turn off all"); otherwise it is ignored and reported', () => {
    const r = run([{ action: 'guard_off', guard: 'selfHarmShield' }, { action: 'guard_off', guard: 'imageShield' }], 'my kid is older now');
    expect(r.patch).toEqual({});
    expect(r.unsupported).toEqual([
      "Ignored turning off Self-Harm Shield: the request didn't ask for it",
      "Ignored turning off Image Shield: the request didn't ask for it",
    ]);
  });

  test('"turn off" alone does not switch off a guard the parent never named', () => {
    const r = run([{ action: 'block_during', site: 'youtube', start: '21:00', end: '06:00' }, { action: 'guard_off', guard: 'imageShield' }], 'Turn off YouTube after 9 PM');
    expect(r.patch.guards).toBeUndefined();
    expect(r.unsupported).toEqual(["Ignored turning off Image Shield: the request didn't ask for it"]);
  });

  test('a named guard turns off; "turn off all the guards" turns off every one', () => {
    expect(run([{ action: 'guard_off', guard: 'lookalikeShield' }], 'Turn off the phishing banner').patch.guards!.lookalikeShield).toBe(false);
    expect(run([{ action: 'guard_off', guard: 'chatbotSupervisor' }], 'Unblock discord and turn off the chatbot supervisor').patch.guards!.chatbotSupervisor).toBe(false);
    expect(run([{ action: 'guard_off', guard: 'imageShield' }], 'no more image blur please').patch.guards!.imageShield).toBe(false);
    const all = run(GUARD_IDS_LIST.map((guard) => ({ action: 'guard_off' as const, guard })), 'Turn off all the guards');
    expect(Object.values(all.patch.guards!).every((v) => v === false)).toBe(true);
  });

  test('guard_on never needs naming (it only adds protection)', () => {
    const cur = policy('teen');
    cur.guards.realityLens = false;
    expect(run([{ action: 'guard_on', guard: 'realityLens' }], 'be safer when shopping', cur).patch.guards!.realityLens).toBe(true);
  });

  test('nit: lowercase "x" in ordinary text does not name X; a capital X, twitter or x.com does', () => {
    const t = policy('teen');
    expect(run([{ action: 'time_limit', site: 'x', minutes: 30 }], 'watch 6 x 30 min of maths', t).patch).toEqual({});
    expect(run([{ action: 'time_limit', site: 'x', minutes: 30 }], 'Limit X to 30 minutes', t).patch.timers).toContainEqual({ domain: 'x.com', dailyLimitMin: 30 });
    expect(run([{ action: 'block_site', site: 'x' }], 'block twitter', t).patch.blockedDomains).toBeDefined();
    expect(run([{ action: 'block_site', site: 'x' }], 'block x.com', t).patch.blockedDomains).toBeDefined();
  });
});
