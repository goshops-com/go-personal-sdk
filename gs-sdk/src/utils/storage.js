import { clearAffinityCache } from "./affinityCache";

const key = "gs-v-1";
const GS_VUUID = "gs_vuuid";
const GS_GAID = "gs_gaid";
const COOKIE_MAX_BYTES = 3500;
const COOKIE_SESSION_TTL_SECONDS = 24 * 60 * 60;
const COOKIE_ID_TTL_SECONDS = 365 * 24 * 60 * 60;


// Keys for GA4 session sync in traffic split
const GS_GAID_ACCEPTED = "gs_gaid_accepted";
const GS_GAID_REJECTED = "gs_gaid_rejected";

// Content impressions already sent on the current session
const GS_CONTENT_IMPRESSIONS = "gs_content_impressions";
const MAX_CONTENT_IMPRESSIONS = 200;

// Contents (personalizations) already served on the current session, by _id.
// Sent to the server as context.seenContents for the `seen_content` target rule.
const GS_SEEN_CONTENTS = "gs_seen_contents";
const MAX_SEEN_CONTENTS = 100;
const COOKIE_FALLBACK_KEYS = [key, `${key}-clientId`, GS_VUUID];

let cookieFallbackEnabled = false;

export const configureStorage = ({ cookieFallback = false } = {}) => {
  cookieFallbackEnabled = cookieFallback === true;
};

const canUseCookieFallback = (storageKey) => {
  return cookieFallbackEnabled && COOKIE_FALLBACK_KEYS.includes(storageKey) && typeof document !== "undefined";
};

const byteLength = (value) => {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return encodeURIComponent(value).replace(/%[0-9A-F]{2}/g, "x").length;
};

const getCookieValue = (storageKey) => {
  if (!canUseCookieFallback(storageKey) || !document.cookie) {
    return null;
  }

  const name = `${encodeURIComponent(storageKey)}=`;
  const cookies = document.cookie.split("; ");
  const cookie = cookies.find((item) => item.startsWith(name));
  if (!cookie) {
    return null;
  }

  try {
    return decodeURIComponent(cookie.slice(name.length));
  } catch (e) {
    return null;
  }
};

const deleteCookieValue = (storageKey) => {
  if (!canUseCookieFallback(storageKey)) {
    return;
  }

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${encodeURIComponent(storageKey)}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
};

const setCookieValue = (storageKey, value) => {
  if (!canUseCookieFallback(storageKey)) {
    return;
  }

  const maxAge = storageKey === key ? COOKIE_SESSION_TTL_SECONDS : COOKIE_ID_TTL_SECONDS;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const cookie = `${encodeURIComponent(storageKey)}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;

  if (byteLength(cookie) > COOKIE_MAX_BYTES) {
    deleteCookieValue(storageKey);
    window.gsLog?.("Cookie fallback skipped because value is too large", storageKey);
    return;
  }

  document.cookie = cookie;
};

const getStorageItem = (storageKey) => {
  const item = localStorage.getItem(storageKey);
  if (item !== null) {
    return item;
  }

  const cookieValue = getCookieValue(storageKey);
  if (cookieValue !== null) {
    localStorage.setItem(storageKey, cookieValue);
    return cookieValue;
  }

  return null;
};

const setStorageItem = (storageKey, value) => {
  localStorage.setItem(storageKey, value);
  setCookieValue(storageKey, value);
};

const removeStorageItem = (storageKey) => {
  localStorage.removeItem(storageKey);
  deleteCookieValue(storageKey);
};

// La sesion se lee muchas veces por contenido. El string de storage se sigue
// leyendo siempre (otra pestaña puede cambiarlo), pero solo se vuelve a
// parsear cuando cambia. Se devuelve una copia: quien la recibe la modifica.
let parsedSessionRaw = null;
let parsedSession = null;

const parseSession = (raw) => {
  if (raw !== parsedSessionRaw) {
    parsedSession = JSON.parse(raw);
    parsedSessionRaw = raw;
  }
  if (!parsedSession || typeof parsedSession !== "object" || Array.isArray(parsedSession)) {
    return parsedSession;
  }
  return { ...parsedSession };
};

export const getToken = () => {
  const item = getStorageItem(key);
  if (!item) {
    return {};
  }
  return parseSession(item);
};

export const checkSameClientId = (clientId) => {
  const item = getStorageItem(key + "-clientId");
  if (!item) {
    return false;
  }
  return item == clientId;
};

export const setClientId = (clientId) => {
  setStorageItem(key + "-clientId", clientId);
};

export const isTokenValid = () => {
  const item = getStorageItem(key);
  if (!item) {
    return false;
  }
  try {
    const itemObj = parseSession(item);
    const timestamp = new Date(itemObj.ts);
    const oneDayAgo = new Date();
    oneDayAgo.setHours(oneDayAgo.getHours() - 24);
    return timestamp > oneDayAgo;
  } catch (e) {
    console.log(e);
    return false;
  }
};

export const getSession = () => {
  const item = getStorageItem(key);
  if (item) {
    const session = parseSession(item);
    const vuuid = getVUUID();
    session["vuuid"] = vuuid;
    return session;
  } else {
    return {};
  }
};

export const addDataToSession = (fieldKey, value) => {
  const item = getStorageItem(key);
  if (item) {
    const session = parseSession(item);
    session[fieldKey] = value;
    setSession(session);
  } else {
    return {};
  }
};

export const setSession = (data = {}, preserveTs = false) => {
  if (!preserveTs) {
    data.ts = new Date();
  }
  setStorageItem(key, JSON.stringify(data));
  return data;
};

export const clearSession = () => {
  removeStorageItem(key);
  clearAffinityCache();
  localStorage.removeItem("gs_content_seen");
  localStorage.removeItem(GS_CONTENT_IMPRESSIONS);
  localStorage.removeItem(GS_SEEN_CONTENTS);
};

export const setVUUID = (value) => {
  setStorageItem(GS_VUUID, value);
};
export const getVUUID = () => {
  const item = getStorageItem(GS_VUUID);
  return item;
};

// GA4 Accepted GA ID
export const setGAIdAccepted = (gaId) => {
  localStorage.setItem(GS_GAID_ACCEPTED, gaId);
};
export const getGAIdAccepted = () => {
  return localStorage.getItem(GS_GAID_ACCEPTED);
};

// GA4 Rejected GA ID
export const setGAIdRejected = (gaId) => {
  localStorage.setItem(GS_GAID_REJECTED, gaId);
};
export const getGAIdRejected = () => {
  return localStorage.getItem(GS_GAID_REJECTED);
};

// Content impressions: keeps, per session, the impressionId already sent for
// each content, so only one impression is created per content and session.
// The impressionId itself changes on every content request, so it cannot be
// used as the key: the content is the stable one.
const readContentImpressions = () => {
  const sessionId = getSession().sessionId || null;

  try {
    const item = localStorage.getItem(GS_CONTENT_IMPRESSIONS);
    if (!item) {
      return { sessionId, items: {} };
    }

    const stored = JSON.parse(item);
    if (
      !stored ||
      stored.sessionId !== sessionId ||
      !stored.items ||
      typeof stored.items !== "object"
    ) {
      // Session changed (or the stored value is broken): drop just this key so
      // the impressions of the previous session are not kept around.
      // Skipped while there is no sessionId yet, to avoid clearing it on a read
      // that happens before the session is initialized.
      if (sessionId) {
        localStorage.removeItem(GS_CONTENT_IMPRESSIONS);
      }
      return { sessionId, items: {} };
    }

    return { sessionId, items: stored.items };
  } catch (e) {
    return { sessionId, items: {} };
  }
};

// Returns the impressionId already created for that content on this session
export const getContentImpression = (contentKey) => {
  if (!contentKey) {
    return null;
  }
  return readContentImpressions().items[contentKey] || null;
};

// `overwrite` es para reemplazar el id provisorio por el que devuelve el server
// una vez que la impresion se creo. Por defecto no pisa: el primer valor es el
// que corta los reenvios de la sesion.
export const setContentImpression = (contentKey, impressionId, overwrite = false) => {
  if (!contentKey || !impressionId) {
    return;
  }

  try {
    const stored = readContentImpressions();
    if (stored.items[contentKey] && !overwrite) {
      return;
    }

    stored.items[contentKey] = impressionId;

    const keys = Object.keys(stored.items);
    if (keys.length > MAX_CONTENT_IMPRESSIONS) {
      const kept = keys.slice(-MAX_CONTENT_IMPRESSIONS);
      stored.items = kept.reduce((acc, contentId) => {
        acc[contentId] = stored.items[contentId];
        return acc;
      }, {});
    }

    localStorage.setItem(GS_CONTENT_IMPRESSIONS, JSON.stringify(stored));
  } catch (e) {
    console.error("Error storing content impression:", e);
  }
};

// Saca la impresion guardada para ese content, solo si sigue siendo la misma:
// es para deshacer el registro cuando el pedido que la creaba fallo.
export const removeContentImpression = (contentKey, impressionId) => {
  if (!contentKey) {
    return;
  }

  try {
    const stored = readContentImpressions();
    if (stored.items[contentKey] !== impressionId) {
      return;
    }
    delete stored.items[contentKey];
    localStorage.setItem(GS_CONTENT_IMPRESSIONS, JSON.stringify(stored));
  } catch (e) {
    console.error("Error removing content impression:", e);
  }
};

// Seen contents: same shape and lifecycle as the content impressions above
// ({ sessionId, items }), but items is an ordered array of unique content _ids.
// localStorage (and not sessionStorage) because the GoPersonal session lasts
// 24h and spans tabs; the list is dropped as soon as the sessionId changes.
const readSeenContents = () => {
  const sessionId = getSession().sessionId || null;

  try {
    const item = localStorage.getItem(GS_SEEN_CONTENTS);
    if (!item) {
      return { sessionId, items: [] };
    }

    const stored = JSON.parse(item);
    if (!stored || stored.sessionId !== sessionId || !Array.isArray(stored.items)) {
      if (sessionId) {
        localStorage.removeItem(GS_SEEN_CONTENTS);
      }
      return { sessionId, items: [] };
    }

    return { sessionId, items: stored.items };
  } catch (e) {
    return { sessionId, items: [] };
  }
};

// Array of content _ids served on this session, oldest first.
export const getSeenContents = () => {
  return readSeenContents().items.slice();
};

// Returns true only when the id was not on the list yet.
export const addSeenContent = (contentId) => {
  if (!contentId) {
    return false;
  }
  const id = String(contentId);

  try {
    const stored = readSeenContents();
    if (stored.items.includes(id)) {
      return false;
    }

    stored.items.push(id);
    if (stored.items.length > MAX_SEEN_CONTENTS) {
      stored.items = stored.items.slice(-MAX_SEEN_CONTENTS);
    }

    localStorage.setItem(GS_SEEN_CONTENTS, JSON.stringify(stored));
    return true;
  } catch (e) {
    console.error("Error storing seen content:", e);
    return false;
  }
};
