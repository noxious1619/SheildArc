import { describe, expect, it } from 'vitest';
import { lookalikeOf, punycodeToUnicode, skeleton } from '../src/shared/lookalike';

describe('lookalikeOf', () => {
  it.each([
    ['paypa1.com', 'paypal.com'],
    ['paypa1.localhost', 'paypal.com'], // the sandbox page
    ['rnicrosoft.com', 'microsoft.com'],
    ['xn--pypal-4ve.com', 'paypal.com'], // Cyrillic а
    ['goggle.com', 'google.com'],
    ['instagran.com', 'instagram.com'],
    ['faceb00k.net', 'facebook.com'],
    ['login.paypa1.co.in', 'paypal.com'],
    ['paypal-login.com', 'paypal.com'], // brand inside a hyphenated name
    ['secure-hdfcbank.in', 'hdfcbank.com'],
    ['paypal.com.verify-account.net', 'paypal.com'], // brand as a subdomain of someone else's site
    ['PAYPA1.COM.', 'paypal.com'],
    ['xn--80ak6aa92e.com', 'apple.com'],
    ['paypal.xyz', 'paypal.com'], // the brand's own name on a TLD it doesn't use
    ['secure.paypal.top', 'paypal.com'],
    ['paypal.localhost', 'paypal.com'],
  ])('%s → %s', (host, brand) => expect(lookalikeOf(host)).toBe(brand));

  it.each([
    'paypal.com', 'www.paypal.com', 'google.co.in', 'mail.google.com', 'amazon.in', 'sbi.co.in', 'onlinesbi.sbi',
    'apply.com', 'sky.com', 'abc.com', 'github.com', 'wikipedia.org', 'localhost', '127.0.0.1', 'social-feed.localhost',
    'paytn.com', // 5-letter brands only match exact lookalikes, never an edit
    'example.com', '', 'xn--invalid-.com',
    'google.de', 'amazon.co.uk', 'paypal.net',
    'constructor.com', 'my-constructor.com', 'tostring.net', '__proto__.com', 'hasownproperty.org', // Object.prototype names
  ])('%s → null', (host) => expect(lookalikeOf(host)).toBeNull());
});

describe('skeleton', () => {
  it('folds digits, rn/vv and Cyrillic/Greek lookalikes', () => {
    expect(skeleton('rn1cr0soft')).toBe('mlcrosoft');
    expect(skeleton('vvhatsapp')).toBe('whatsapp');
    expect(skeleton('pаypаl')).toBe('paypal'); // Cyrillic а
    expect(skeleton('аррӏе')).toBe('apple'); // all Cyrillic, incl. palochka
    expect(skeleton('gοοgle')).toBe('google'); // Greek ο
  });
});

describe('punycodeToUnicode', () => {
  it.each([
    ['xn--pypal-4ve', 'pаypal'],
    ['xn--80ak6aa92e', 'аррӏе'], // the classic all-Cyrillic apple
    ['xn--l-7sbq6ba', 'аррlе'],
    ['xn--mnchen-3ya', 'münchen'],
    ['plain', 'plain'],
  ])('%s → %s', (a, u) => expect(punycodeToUnicode(a)).toBe(u));
  it('returns null on garbage', () => expect(punycodeToUnicode('xn--99999999999')).toBeNull());
});
