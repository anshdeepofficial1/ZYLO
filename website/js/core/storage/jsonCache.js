// Small namespaced JSON cache with an in-memory layer and a localStorage
// backing store so repeat visits can paint instantly while fresh data loads.

const memory = new Map();
const DEFAULT_MAX_BYTES = 256 * 1024;

function storage() {
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

export function readJsonCache(key, { maxAgeMs = Infinity, allowStale = false } = {}) {
  const now = Date.now();
  const cachedMemory = memory.get(key);
  if (cachedMemory) {
    const age = now - cachedMemory.savedAt;
    if (age <= maxAgeMs) return cachedMemory.value;
    if (!allowStale) memory.delete(key);
  }
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("value" in parsed)) return null;
    const savedAt = Number(parsed.savedAt || 0);
    const age = now - savedAt;
    if (age > maxAgeMs) {
      if (!allowStale) return null;
      memory.set(key, { savedAt, value: parsed.value });
      return parsed.value;
    }
    memory.set(key, { savedAt, value: parsed.value });
    return parsed.value;
  } catch (_) {
    return null;
  }
}

export function writeJsonCache(key, value, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const savedAt = Date.now();
  memory.set(key, { savedAt, value });
  const store = storage();
  if (!store) return false;
  try {
    const serialized = JSON.stringify({ savedAt, value });
    if (serialized.length > maxBytes) {
      // Keep the memory layer useful even when the payload is too large to
      // persist, and drop any older persisted copy that would shadow it.
      try {
        store.removeItem(key);
      } catch (_) {}
      return false;
    }
    store.setItem(key, serialized);
    return true;
  } catch (_) {
    return false;
  }
}

export function removeJsonCache(key) {
  memory.delete(key);
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(key);
  } catch (_) {}
}
