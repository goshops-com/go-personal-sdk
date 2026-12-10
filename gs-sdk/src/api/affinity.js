import { httpGet } from "../utils/http";
import { getSession } from "../utils/storage";

// Afinidad del visitante guardada en localStorage, para responder sin esperar al servidor
const STORAGE_KEY = "gs_affinity_cache";
const MAX_AGE = 30 * 60 * 1000;

// Clave del visitante actual: proyecto y customer, o sesión si es anónimo
function getAffinityCacheKey() {
  const session = getSession();
  const visitor = session.customer_id || session.sessionId || "";
  return `${session.project || ""}::${visitor}`;
}

// Devuelve la afinidad guardada para esa clave, o null si no hay o venció
function readCache(key) {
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
function saveCache(key, data) {
  // Una respuesta vacía (error del servidor) no se guarda
  if (!data || Object.keys(data).length === 0) {
    return;
  }

  // Una respuesta sin vector no pisa un vector vigente del mismo visitante
  const previous = readCache(key);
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

// Pide la afinidad al servidor y la guarda para el visitante que la pidió
async function fetchAffinity() {
  const key = getAffinityCacheKey();
  const data = await httpGet(`/channel/whoiam/affinity`);
  saveCache(key, data);
  return data;
}

// Devuelve la afinidad guardada al instante y la refresca; sin guardada o con ignoreCache, espera al servidor
export const getAffinity = async (params = {}) => {
  // Con ignoreCache siempre se espera la respuesta del servidor
  if (params.ignoreCache) {
    return fetchAffinity();
  }

  // Sin afinidad guardada se espera la respuesta del servidor
  const cached = readCache(getAffinityCacheKey());
  if (!cached) {
    return fetchAffinity();
  }

  // Con afinidad guardada se responde al instante y se refresca en segundo plano
  fetchAffinity().catch(() => {});
  return cached;
};
