import { httpGet, httpPost, httpPatch } from "../utils/http";
import { getProductUrlLookup } from "../utils/productLookup";

export const bestProducts = async (options = {}) => {
  let q = "";
  if (options.includeImpressionId) {
    q += "includeImpressionId=true";
  }
  return await httpGet(`/recommendations/best-products?${q}`);
};

export const byContext = async (options = {}) => {
  let context = options.context;
  const filter = options.filter;
  const recoOptions = options.options;

  const currentPageContext = window.gsConfig.options.context || {};
  if (!options.forceContext && currentPageContext.pageType == 'product_detail' && currentPageContext.product_id){
    // En la PDP la pagina manda el producto, pero content/variant/experience son de quien
    // pide (la plantilla): discover los guarda en la impresion (dataresult) para saber de
    // que personalizacion es. Sin ellos la impresion queda huerfana del content.
    const owner = {};
    for (const key of ['content', 'variant', 'experience']) {
      if (context && context[key] != null) owner[key] = context[key];
    }
    context = {
      ...owner,
      currentPage: {
        productId: currentPageContext.product_id + "",
      },
    };
    // Variante por URL (ver utils/productLookup): productId queda como fallback.
    const productUrl = getProductUrlLookup();
    if (productUrl) {
      context.currentPage.preProcess = { field: "url", fieldValue: productUrl };
    }
  }

  let filterVariable;
  if (filter || recoOptions) {
    const mergedFilter = filter
      ? {
          filter_string: filter,
        }
      : {};

    const mergedOptions = recoOptions
      ? {
          options: recoOptions,
        }
      : {};

    const mergedValue = {
      ...mergedOptions,
      ...mergedFilter,
    };

    filterVariable = {
      type: {
        id: "recoOptions",
      },
      value: mergedValue,
    };
  }

  const strategy = options.strategy || "similarity";
  const count = options.count || 10;

  let q = "";
  if (options.includeImpressionId) {
    q += "includeImpressionId=true";
  }

  const variables = [
    {
      type: {
        id: "gs_recoStrategy",
      },
      value: {
        id: strategy,
      },
    },
    {
      type: {
        id: "gs_recoCount",
      },
      value: count + "",
    },
  ];
  if (filterVariable) {
    variables.push(filterVariable);
  }

  if (options.gs_recoStrategyCustom) {
    variables.push({
      type: {
        id: "gs_recoStrategyCustom",
      },
      value: {
        _id: options.gs_recoStrategyCustom,
      },
    });
  }
  try {
    return await httpPost(`/recommendations/by-context?${q}`, {
      context: context,
      variables: variables,
    });
  } catch (error) {
    console.error("Error fetching recommendations by context:", error);
    return [];
  }
};

// Registra la impresión de productos que ya muestra el front y devuelve su impressionId
export const createImpression = async (options = {}) => {
  // Sin productos no hay impresión que registrar
  const ids = options.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return null;
  }

  // Envía los ids junto a la personalización a la que pertenecen
  const body = {
    ids,
    content: options.content,
    variant: options.variant,
    target: options.target,
    strategy: options.strategy,
  };

  try {
    const response = await httpPost("/recommendations/impression", body);
    return response.impressionId || null;
  } catch (error) {
    console.error("Error creating recommendation impression:", error);
    return null;
  }
};

export const openImpression = async (impressionId) => {
  try {
    if (
      !impressionId ||
      typeof impressionId !== "string" ||
      window.gsImpressionIds.includes(impressionId)
    ) {
      return;
    }

    window.gsImpressionIds.push(impressionId);
    return await httpPatch(`/recommendations/impression/${impressionId}`, {
      status: "opened",
    });
  } catch (error) {
    console.error("Error:", error);
    return;
  }
};
