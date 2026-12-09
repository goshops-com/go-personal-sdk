// Guarda en localStorage la última respuesta de getAffinity del visitante actual
const STORAGE_KEY = "gs_affinity_cache";
const MAX_AGE = 30 * 60 * 1000;
const REFRESH_AFTER = 60 * 1000;

// Lee la entrada guardada, o null si no hay o está corrupta
function readEntry() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

// Devuelve la afinidad guardada para este visitante, o null si no hay o venció
export function getCachedAffinity(owner) {
  const entry = readEntry();
  if (!entry) {
    return null;
  }

  // Solo sirve si es del mismo proyecto y visitante, y no venció
  if (entry.owner !== owner) {
    return null;
  }
  if (Date.now() - entry.ts > MAX_AGE) {
    return null;
  }

  return entry.data;
}

// Indica si la entrada guardada ya merece pedirse de nuevo en segundo plano
export function isAffinityStale(owner) {
  const entry = readEntry();
  if (!entry || entry.owner !== owner) {
    return true;
  }
  return Date.now() - entry.ts > REFRESH_AFTER;
}

// Guarda la respuesta del servidor para este visitante
export function setCachedAffinity(owner, data) {
  // Una respuesta vacía (error del servidor) no se guarda
  if (!data || typeof data !== "object" || Object.keys(data).length === 0) {
    return;
  }

  // Una respuesta sin vector no pisa un vector guardado del mismo visitante
  const previous = readEntry();
  const hasEmbedding = Array.isArray(data.customerAffinityEmbedding);
  const previousHasEmbedding =
    previous &&
    previous.owner === owner &&
    Array.isArray(previous.data?.customerAffinityEmbedding);
  if (!hasEmbedding && previousHasEmbedding) {
    return;
  }

  try {
    const entry = { owner, data, ts: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
  } catch (e) {
    // Sin espacio o storage bloqueado: se sigue pidiendo al servidor
  }
}

// Borra la afinidad guardada
export function clearAffinityCache() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // Storage bloqueado: no hay nada que borrar
  }
}
