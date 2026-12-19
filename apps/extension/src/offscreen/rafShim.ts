// Offscreen documents never render, so requestAnimationFrame never fires (measured: no callback in 3 s, Chromium,
// 16 Dec). TF.js waits on it (tf.nextFrame) and captures it when it loads, so this must be imported before TF.js.
globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number;
globalThis.cancelAnimationFrame = (id: number) => clearTimeout(id);
