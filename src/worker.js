import { sample, record } from './dynamics.js';
let records;
self.onmessage = ({ data }) => {
  if (data.rows) {
    records = data.rows.map(record);
    return;
  }
  const values = sample(records, data.ms);
  self.postMessage({ ms: data.ms, values }, [values.buffer]);
};
