import { STEP, angle, interpolate } from './dynamics.js';
// Request bracketing samples first. A single pending job prevents a queue
// of obsolete samples when the clock is dragged across the timeline.
export function createBank(rows, positions, onError) {
  const url = URL.createObjectURL(new Blob([ATLAS.worker], { type: 'text/javascript' }));
  const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
  const n = Math.ceil(rows.length / count);
  const cache = new Map();
  let working = null,
    focus = 0,
    dir = 1;
  const workers = Array.from({ length: count }, (_, index) => {
    const worker = new Worker(url);
    worker.onerror = (e) => onError(Error(e.message || 'The orbital worker could not start.'));
    worker.onmessage = ({ data }) => {
      if (!working || data.ms !== working.ms) return;
      working.buffer.set(data.values, index * n * 6);
      if (--working.left) return;
      cache.set(data.ms, working.buffer);
      working = null;
      for (const key of cache.keys()) if (Math.abs(key - focus) > 6 * STEP) cache.delete(key);
      request();
    };
    worker.postMessage({ rows: rows.slice(index * n, (index + 1) * n) });
    return worker;
  });
  URL.revokeObjectURL(url);
  function request() {
    if (working) return;
    for (const d of [0, 1, dir > 0 ? 2 : -1, dir > 0 ? 3 : -2, dir > 0 ? 4 : -3, dir > 0 ? -1 : 2]) {
      const ms = focus + d * STEP;
      if (cache.has(ms)) continue;
      working = { ms, left: count, buffer: new Float32Array(rows.length * 6) };
      workers.forEach((w) => w.postMessage({ ms }));
      return;
    }
  }
  return {
    seek(t, direction = 1) {
      focus = Math.floor(t / STEP) * STEP;
      dir = direction;
      request();
      const a = cache.get(focus),
        b = cache.get(focus + STEP);
      if (!a || !b) return false;
      interpolate(a, b, (t - focus) / STEP, angle(t), positions);
      return true;
    },
    stop() {
      workers.forEach((w) => w.terminate());
    },
  };
}
