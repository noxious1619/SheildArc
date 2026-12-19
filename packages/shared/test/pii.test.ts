import { describe, expect, test } from 'vitest';
import { captionRequestSchema, captionResponseSchema, findPii, maskPii } from '../src';

const kinds = (t: string) => findPii(t).map((h) => [h.kind, h.match]);

describe('findPii: plan cases (Task 6.6)', () => {
  test('Indian mobile numbers, with or without +91', () => {
    expect(kinds('call me 9876543210')).toEqual([['phone', '9876543210']]);
    expect(kinds('call +91 9876543210 or +91-8123456789')).toEqual([['phone', '+91 9876543210'], ['phone', '+91-8123456789']]);
    expect(kinds('my num 98765 43210')).toEqual([['phone', '98765 43210']]);
  });
  test('+91 with no space', () => {
    expect(kinds('ping +919876543210')).toEqual([['phone', '+919876543210']]);
  });
  test('a 10-digit number starting with 1–5 is not a phone', () => {
    expect(findPii('order 1234567890 shipped')).toEqual([]);
    expect(findPii('code 5876543210')).toEqual([]);
  });
  test('a phone inside a longer digit run is not a phone', () => {
    expect(kinds('txn 987654321012345')).toEqual([]);
  });
  test('1234 5678 9012 → aadhaar (also without spaces)', () => {
    expect(kinds('aadhaar 1234 5678 9012')).toEqual([['aadhaar', '1234 5678 9012']]);
    expect(kinds('no. 234567890123 here')).toEqual([['aadhaar', '234567890123']]);
  });
  test('email', () => {
    expect(kinds('mail riya.s_2012@school.edu.in now')).toEqual([['email', 'riya.s_2012@school.edu.in']]);
  });
  test('6-digit PIN code only next to an address word', () => {
    expect(kinds('Sector 5, Dwarka, New Delhi 110075')).toContainEqual(['pincode', '110075']);
    expect(kinds('PIN code: 400001')).toEqual([['pincode', '400001']]);
    expect(kinds('I scored 110075 points in the game')).toEqual([]);
  });
  test('ID numbers after ID / Roll No / Adm No', () => {
    expect(kinds('Roll No 23')).toEqual([['id_number', 'Roll No 23']]);
    expect(kinds('Adm No: A-4521 and Student ID 99812')).toEqual([['id_number', 'Adm No: A-4521'], ['id_number', 'Student ID 99812']]);
    expect(kinds('my ID is 7731')).toEqual([['id_number', 'ID is 7731']]);
  });
  test('house / flat numbers and street addresses', () => {
    expect(kinds('we live at Flat 4B')).toEqual([['address', 'Flat 4B']]);
    expect(kinds('come to 12 MG Road tonight')).toEqual([['address', '12 MG Road']]);
    expect(kinds('House No. 221, Baker Street')).toContainEqual(['address', 'House No. 221']);
  });
});

describe('findPii: no false alarms on ordinary captions', () => {
  test.each([
    'Best day ever at the beach!! 🌊',
    'scored 98 in maths, 2 more to go',
    'Level 9876 unlocked',
    'watching 3 idiots for the 10th time',
    'my id is cool lol',
    'grade 7 rocks',
    'see you on 2026-12-14 at 18:30',
    'it cost ₹1,20,000 lol',
    'toll free 1800 123 4567',
    'Did 5 laps today',
    'Kid 3 won',
  ])('%s', (t) => {
    expect(findPii(t)).toEqual([]);
  });
});

describe('findPii: shape', () => {
  test('hits are in text order, with their index, and never overlap', () => {
    const t = 'Roll No 23, call 9876543210, mail a@b.co';
    const hits = findPii(t);
    expect(hits.map((h) => h.kind)).toEqual(['id_number', 'phone', 'email']);
    for (const h of hits) expect(t.slice(h.index, h.index + h.match.length)).toBe(h.match);
    for (let i = 1; i < hits.length; i++) expect(hits[i]!.index).toBeGreaterThanOrEqual(hits[i - 1]!.index + hits[i - 1]!.match.length);
  });
  test('an aadhaar is not also reported as a phone', () => {
    expect(findPii('9876 5432 1012').map((h) => h.kind)).toEqual(['aadhaar']);
  });
});

describe('maskPii (the offline fallback)', () => {
  test('replaces each hit with a label and leaves the rest', () => {
    expect(maskPii('call 9876543210 at Flat 4B')).toBe('call [phone removed] at [address removed]');
  });
  test('no PII → unchanged', () => {
    expect(maskPii('hello world')).toBe('hello world');
  });
});

describe('caption contract', () => {
  test('request: 1–1000 chars of text', () => {
    expect(captionRequestSchema.safeParse({ text: 'hi' }).success).toBe(true);
    expect(captionRequestSchema.safeParse({ text: '' }).success).toBe(false);
    expect(captionRequestSchema.safeParse({ text: 'x'.repeat(1001) }).success).toBe(false);
  });
  test('response shape', () => {
    expect(captionResponseSchema.safeParse({ risky: true, spans: ['Flat 4B'], safeRewrite: 'home', piiKinds: ['address'], ms: 900 }).success).toBe(true);
    expect(captionResponseSchema.safeParse({ risky: true, spans: 'x', safeRewrite: '' }).success).toBe(false);
  });
});
