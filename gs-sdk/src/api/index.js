import {
  httpGet,
  httpPost,
  httpPut,
  httpPostFormData,
  configure,
  httpPatch,
  httpPublicGet,
} from "../utils/http";
import {
  setSession,
  addDataToSession,
  clearSession,
  isTokenValid,
  getToken,
  checkSameClientId,
  setClientId,
  getSession,
  getVUUID,
  setVUUID,
  configureStorage,
} from "../utils/storage";
import {
  jsonToQueryString,
  getParam,
  isSearchReferral,
} from "../utils/urlParam";
import { setupContentSelector } from "../utils/configure";
import { getContentByContext, invalidateContentCache } from "./content";
import { getProductUrlLookup } from "../utils/productLookup";
import {
  readAffinityCache,
  saveAffinityCache,
  clearAffinityCache,
} from "../utils/affinityCache";
import { notifyCartInteraction } from "./cart";
import { getSharedToken, clearToken } from "../utils/session";
import { initVendorFenicio } from "../vendors/fenicio";
import { subscribeQueue } from "../utils/queue";
import { addToQueue } from "../utils/queue";
import {
  getGAId,
  markSessionEvent,
  trackGopersonalProductClickById,
  trackGopersonalProductClickByField,
} from "../utils/ga";
import {
  ensureVarify,
  getAppliedExperimentBySlug,
  getAppliedExperiments,
} from "../utils/varify";
window.gsStore = {
  interactionCount: 0,
};

const COOKIE_FALLBACK_CLIENT_IDS = ["aPlEvUhcwYr76idR", "aExoXxtrCJ6I40ud"];

// variationIds lists the experiment variants allowed traffic
const CUSTOM_TRAFFIC_SPLIT_RULES = [

];

async function resolveTrafficSplitFlow(clientId) {
  const rule = CUSTOM_TRAFFIC_SPLIT_RULES.find(
    (trafficSplitRule) => trafficSplitRule.clientId === clientId,
  );

  if (!rule) {
    return false;
  }

  await ensureVarify(rule.varifyIid);

  let appliedExperiment = getAppliedExperimentBySlug(rule.experimentSlug);
  if (!appliedExperiment) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    appliedExperiment = getAppliedExperimentBySlug(rule.experimentSlug);
  }

  const appliedExperiments = getAppliedExperiments();
  window.gsLog("Varify traffic split state", {
    experimentSlug: rule.experimentSlug,
    experiments: appliedExperiments,
    appliedExperiment,
  });

  if (!appliedExperiment) {
    return false;
  }

  // Skip traffic when the applied variant is not in the allowed list for this client
  const shouldSkipTraffic = !rule.variationIds.includes(appliedExperiment.variationId);

  if (shouldSkipTraffic) {
    window.gsLog("Varify traffic split status", {
      status: "skip",
      variationId: appliedExperiment.variationId,
      allowedVariationIds: rule.variationIds,
    });
  }

  return shouldSkipTraffic;
}

export const init = async (clientId, options) => {
  if (options.playgroundToken) {
    clearSession();
    clientId = configure(clientId);
    configureStorage({ cookieFallback: COOKIE_FALLBACK_CLIENT_IDS.includes(clientId) });
    setClientId(clientId);
    setSession({
      token: options.playgroundToken,
    });
    return clientId;
  }

  // window.gsLog('Init Options', JSON.stringify(options));
  window.gsConfig.includeDraft = options.includeDraft;
  window.gsConfig.draftContentId = options.draftContentId || null;

  clientId = configure(clientId, options.apiBaseURL);
  configureStorage({ cookieFallback: COOKIE_FALLBACK_CLIENT_IDS.includes(clientId) });
  const clientOrigin = window.location.origin;

  const sameClientId = checkSameClientId(clientId);
  const reset = getParam("gsReset");
  if (reset || !sameClientId) {
    console.log("Resetting session because", sameClientId, "or", reset);
    clearSession();
    setClientId(clientId);
  }

  if (options.readSharedSession) {
    try {
      const sharedSession = await getSharedToken();
      if (sharedSession) {
        const keepTs = true; // keep the timestamp of the shared session to refresh the session
        setSession(sharedSession, keepTs);
        if (sharedSession.vuuid) {
          setVUUID(sharedSession.vuuid);
        }
      }
    } catch (error) {
      console.warn('Could not get shared session, will create new one:', error);
    }
  }

  const customSkipTraffic = await resolveTrafficSplitFlow(clientId);
  if (customSkipTraffic) {
    //Clear session and token
    clearSession();
    return;
  }

  const gaId = getGAId();

  if (isTokenValid()) {
    const obj = getToken();
    const session = getSession();
    window.gsConfig.disableGa4 = session.disableGa4 === true;
    executeInitialLoad(clientId, session, options);
    subscribeQueue();
    // El client id, igual que cuando la sesion se crea: quien llama lo usa
    // como tal (logout lo manda al server).
    return clientId;
  } else {
    console.log("Token not valid, getting new one");
  }

  let q = "?";
  if (options.byPassCache) {
    q += "byPassCache=true";
  }

  let externalSessionId;
  if (options.multipleDomains) {
    try {
      externalSessionId = await getSharedToken();
    } catch (error) {
      console.warn('Could not get external session ID:', error);
    }
  }

  let vuuid = getVUUID();
  if (!vuuid) {
    vuuid = generateUUID();
    setVUUID(vuuid);
  }

  try {
    const obj = await httpPost(`/channel/init${q}`, {
      clientId,
      externalSessionId,
      gsVUID: vuuid,
      firstURL: window.location.href,
      gaId: gaId,
    });
    setSession(obj);
    window.gsConfig.disableGa4 = obj.disableGa4 === true;

    if (obj.hasSessionSplitTraffic) {
      markSessionEvent();
    }
    const gsElementSelector = getParam("gsElementSelector");
    const gsContentKey = getParam("gsContentKey");

    if (gsElementSelector != null && gsContentKey != null) {
      await setupContentSelector(gsContentKey);
    }
    executeInitialLoad(clientId, obj, options);
    subscribeQueue();
    return clientId;
  } catch (e) {
    return;
  }
};

function generateUUID() {
  // Generate a random UUID
  function uuidv4() {
    try {
      return self.crypto.randomUUID();
    } catch (e) {
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
        /[xy]/g,
        function (c) {
          var r = (Math.random() * 16) | 0,
            v = c === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        },
      );
    }
  }

  // Get the current timestamp
  function getTimestamp() {
    return Date.now();
  }

  // Generate the UUID and timestamp
  const uuid = uuidv4();
  const timestamp = getTimestamp();

  // Return the prefixed string
  return `_gsVUUID_${uuid}_${timestamp}`;
}

async function executeInitialLoad(clientId, session, options) {
  if (options.singlePage) {
    return;
  }

  if (options && options.provider == "Magento_V2") {
    try {
      if (window.location.pathname.startsWith("/gpsearch")) {
        document
          .querySelectorAll("a.product-item-photo")
          .forEach(function (anchor) {
            let href = anchor.getAttribute("href");
            if (href) {
              anchor.setAttribute("href", href.replace(/([^:]\/)\/+/g, "$1"));
            }
          });

        document.querySelectorAll("a.product-item-link").forEach((element) => {
          // Get the current href attribute of the element
          let url = element.getAttribute("href");

          // Replace double slashes with a single slash, excluding the protocol part (e.g., http:// or https://)
          let updatedUrl = url.replace(/([^:])\/\//g, "$1/");

          // Update the href attribute with the corrected URL
          element.setAttribute("href", updatedUrl);
        });
      }
    } catch (e) {}
  }
  if (options && options.provider && options.provider != "Custom") {
    if (options.provider.toUpperCase() == "MAGENTO") {
      try {
        require("../providers/magentoV2").install(options);
      } catch (e) {
        window.gsLog("Error installing Provider", e);
      }
    }

    // if (options.provider.toUpperCase() == 'VTEX') {
    //   options.singlePage = true;
    // }

    const context = getPageType(options.provider);
    if (context) {
      let { pageType, ...contentWithoutPageType } = context;
      contentWithoutPageType.singlePage = options.singlePage == true;
      getContentByContext(pageType, contentWithoutPageType);
      return;
    }
  }

  window.gsLog("session.channelConfig4", session.channelConfig);

  if (session.channelConfig) {
    const channelConfig = session.channelConfig
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t");

    // Extract the function body from the string
    const functionBody = channelConfig.slice(
      channelConfig.indexOf("{") + 1,
      channelConfig.lastIndexOf("}"),
    );
    // Create a new function using the extracted body
    const determinePageType = new Function(functionBody);
    // Call the function and get the result
    const context = determinePageType();

    const { pageType, ...contentWithoutPageType } = context;
    const result = await getContentByContext(pageType, contentWithoutPageType);
    return;
  } else if (options.context) {
    // TODO implement this
    const { pageType, ...contentWithoutPageType } = options.context;
    const result = await getContentByContext(pageType, contentWithoutPageType);
  } else {
    // assume context 'other'
    if (!options.noDefaultContext) {
      const result = await getContentByContext("other", {});
    }
  }
}

function getPageType(provider) {
  if (provider && provider.toUpperCase() === "VTEX") {
    window.gsLog("Init Vendor VTEX");

    let path = window.location.pathname;
    let hash = window.location.hash; // Added to consider the hash in the URL
    let url = window.location.href;

    // New regex pattern to match paths ending with "/p" before query parameters
    const productDetailRegex = /\/[^/]+\/p$/;
    if (productDetailRegex.test(path)) {
      return { pageType: "product_detail", url };
    }

    // Adjusted to check for both the pathname and hash for the checkout page
    if (path.startsWith("/checkout/") && hash.includes("#/cart")) {
      return { pageType: "checkout" }; // Changed 'cart' to 'checkout' to match your requirement
    }

    // Default case if none of the above conditions are met
    return { pageType: "unknown" };
  }

  return undefined;
}

export const clearSharedSession = (clientId) => {
  clearToken(clientId);
};

// Adds the init provider (lowercase, e.g. "vtex") unless the payload already
// has one. The API uses it to handle platform quirks, like VTEX pixel prices
// coming in cents, without per-project lists.
const withProvider = (data = {}) => {
  const provider = window.gsConfig?.options?.provider;
  if (!provider || !data || typeof data !== "object" || data.provider) {
    return data;
  }
  return { ...data, provider: String(provider).toLowerCase() };
};

// On VTEX and Tiendanube the checkout can only identify a shopper by email, and
// the API only looks a customer up by email when the login carries no id. Sending
// the storefront's platform id would split one shopper into two customers (one
// keyed by email from the checkout or an imported list, one by id from the
// storefront), so there the email alone identifies the customer. Existing customers
// keyed by the platform id still match, since the API finds them by their stored email.
const VALID_LOGIN_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const EMAIL_IDENTITY_PROVIDERS = ["VTEX", "TIENDANUBE"];

const identifiesByEmail = (provider, email) =>
  EMAIL_IDENTITY_PROVIDERS.includes(String(provider || "").toUpperCase()) &&
  typeof email === "string" &&
  VALID_LOGIN_EMAIL.test(email.trim());

// The VTEX IO pixel app calls gsSDK.login as soon as the script loads, which can be
// before init sets gsConfig.options. Without a provider the login went out with the
// VTEX userId and duplicated the customer created by the checkout's email login, so
// a VTEX page is recognized on its own (synchronous globals only, nothing awaited).
const resolveLoginProvider = () => {
  const configured = window.gsConfig?.options?.provider;
  if (configured) {
    return configured;
  }
  const runtime = window.__RUNTIME__;
  if (window.vtexjs || (runtime && typeof runtime.account === "string" && runtime.account)) {
    return "vtex";
  }
  return undefined;
};

export const login = (id, data = {}) => {
  clearAffinityCache();
  addDataToSession("customer_id", id);
  if (data.email) {
    addDataToSession("customer_email", data.email);
  }
  let provider;
  try {
    provider = resolveLoginProvider();
    if (provider) {
      data.provider = String(provider).toLowerCase();
    }
  } catch (error) {
    console.error("Error setting provider:", error);
  }
  if (identifiesByEmail(provider, data.email)) {
    // The API matches the stored email exactly (it only lowercases).
    data.email = data.email.trim().toLowerCase();
    delete data.customerId;
  } else {
    data.customerId = id;
  }
  return httpPost(`/channel/login`, data);
};

export const setCustomerCookies = (status) => {
  return httpPut("/channel/cookies-status", { status });
};

export const updateCustomerData = (data) => {
  return httpPut("/channel/update-customer", data);
};

export const getCustomerSession = () => {
  return getSession();
};

// Cabecera para las personalizaciones que consultan search.gopersonal.ai con su propio fetch:
//   headers: { 'Content-Type': 'application/json', ...window.gsSDK?.searchAuth?.() }
// Sin sesion devuelve {}: la busqueda sale igual, sin identificar.
export const searchAuth = () => {
  const token = getSession()?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const loginEmail = (email) => {
  clearAffinityCache();
  return httpPost(`/channel/login`, { email: email });
};

export const setEmailSubscription = async (optIn) => {
  if (typeof optIn !== "boolean") {
    throw new TypeError("Email subscription must be a boolean");
  }
  return httpPost("/channel/email-subscription", { optIn });
};

export const addInteraction = (interactionData) => {
  window.gsStore.interactionCount++;
  // ev.emit('interaction', interactionData);
  const now = new Date().getTime();
  const expirationDate = now + 24 * 60 * 60 * 1000; // Add 24 hours
  const type = "interaction-" + interactionData.event;
  addToQueue({
    expirationDate,
    type,
  });

  invalidateContentCache();


  const hasImpressionId = getParam("gsImpressionId");

  if (interactionData.event == "view" && hasImpressionId) {
    interactionData.impressionId = hasImpressionId;
    const shouldTrackGa4Click = getParam("gsGa4ClickSent") !== "true";
    const listName = getParam("gsListName") || "gopersonal_list";
    const index = getParam("gsIndex") || 0;

    if (shouldTrackGa4Click && Array.isArray(interactionData.preProcess)) {
      for (const entry of interactionData.preProcess) {
        const [action, field] = entry.split(":");
        if (action === "findItemByField" && field) {
          try {
            trackGopersonalProductClickByField(field, interactionData.fieldValue, listName, index);
          } catch (error) {
            console.error("Error tracking gopersonal product click by field:", error);
          }
        }
      }
    } else if (shouldTrackGa4Click) {
      const itemId = interactionData.item;
      if (itemId) {
        try {
          trackGopersonalProductClickById(itemId, listName, index);
        } catch (error) {
          console.error("Error tracking gopersonal product click:", error);
        }
      }
    }
  } else if (interactionData.event == "view" && isSearchReferral()) {
    const itemId = interactionData.item;
    if (itemId) {
      trackGopersonalProductClickById(itemId, "Gopersonal - Search Results", 0);
    }
  }

  // Variante por URL (ver utils/productLookup): solo el view del producto de la
  // pagina; si el server no la encuentra, queda el item que vino.
  const productUrl = getProductUrlLookup();
  if (
    productUrl &&
    interactionData.event == "view" &&
    interactionData.item &&
    !interactionData.preProcess &&
    String(interactionData.item) === String(window.gsConfig?.options?.context?.product_id)
  ) {
    interactionData = {
      ...interactionData,
      preProcess: ["findItemByField:url"],
      fieldValue: productUrl,
    };
  }

  //exclude project with own sku resolution
  if (window.gsConfig?.options?.provider === "Luna" && getSession()?.project !== "672154a195567b6f32f56407" && interactionData.item) {
    const { item, ...rest } = interactionData;
    interactionData = {
      ...rest,
      preProcess: ["findItemByField:sku_list"],
      fieldValue: item,
    };
  }

  rememberInteraction(interactionData);
  const request = httpPost(`/interaction`, withProvider(interactionData));
  request.then(() => notifyCartInteraction(interactionData.event)).catch(() => {});
  return request;
};

// Última interacción de esta página, para plantillas que reaccionan a ella (ej. el pop-up
// de sugerencias al agregar al carrito, disparado por "Interacción: carrito"). Del lado del
// servidor la interacción se procesa unos segundos después, así que no se puede leer de ahí.
const rememberInteraction = (interactionData) => {
  if (!interactionData || !interactionData.event) return;
  window.gsStore.lastInteraction = {
    event: interactionData.event,
    item: interactionData.item != null ? String(interactionData.item) : undefined,
    preProcess: interactionData.preProcess,
    fieldValue: interactionData.fieldValue,
    quantity: interactionData.quantity,
    at: Date.now(),
  };
};

export const getLastInteraction = () => window.gsStore.lastInteraction || null;

export const addInteractionState = (state, options = {}) => {
  window.gsStore.interactionCount++;
  let event = "";
  if (state == "cart") {
    event = "purchase";
  }
  const now = new Date().getTime();
  const expirationDate = now + 24 * 60 * 60 * 1000; // Add 24 hours
  const type = "interaction-" + event;
  addToQueue({
    expirationDate,
    type,
  });

  // Cart/purchase changes should refresh recommendations
  invalidateContentCache();

  return httpPost(`/interaction/state/${state}`, withProvider(options));
};

export const findState = () => {
  return httpGet(`/channel/state`);
};

export const findLastInteractions = (limit = 10) => {
  return httpGet(`/channel/last-interactions?limit=${limit}`);
};

export const reorderCategories = (interactions, categories) => {
  const categoryCounts = new Map();

  interactions.forEach((interaction) => {
    // Check if data and itemData exist
    if (interaction.data && interaction.data.itemData) {
      const categoryIds = interaction.data.itemData.category_ids;
      // Check if category_ids exists and is a string
      if (typeof categoryIds === "string") {
        categoryIds.split(",").forEach((categoryId) => {
          const trimmedId = categoryId.trim();
          if (trimmedId) {
            categoryCounts.set(
              trimmedId,
              (categoryCounts.get(trimmedId) || 0) + 1,
            );
          }
        });
      }
    }
  });

  const updatedCategories = categories.map((category) => ({
    ...category,
    interactionCount: categoryCounts.get(String(category.id)) || 0,
  }));

  updatedCategories.sort((a, b) => b.interactionCount - a.interactionCount);

  return updatedCategories;
};

export const updateState = (obj) => {
  return httpPut(`/channel/state`, obj);
};

export const addBulkInteractions = (interactions) => {
  if (interactions.length == 0) {
    return;
  }

  const id = generateUniqueId();
  const interactionData = interactions[0];
  const now = new Date().getTime();
  const expirationDate = now + 24 * 60 * 60 * 1000; // Add 24 hours
  const type = "interaction-" + interactionData.event;
  addToQueue({
    expirationDate,
    type,
  });

  rememberInteraction(interactions[interactions.length - 1]);
  const request = httpPost(`/interaction/bulk`, {
    transactionId: id,
    events: interactions.map((interaction) => withProvider(interaction)),
  });
  request.then(() => notifyCartInteraction(interactions.map((interaction) => interaction.event))).catch(() => {});
  return request;
};

export const addFeedback = (feedbackData) => {
  // Implementation of logout will depend on your specific API
  return httpPost(`/feedback`, feedbackData);
};

export const addItemFeedback = (feedbackData = {}) => {
  const hasItemIdentity =
    feedbackData.item != null ||
    feedbackData.sku != null ||
    feedbackData.fieldValue != null;

  if (!hasItemIdentity || feedbackData.rate == null) {
    return;
  }

  return httpPost(`/feedback/items`, feedbackData);
};

export const getItemFeedbackSummary = (item) => {
  if (item == null) {
    return;
  }

  return httpGet(`/feedback/items/summary?item=${encodeURIComponent(item)}`);
};

export const getItemFeedbackComments = (item, options = {}) => {
  if (item == null) {
    return;
  }

  let limit = options.limit != null ? Number(options.limit) : 10;
  if (isNaN(limit) || limit < 1) {
    limit = 10;
  }
  if (limit > 100) {
    limit = 100;
  }

  let skip = options.skip != null ? Number(options.skip) : 0;
  if (isNaN(skip) || skip < 0) {
    skip = 0;
  }

  return httpGet(
    `/feedback/items/comments?item=${encodeURIComponent(item)}&limit=${limit}&skip=${skip}`,
  );
};

export const triggerJourney = (data) => {
  // Implementation of logout will depend on your specific API
  return httpPost(`/journey/trigger`, data);
};

export const logout = (clientId) => {
  const session = getSession();
  if (!session["customer_id"]) {
    return;
  }
  // El pedido se arma antes de borrar la sesion: httpPost lee el token al
  // arrancar, y despues de clearSession salia con `Bearer undefined`.
  const request = httpPost(`/channel/logout`, { clientId });
  clearSession();
  clearAffinityCache();
  window.gsResetSession();
  return request;
};

// Tope de pagina de GET /public/items en discover.
const PUBLIC_ITEMS_MAX_LIMIT = 5000;

export const getItems = async (params) => {
  const limit = params.limit || 20;
  const offset = params.offset || 0;
  let q = `?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`;

  if (params.where) {
    const whereString = JSON.stringify(params.where);
    q += `&where=${encodeURIComponent(whereString)}`;
  }

  if (params.sortBy) {
    const sortByString = JSON.stringify(params.sortBy);
    q += `&sortBy=${encodeURIComponent(sortByString)}`;
  }

  // El listado depende solo del proyecto y del query, no del visitante: se pide por la ruta
  // publica, que lleva el proyecto en la URL y se cachea en el edge (10 min). Va sin token, asi
  // que tampoco dispara el preflight. La ruta con token queda para lo que la publica no cubre
  // (sin proyecto en la sesion, mas de 5000 items por pagina, valores raros) y como respaldo si
  // la publica falla.
  const project = getSession()?.project;
  const pageSize = Number(limit);
  const pageStart = Number(offset);
  const publicCovers =
    project && pageSize >= 0 && pageSize <= PUBLIC_ITEMS_MAX_LIMIT && pageStart >= 0;
  if (publicCovers) {
    try {
      return await httpPublicGet(`/public/items/${project}${q}`);
    } catch (e) {
      window.gsLog?.("getItems: public route failed, using the authenticated one", e);
    }
  }

  return httpGet(`/item${q}`);
};

export const downloadSearchAutocompleteIndex = async () => {
  const sessionObj = getSession();
  const project = sessionObj.project;
  return httpPublicGet(`/public/search-autocomplete/${project}`);
};

export const getTopSearches = async (options = {}) => {
  const sessionObj = getSession();
  const project = sessionObj.project;
  let limit = options.limit != null ? Number(options.limit) : 10;
  if (!Number.isInteger(limit) || limit < 1) {
    limit = 10;
  }
  if (limit > 100) {
    limit = 100;
  }

  return httpPublicGet(`/public/top-searches/${project}`, { limit });
};

export const getSearchHistory = async (options = {}) => {
  let limit = options.limit != null ? Number(options.limit) : 10;
  if (!Number.isInteger(limit) || limit < 1) {
    limit = 10;
  }
  if (limit > 100) {
    limit = 100;
  }

  return httpGet(`/channel/search-history?limit=${limit}`);
};

export const searchChat = async (payload) => {
  return httpPost(`/item/search-chat`, payload);
};

export const isSearch = async (payload) => {
  return httpPost(`/item/search-chat-is-search`, payload);
};

export const searchAutoFilter = async (filters, input) => {
  const endpoint = "/item/search-filter-builder";
  const payload = {
    filters,
    input,
  };
  return httpPost(endpoint, payload);
};

/**
 * Autocomplete del buscador (lo que se muestra mientras la persona escribe):
 *   { suggestions: [{ query, count }],   búsquedas reales que completan lo escrito, las más hechas primero
 *     brands: [{ value, count }],        marcas de lo buscado, ordenadas por popularidad
 *     categories: [{ value, ... }],      categoría principal y relacionadas
 *     relaxed, unknown, intent, totalHits }
 * `suggestions` y las categorías relacionadas se completan solo en los proyectos que tienen el
 * clasificador de búsquedas entrenado y activado; en el resto vienen vacías.
 * options.limit: cantidad de marcas/categorías (1-20, default 8).
 * options.suggestionsOnly: true = solo `suggestions` (sin marcas ni categorías, más rápido).
 * options.relatedCategories (0-9) y options.minRelatedScore (0-1): pisan la cantidad y el parecido
 *   mínimo de las categorías relacionadas configurados en el proyecto (para probar valores).
 */
export const searchAutocomplete = async (query, options = {}) => {
  let limit = options.limit != null ? Number(options.limit) : 8;
  if (!Number.isInteger(limit) || limit < 1) limit = 8;
  if (limit > 20) limit = 20;
  let extra = "";
  // Solo búsquedas sugeridas (sin marcas ni categorías).
  if (options.suggestionsOnly) extra += "&suggestionsOnly=1";
  // Overrides para probar valores: cantidad de categorías relacionadas y parecido mínimo (0-1).
  if (options.relatedCategories != null) extra += `&relatedCategories=${Number(options.relatedCategories)}`;
  if (options.minRelatedScore != null) extra += `&minRelatedScore=${Number(options.minRelatedScore)}`;
  return httpGet(`/item/search-filter-facelets?mode=autocomplete&limit=${limit}${extra}&query=${encodeURIComponent(query || "")}`);
};

const MENU_ORDER_TIMEOUT_MS = 1500;
const menuOrderMemo = new Map();

/**
 * Ordena las opciones de un menú según la afinidad del usuario (POST /menu/order en discover).
 *   const { items, promoted, mapped } = await gsSDK.orderMenu(["Electrohogar", "Televisores", ...]);
 *   const { items } = await gsSDK.orderMenu(lis.map((el) => ({ label: el.textContent.trim(), el })));
 * `menu` es un array de strings o de objetos con `label` (lo demás del objeto se devuelve tal cual,
 * así se puede pasar el elemento del DOM y recibirlo ya ordenado).
 * Devuelve { items: menu reordenado, order: índices del menú original, promoted: índices que
 * subieron, mapped }. mapped false = el server todavía no mapeó ese menú (lo hace en segundo
 * plano, la próxima llamada ya viene ordenada). Nunca rechaza: ante error o timeout devuelve el
 * orden original. options.timeout en ms (default 1500). options.level: "suave" | "medio" |
 * "alto" (cuántas opciones pueden subir; sin level, el del proyecto).
 */
export const orderMenu = async (menu, options = {}) => {
  const entries = Array.isArray(menu) ? menu : [];
  const labels = entries.map((entry) => String((entry && typeof entry === "object" ? entry.label : entry) ?? "").trim());
  const same = (extra = {}) => ({ items: entries.slice(), order: entries.map((_, i) => i), promoted: [], mapped: false, ...extra });
  if (!labels.length || labels.some((label) => !label)) return same({ reason: "invalid_menu" });

  // Una respuesta definitiva por menú y página: ya ordenado, no cambia mientras la persona
  // no navega.
  const level = options.level ? String(options.level) : undefined;
  const key = JSON.stringify([labels, level || ""]);
  if (!menuOrderMemo.has(key)) {
    const timeout = Number(options.timeout) > 0 ? Number(options.timeout) : MENU_ORDER_TIMEOUT_MS;
    const request = httpPost("/menu/order", level ? { menu: labels, level } : { menu: labels })
      .catch((e) => {
        window.gsLog?.("orderMenu error", e);
        return null;
      });
    const response = await Promise.race([
      request,
      new Promise((resolve) => setTimeout(() => resolve(null), timeout)),
    ]);
    // Si falló o tardó no se memoriza: la próxima llamada vuelve a intentar.
    if (!response) return same({ reason: "unavailable" });
    // Tampoco las respuestas provisorias (menú todavía sin mapear, persona sin historial):
    // cambian en segundos, y en la misma página la persona puede ver productos después.
    if (!response.mapped || response.reason) {
      return orderMenuResult(entries, response, same);
    }
    menuOrderMemo.set(key, response);
  }

  return orderMenuResult(entries, menuOrderMemo.get(key), same);
};

const orderMenuResult = (entries, response, same) => {
  const order = Array.isArray(response.order) ? response.order : [];
  const valid = order.length === entries.length && new Set(order).size === order.length &&
    order.every((i) => Number.isInteger(i) && i >= 0 && i < entries.length);
  if (!valid) return same({ reason: response.reason || "invalid_response" });

  return {
    items: order.map((i) => entries[i]),
    order,
    promoted: response.promoted || [],
    mapped: !!response.mapped,
    reason: response.reason,
  };
};

export const searchFilterFacelets = async (query = undefined) => {
  const endpoint = "/item/search-filter-facelets";
  const queryParam = query ? `?query=${encodeURIComponent(query)}` : "";
  return httpGet(`${endpoint}${queryParam}`);
};

// El texto buscado iba crudo en la URL: un `&`, `#` o `+` la rompia. Se
// codifica, salvo que ya venga codificado (quien llama pudo haberlo hecho para
// esquivar el problema): en ese caso se deja como esta, igual que antes.
const encodeQuery = (input) => {
  const text = String(input ?? "");
  try {
    if (decodeURIComponent(text) !== text) {
      return text;
    }
  } catch (e) {
    // Un `%` suelto ("50% off"): es texto crudo.
  }
  return encodeURIComponent(text);
};

export const search = async (input, params) => {
  let q = `?query=${encodeQuery(input)}`;

  if (params.insta) {
    q += `&insta=1`;
  }
  if (params.limit) {
    q += `&limit=${params.limit}`;
  }
  if (params.includeAllItemFields) {
    q += `&includeAllItemFields=${params.includeAllItemFields}`;
  }

  if (window.gsSearchOptions && window.gsSearchOptions.hasRetrievalQA) {
    q += `&hasRetrievalQA=${window.gsSearchOptions.hasRetrievalQA}`;
  }

  if (params.ignoreMetrics) {
    q += `&ignoreMetrics=true`;
  }

  if (params.type) {
    q += `&typeOverride=${params.type}`;
  }

  if (params.filter) {
    q += `&jsonFilter=${encodeURIComponent(JSON.stringify(params.filter))}`;
  }

  const maxRetries = 3;
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await httpGet(`/item/search${q}`);
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
      }
    }
  }

  throw lastError;
};

export const searchAnswer = async (input, params) => {
  const payload = {
    input: input,
    ...params,
  };
  return httpPost(`/item/search-answer`, payload);
};

export const searchRedirect = async (input, params) => {
  let q = `?query=${encodeQuery(input)}`;

  if (params.searchResultId) {
    q += `&searchResultId=${params.searchResultId}`;
  }

  return httpGet(`/item/search-redirect${q}`);
};

export const searchBulk = async (payload) => {
  return httpPost(`/item/bulk-search`, payload);
};

export const searchResult = async (payload) => {
  return httpPost(`/item/search-result`, payload);
};

export const updateSearchResult = async (id, payload) => {
  payload.id = id;
  return httpPatch(`/item/search-interaction`, payload);
};

export const imageSearch = async (formData, params) => {
  let q = `?sdk=1`;
  if (params.text && params.text.length > 0) {
    q += `&text=${encodeURIComponent(params.text)}`;
  }
  if (window.gsSearchOptions && window.gsSearchOptions.hasMultimodal) {
    q += `&hasMultimodal=${window.gsSearchOptions.hasMultimodal}`;
    q += `&ignoreRanking=${window.gsSearchOptions.hasMultimodal}`;
  }

  if (params.ignoreMetrics) {
    q += `&ignoreMetrics=true`;
  }

  if (params.limit) {
    q += `&maxItems=${params.limit}`;
  }

  return httpPostFormData(`/item/image-search${q}`, formData);
};

export const voiceSearch = async (formData, params) => {
  let q = `?sdk=1`;
  if (params.text && params.text.length > 0) {
    q += `&text=${encodeURIComponent(params.text)}`;
  }
  if (window.gsSearchOptions && window.gsSearchOptions.hasMultimodal) {
    q += `&hasMultimodal=${window.gsSearchOptions.hasMultimodal}`;
    q += `&ignoreRanking=${window.gsSearchOptions.hasMultimodal}`;
  }
  if (params.limit) {
    q += `&limit=${params.limit}`;
  }

  if (params.ignoreMetrics) {
    q += `&ignoreMetrics=true`;
  }

  return httpPostFormData(`/item/voice-search${q}`, formData);
};

export const uploadImage = async (formData, params) => {
  return httpPostFormData(`/item/upload`, formData);
};

export const getCount = async (params) => {
  let q = ``;

  if (params.where) {
    const whereString = JSON.stringify(params.where);
    q += `?where=${encodeURIComponent(whereString)}`;
  }

  return httpGet(`/item/count${q}`);
};

export const getItemById = async (id) => {
  return httpGet(`/item/${id}`);
};

// Products by id or parent_id, in the order asked for. Unknown or inactive ids
// are skipped; a parent_id returns every active variant under it. Use this to
// hydrate products a widget already knows (metafields, sibling colours) instead
// of a recommendation call with a {$in: ids} filter: the server caches per
// product, so it stays cheap however many different lists shoppers produce.
const ITEMS_BY_IDS_BATCH = 250;

export const getItemsByIds = async (ids, options = {}) => {
  const field = options.field === 'parent_id' ? 'parent_id' : 'id';
  const unique = [...new Set((ids || [])
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String))];
  if (!unique.length) return [];

  const batches = [];
  for (let i = 0; i < unique.length; i += ITEMS_BY_IDS_BATCH) {
    batches.push(unique.slice(i, i + ITEMS_BY_IDS_BATCH));
  }
  const pages = await Promise.all(batches.map((batch) => httpPost('/item/by-ids', { ids: batch, field })));
  return pages.flatMap((page) => (page && Array.isArray(page.resultData) ? page.resultData : []));
};

export const getRanking = async (ranking, params) => {
  const q = jsonToQueryString(params || {});
  return httpGet(`/item/ranking/${ranking}/${q}`);
};

export const reRank = async (ranking, params) => {
  const affinityField = params.affinityField;
  const items = params.items;
  return httpPost(`/item/rerank/${ranking}/?affinityField=${affinityField}`, {
    items,
  });
};

export const getFieldValues = async (params) => {
  const field = params.field || "category";
  return httpGet(`/item/custom-attributes/${field}`);
};

export const setPreferences = (params) => {
  return httpPut(`/channel/preferences`, params);
};

export const getState = (params = {}) => {
  return httpGet(`/channel/state`);
};

// Clave de la afinidad guardada: proyecto y customer, o sesión si es anónimo
function getAffinityCacheKey() {
  const session = getSession();
  const visitor = session.customer_id || session.sessionId || "";
  return `${session.project || ""}::${visitor}`;
}

// Pide la afinidad al servidor y la guarda con la clave del visitante que la pidió
async function fetchAffinity(key) {
  const data = await httpGet(`/channel/whoiam/affinity`);
  saveAffinityCache(key, data);
  return data;
}

// Devuelve la afinidad guardada al instante y la refresca; sin guardada o con ignoreCache, espera al servidor
export const getAffinity = async (params = {}) => {
  const key = getAffinityCacheKey();

  // Con ignoreCache siempre se espera la respuesta del servidor
  if (params.ignoreCache) {
    return fetchAffinity(key);
  }

  // Sin afinidad guardada se espera la respuesta del servidor
  const cached = readAffinityCache(key);
  if (!cached) {
    return fetchAffinity(key);
  }

  // Con afinidad guardada se responde al instante y se refresca en segundo plano
  fetchAffinity(key).catch(() => {});
  return cached;
};

export const getAffinityCustomer = (params = {}) => {
  return httpGet(`/channel/whoiam?includeCustomer=true`);
};

// Saldo de lealtad del cliente de la sesión. `{ enabled: false }` si el proyecto
// no tiene programa o no habilitó mostrar el saldo en el storefront.
export const getLoyalty = () => {
  return httpGet(`/personal/loyalty`);
};

function generateUniqueId() {
  let array = new Uint8Array(16);
  window.crypto.getRandomValues(array);
  const time = new Date().getTime();
  return (
    time +
    Array.from(array)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

export const getCurrentSession = () => {
  const session = getSession();
  return session;
};
