// Tiny in-memory TTL cache for rarely-changing master data.
// The remote DB has ~300-600ms round-trip latency, so caching these
// endpoints makes the UI feel dramatically faster.
const store = new Map();

function cached(key, ttlMs, producer) {
  const hit = store.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return Promise.resolve(hit.data);
  return Promise.resolve(producer()).then((data) => {
    store.set(key, { data, ts: Date.now() });
    return data;
  });
}

function invalidate(prefix) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}

module.exports = { cached, invalidate };
