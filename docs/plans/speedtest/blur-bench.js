// Phase 0 blur speed test (throwaway). Bundle with: npx esbuild blur-bench.js --bundle --format=esm --outfile=bundle.js ; serve with <img> tags + <pre id=o> and <script type=module src=bundle.js>
import * as tf from '@tensorflow/tfjs';
import * as nsfwjs from 'nsfwjs';
const out = (s) => { document.getElementById('o').textContent += s + '\n'; console.log(s); };
(async () => {
  const t0 = performance.now(); await tf.ready();
  const model = await nsfwjs.load('MobileNetV2');
  out(`backend=${tf.getBackend()} load_ms=${Math.round(performance.now()-t0)}`);
  const imgs = [...document.querySelectorAll('img')];
  await Promise.all(imgs.map(i => i.decode()));
  await model.classify(imgs[0]); // warm
  const times = [];
  for (let round = 0; round < 2; round++) for (const img of imgs) { const t = performance.now(); const p = await model.classify(img); times.push(performance.now()-t); if (round===0) out(`${img.alt}: ${p[0].className} ${p[0].probability.toFixed(2)}`); }
  const avg = times.reduce((a,b)=>a+b,0)/times.length;
  out(`images=${times.length} avg_ms=${avg.toFixed(1)} max_ms=${Math.max(...times).toFixed(1)} heap_mb=${Math.round((performance.memory?.usedJSHeapSize||0)/1e6)} tf_bytes_mb=${Math.round(tf.memory().numBytes/1e6)}`);
  document.title = 'DONE';
})();
