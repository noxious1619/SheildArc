import { expect, test } from 'vitest';
import { shortsUrlToWatch } from '../src/content/shortsUrl';

test('shorts path → watch path', () => {
  expect(shortsUrlToWatch('/shorts/abc123')).toBe('/watch?v=abc123');
  expect(shortsUrlToWatch('/shorts/aqz-KE_bpKQ/')).toBe('/watch?v=aqz-KE_bpKQ');
});

test('anything else → null', () => {
  for (const p of ['/', '/watch', '/watch?v=abc', '/shorts', '/shorts/', '/@chan/shorts', '/shorts/a"b', '/shorts/abc/extra'])
    expect(shortsUrlToWatch(p)).toBeNull();
});
