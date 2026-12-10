// Afinidad del visitante guardada en localStorage, para responder sin esperar al servidor
const STORAGE_KEY = "gs_affinity_cache";
const MAX_AGE = 30 * 60 * 1000;

// Devuelve la afinidad guardada para esa clave, o null si no hay o venció
export function readAffinityCache(key) {
  try {
    const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!cached || cached.key !== key) {
      return null;
    }
    if (Date.now() - cached.ts > MAX_AGE) {
      return null;
    }
    return cached.data;
  } catch (e) {
    return null;
  }
}

// Guarda la respuesta, salvo que venga vacía o sin vector teniendo uno guardado
export function saveAffinityCache(key, data) {
  // Una respuesta vacía (error del servidor) no se guarda
  if (!data || Object.keys(data).length === 0) {
    return;
  }

  // Una respuesta sin vector no pisa un vector vigente del mismo visitante
  const previous = readAffinityCache(key);
  const hadVector = Array.isArray(previous?.customerAffinityEmbedding);
  const hasVector = Array.isArray(data.customerAffinityEmbedding);
  if (hadVector && !hasVector) {
    return;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ key, data, ts: Date.now() }));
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
