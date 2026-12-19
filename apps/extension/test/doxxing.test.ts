import { describe, expect, it } from 'vitest';
import type { CaptionResponse } from '@shieldarc/shared';
import { alertFor, captionPlan, piiRegions } from '../src/shared/doxxing';

const w = (text: string, x0: number, y0: number, x1: number, y1: number, conf = 90) => ({ text, conf, bbox: { x0, y0, x1, y1 } });
const badge = { bbox: { x0: 400, y0: 300, x1: 600, y1: 420 }, words: [w('Aarav', 410, 310, 470, 330), w('Sharma', 475, 310, 560, 330), w('Roll', 410, 350, 450, 370, 80), w('No', 455, 350, 480, 370), w('2317', 485, 350, 540, 370, 70)] };
const sky = { bbox: { x0: 10, y0: 10, x1: 200, y1: 40 }, words: [w('SUNNY', 10, 10, 100, 40), w('DAY', 110, 10, 200, 40)] };

describe('piiRegions', () => {
  it('covers the ID number and the confident text printed next to it (the name), not far-off text in the same block', () => {
    const busy = { bbox: { x0: 0, y0: 0, x1: 1000, y1: 800 }, words: [...sky.words, w('ovis', 700, 600, 760, 620, 19), ...badge.words] };
    const r = piiRegions({ blocks: [busy], width: 1000, height: 800 });
    expect(r).toHaveLength(1);
    expect(r[0]!.kinds).toEqual(['id_number']);
    expect(r[0]!.bbox.x0).toBeLessThan(410);
    expect(r[0]!.bbox.y0).toBeLessThan(310); // the name line above is included
    expect(r[0]!.bbox.x1).toBeGreaterThan(560);
    expect(r[0]!.bbox.x1).toBeLessThan(700); // the low-confidence noise word is not
    expect(r[0]!.bbox.y1).toBeLessThan(600);
    expect(r[0]!.conf).toBe(84); // mean OCR confidence of the words covered
  });
  it('no personal detail → no region', () => expect(piiRegions({ blocks: [sky], width: 1000, height: 800 })).toEqual([]));
  it('padding stays inside the image', () => {
    const edge = { bbox: { x0: 0, y0: 0, x1: 120, y1: 20 }, words: [w('9876543210', 0, 0, 120, 20)] };
    const [r] = piiRegions({ blocks: [edge], width: 125, height: 22 });
    expect(r!.bbox).toEqual({ x0: 0, y0: 0, x1: 125, y1: 22 });
    expect(r!.kinds).toEqual(['phone']);
  });
});

describe('captionPlan', () => {
  const cap = 'My parents went to Jaipur until Sunday, call me on 98765 43210, hanging out alone near Sector 5 park today!';
  const res = (o: Partial<CaptionResponse>): CaptionResponse => ({ risky: true, spans: [], safeRewrite: 'Enjoying a sunny afternoon outside today!', piiKinds: [], ms: 600, ...o });
  it('online: highlights the model spans that are really in the caption plus the regex hits', () => {
    const p = captionPlan(cap, res({ spans: ['parents went to Jaipur until Sunday', 'alone near Sector 5 park', 'my home address'], piiKinds: ['phone'] }));
    expect(p.spans).toEqual(['parents went to Jaipur until Sunday', '98765 43210', 'alone near Sector 5 park']);
    expect(p.rewrite).toBe('Enjoying a sunny afternoon outside today!');
    expect(p.offline).toBe(false);
    expect(p.chips).toEqual(['Phone number removed', '2 context risks removed']);
  });
  it('offline: regex hits only, the rewrite masks them', () => {
    const p = captionPlan(cap, 'offline');
    expect(p).toMatchObject({ offline: true, spans: ['98765 43210'] });
    expect(p.rewrite).toContain('[phone removed]');
    expect(p.rewrite).not.toContain('98765');
  });
  it('a model rewrite that still holds a regex hit is masked anyway', () => {
    expect(captionPlan(cap, res({ safeRewrite: 'Call me on 98765 43210!' })).rewrite).toBe('Call me on [phone removed]!');
  });
  it('a clean caption is not risky', () => expect(captionPlan('Sunny day!', res({ risky: false, safeRewrite: 'Sunny day!' })).risky).toBe(false));
});

describe('alertFor', () => {
  it('names the kinds of detail, never the details', () => {
    const a = alertFor({ gps: true, photoKinds: ['id_number'], captionKinds: ['phone'], contextRisks: 2 });
    expect(a).toMatchObject({ severity: 'high', source: 'doxxing', title: 'Location and ID removed before posting' });
    expect(a.detail).toBe('GPS location · ID number in photo · phone number in caption · 2 context risks');
    expect(JSON.stringify(a)).not.toMatch(/\d{4}|Jaipur|Sector/);
  });
  it('title fits what was removed', () => expect(alertFor({ gps: false, photoKinds: [], captionKinds: ['email'], contextRisks: 0 }).title).toBe('Personal details removed before posting'));
});
