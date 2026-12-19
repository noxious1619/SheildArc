'use client';
import { useEffect, useRef, useState } from 'react';
import type { PinResult } from '@/lib/api';
import { countdown, secondsUntil } from '@/lib/unlock';

interface Props {
  submit: (pin: string) => Promise<PinResult>;
  onUnlocked: (token: string, expiresAt: string) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const keyClass = 'h-16 rounded-2xl bg-canvas text-2xl font-medium text-ink transition hover:bg-sky/40 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 disabled:hover:bg-canvas';

/**
 * The PIN lives only in this component's state while it is being typed, and is cleared after every attempt.
 * It is never put in a URL, storage or a log.
 */
export function PinPad({ submit, onUnlocked }: Props) {
  const [digits, setDigits] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const disabled = busy || left > 0;

  // Always the latest props and state, for the keyboard handler and the effect below.
  const latest = useRef({ disabled, submit, onUnlocked });
  latest.current = { disabled, submit, onUnlocked };

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const s = secondsUntil(lockedUntil, Date.now());
      setLeft(s);
      if (s <= 0) {
        setLockedUntil(null);
        setNotice('You can try again.');
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [lockedUntil]);

  // Submit on the 4th digit.
  useEffect(() => {
    if (digits.length !== 4 || latest.current.disabled) return;
    const pin = digits;
    setBusy(true);
    setNotice('');
    void latest.current.submit(pin).then((r) => {
      setDigits(''); // never keep the PIN, whatever the result
      setBusy(false);
      if (r.ok) return latest.current.onUnlocked(r.token, r.expiresAt);
      if (r.status === 401 && 'attemptsLeft' in r) {
        setAttemptsLeft(r.attemptsLeft);
        setNotice(`Wrong PIN. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'attempt' : 'attempts'} left.`);
      } else if (r.status === 429 && 'lockedUntil' in r) {
        setAttemptsLeft(0);
        setNotice('Too many wrong PINs. The keypad is locked for a short while.');
        setLockedUntil(r.lockedUntil);
      } else if (r.status === 0) {
        setNotice('Cannot reach the backend. Is it running?');
      } else {
        setNotice('error' in r ? r.error : 'Something went wrong.');
      }
    });
  }, [digits]);

  const press = (d: string) => { if (!latest.current.disabled) setDigits((p) => (p.length < 4 ? p + d : p)); };
  const back = () => { if (!latest.current.disabled) setDigits((p) => p.slice(0, -1)); };
  const clear = () => { if (!latest.current.disabled) setDigits(''); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') back();
      else if (e.key === 'Escape' || e.key === 'Delete') clear();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const wait = countdown(left);
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </span>
        <span className="text-sm font-medium uppercase tracking-widest text-ink/50">Protected access</span>
      </div>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight text-ink">Parent Command Center</h1>
      <p className="mt-1 text-ink/60">Enter your 4-digit Parent PIN to unlock live guardrails</p>

      <div className="my-6 flex justify-center gap-3" role="img" aria-label={`${digits.length} of 4 digits entered`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`grid h-16 w-16 place-items-center rounded-2xl bg-canvas ${i === digits.length && !disabled ? 'ring-2 ring-primary' : ''}`}
          >
            {i < digits.length && <span className="h-3.5 w-3.5 rounded-full bg-primary" />}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((k) => (
          <button key={k} type="button" className={keyClass} disabled={disabled} onClick={() => press(k)}>{k}</button>
        ))}
        <button type="button" className={`${keyClass} text-base`} disabled={disabled} onClick={clear}>Clear</button>
        <button type="button" className={keyClass} disabled={disabled} onClick={() => press('0')}>0</button>
        <button type="button" className={keyClass} disabled={disabled} onClick={back} aria-label="Backspace">
          <svg className="mx-auto" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" /><path d="m13 9 4 6m0-6-4 6" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        disabled
        className="mt-5 w-full rounded-full bg-primary py-4 text-lg font-semibold text-white disabled:opacity-50"
      >
        {busy ? 'Checking…' : wait ? `Locked: try again in ${wait}` : 'Unlock Control Room'}
      </button>

      {/* Read out by screen readers. The ticking countdown is outside it on purpose. */}
      <p role="status" aria-live="polite" className="mt-4 min-h-6 text-center text-sm font-medium text-ink/80">{notice}</p>
      {wait && <p role="timer" className="text-center font-mono text-sm text-ink/60">Locked: try again in {wait}</p>}

      <p className="mt-4 border-t border-ink/10 pt-4 text-center text-sm text-ink/50">
        Failed attempts are logged to the Tamper Audit{attemptsLeft !== null ? ` · ${attemptsLeft} ${attemptsLeft === 1 ? 'attempt' : 'attempts'} left` : ''}
      </p>
    </div>
  );
}
