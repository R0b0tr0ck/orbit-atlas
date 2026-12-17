import { gunzipSync, strFromU8 } from 'fflate';
import { frame, look, makeSatellite } from './sky.js';

let catalog;
async function load() {
  const response = await fetch('./orbits.gz', { cache: 'no-cache' });
  if (!response.ok) throw Error('Catalog unavailable');
  const data = new Uint8Array(await response.arrayBuffer());
  const { rows, at } = JSON.parse(strFromU8(data[0] === 31 ? gunzipSync(data) : data));
  return { sats: rows.map(makeSatellite), at };
}
self.onmessage = async ({ data }) => {
  try {
    const { sats, at } = await (catalog ??= load());
    const f = frame(data, Date.now()),
      above = [];
    for (const sat of sats) {
      const s = look(sat, f, true);
      if (s) above.push(s);
    }
    self.postMessage({ above, at, count: sats.length, time: f.time });
  } catch {
    catalog = null;
    self.postMessage({ error: true });
  }
};
