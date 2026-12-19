import { clonePreset, dateKey, type PolicyConfig, type SystemState } from '@shieldarc/shared';
import { describe, expect, it } from 'vitest';
import { popupModel, type PopupInput } from '../src/shared/popupModel';

const now = new Date(2026, 11, 19, 16, 0);
const policy = (): PolicyConfig => ({ ...clonePreset('kid'), version: 3, updatedAt: now.toISOString() });
const system: SystemState = {
  judgeDemoMode: false, devMode: false, gracefulPauseUntil: null, extensionOnline: true, aiEngineOnline: true, policyLocked: false, egressCount: 0,
  sync: { appliedVersion: 3, syncMs: 412, dnrRuleCount: 4, at: now.toISOString() },
};
const input = (o: Partial<PopupInput> = {}): PopupInput => ({ policy: policy(), usageToday: {}, now, judge: false, connected: true, system, images: [], ...o });

describe('popupModel (Task 2.6)', () => {
  it('guardsActive counts true guards of 6', () => {
    const vm = popupModel(input()); // Kid: realityLens off
    expect(vm.guardsActive).toBe(5);
    expect(vm.guardsTotal).toBe(6);
    expect(vm.presetLabel).toBe('Kid Mode');
  });
  it('the four quick toggles mirror the policy', () =>
    expect(popupModel(input()).toggles).toEqual({ realityLens: false, imageShield: true, chatbotSupervisor: true, antiDoxxing: true }));
  it('avgMs null when no images', () => expect(popupModel(input()).avgMs).toBeNull());
  it('avgMs averages only measured images; rows are labelled and named from the URL', () => {
    const vm = popupModel(input({ images: [
      { src: 'http://redteam.localhost:4000/img/beach-1.jpg?x=1', ms: 41, verdict: 'unsafe' },
      { src: 'https://cdn.example.com/', ms: 29, verdict: 'safe' },
      { src: 'data:image/png;base64,AAAA', ms: 0, verdict: 'review' },
    ] }));
    expect(vm.avgMs).toBe(35);
    expect(vm.images.map((i) => [i.name, i.label])).toEqual([['beach-1.jpg', 'Blurred'], ['cdn.example.com', 'Safe'], ['inline image', 'Held']]);
  });
  it('screenTimeLeft uses the instagram timer minus usage plus grants', () => {
    const p = policy();
    p.grants = [{ domain: 'instagram.com', extraMin: 10, dateKey: dateKey(now), expiresAt: new Date(now.getTime() + 3600e3).toISOString() }];
    const vm = popupModel(input({ policy: p, usageToday: { 'instagram.com': 16 * 60 } }));
    expect(vm.screenTime).toEqual({ domain: 'instagram.com', leftMin: 24, grantMin: 10, frac: 0.6 }); // 30 + 10 − 16
  });
  it('screen time: yesterday\'s grant and other sites don\'t count; never below 0', () => {
    const p = policy();
    p.grants = [{ domain: 'instagram.com', extraMin: 10, dateKey: '2026-12-18', expiresAt: new Date(now.getTime() + 3600e3).toISOString() }];
    expect(popupModel(input({ policy: p, usageToday: { 'instagram.com': 40 * 60, 'youtube.com': 999 } })).screenTime)
      .toEqual({ domain: 'instagram.com', leftMin: 0, grantMin: 0, frac: 0 });
  });
  it('no timer today → screenTime null', () => {
    const p = policy();
    p.timers = [{ domain: 'instagram.com', dailyLimitMin: 30, days: [1] }]; // Mondays only; 19 Dec 2026 is a Saturday
    expect(popupModel(input({ policy: p })).screenTime).toBeNull();
  });
  it('judge demo mode: limits are seconds, still shown in the same units', () =>
    expect(popupModel(input({ judge: true, usageToday: { 'instagram.com': 6 } })).screenTime?.leftMin).toBe(24));
  it('egress and sync come from the backend; unknown when it never answered', () => {
    expect(popupModel(input()).egressCount).toBe(0);
    expect(popupModel(input()).syncMs).toBe(412);
    const off = popupModel(input({ connected: false, system: null }));
    expect([off.connected, off.egressCount, off.syncMs]).toEqual([false, null, null]);
  });
});
