import { API_URL } from './auth';

const DIRTY_KEYS_STORAGE = 'ep-difficulty-weights-dirty';
const DEBOUNCE_MS = 3000;

let syncTimer: ReturnType<typeof setTimeout> | null = null;
const pendingUpdates = new Map<string, Record<string, number>>();

function getDirtyKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(DIRTY_KEYS_STORAGE);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function setDirtyKey(weightsKey: string, dirty: boolean) {
  try {
    const keys = getDirtyKeys();
    if (dirty) keys.add(weightsKey);
    else keys.delete(weightsKey);
    localStorage.setItem(DIRTY_KEYS_STORAGE, JSON.stringify([...keys]));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalWeights(weightsKey: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(weightsKey);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Failed to load weights:', e);
  }
  return {};
}

export function saveLocalWeights(weightsKey: string, weights: Record<string, number>) {
  try {
    localStorage.setItem(weightsKey, JSON.stringify(weights));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ep-weights-updated', { detail: { weightsKey } }));
    }
  } catch (e) {
    console.error('Failed to save weights:', e);
  }
}

async function pushWeightsToRemote(weightsKey: string, weights: Record<string, number>): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/difficulty-weights`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({ weightsKey, weights }),
    });
    if (res.ok) {
      setDirtyKey(weightsKey, false);
      return true;
    }
  } catch {
    // silent fail; dirty flag remains set for retry
  }
  return false;
}

export function queueRemoteWeightSync(weightsKey: string, weights: Record<string, number>) {
  setDirtyKey(weightsKey, true);
  pendingUpdates.set(weightsKey, weights);

  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    flushPendingWeightSync();
  }, DEBOUNCE_MS);
}

export function flushPendingWeightSync() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (pendingUpdates.size === 0) return;

  const entries = Array.from(pendingUpdates.entries());
  pendingUpdates.clear();
  for (const [key, weights] of entries) {
    void pushWeightsToRemote(key, weights);
  }
}

export async function syncWeightsFromRemote(weightsKey: string): Promise<Record<string, number> | null> {
  try {
    const allRemote = await fetchAllRemoteWeights();
    if (!allRemote) return null;

    const remoteForKey = allRemote?.[weightsKey] || {};
    const local = loadLocalWeights(weightsKey);
    const isDirty = getDirtyKeys().has(weightsKey);

    const merged = isDirty
      ? { ...remoteForKey, ...local }
      : { ...local, ...remoteForKey };

    saveLocalWeights(weightsKey, merged);
    if (isDirty) {
      void pushWeightsToRemote(weightsKey, merged);
    }
    return merged;
  } catch {
    return null;
  }
}

let remoteWeightsCache: Record<string, Record<string, number>> | null = null;
let remoteWeightsPromise: Promise<Record<string, Record<string, number>> | null> | null = null;

export async function fetchAllRemoteWeights(force = false): Promise<Record<string, Record<string, number>> | null> {
  if (!force && remoteWeightsCache) return remoteWeightsCache;
  if (!force && remoteWeightsPromise) return remoteWeightsPromise;

  remoteWeightsPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/api/difficulty-weights`, {
        credentials: 'include',
      });
      if (!res.ok) return null;
      const data: Record<string, Record<string, number>> = await res.json();
      remoteWeightsCache = data;
      return data;
    } catch {
      return null;
    } finally {
      remoteWeightsPromise = null;
    }
  })();

  return remoteWeightsPromise;
}

export function computeVocabDifficultyScore(
  weights: Record<string, number>,
  totalWords?: number
): number {
  const recorded = Object.values(weights).filter((v) => typeof v === 'number');
  if (totalWords && totalWords > 0) {
    const totalEntries = totalWords * 2;
    const unpracticed = Math.max(0, totalEntries - recorded.length);
    const sum = recorded.reduce((a, b) => a + b, 0) + unpracticed * 3;
    return Number((sum / totalEntries).toFixed(1));
  }
  if (recorded.length > 0) {
    const sum = recorded.reduce((a, b) => a + b, 0);
    return Number((sum / recorded.length).toFixed(1));
  }
  return 3.0;
}
