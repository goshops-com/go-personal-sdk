import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

async function loadStorefrontHelpers(globals = {}) {
  const path = new URL("../libs/tiendanube.js", import.meta.url);
  const source = (await readFile(path, "utf8")).replace(
    "  if (redirectToCheckoutIfRequested()) {\n    return;\n  }\n  setupUrlChangeDetection();\n  captureAccountForms();\n  loadGSSDK();",
    "  globalThis.__test = { readAccountFields, redirectToCheckoutIfRequested, identifyCustomer };"
  );
  const context = vm.createContext({ console, URL, ...globals });

  vm.runInContext(source, context);
  return context.__test;
}

// A storefront just rich enough for the checkout shortcut: records the URL
// written by `history.replaceState` and the forms that get submitted.
function fakeStorefront(href, cart) {
  const replaced = [];
  const submitted = [];
  const element = (tag) => ({
    tag,
    children: [],
    appendChild(child) {
      this.children.push(child);
    },
    submit() {
      submitted.push(this);
    },
  });

  return {
    replaced,
    submitted,
    globals: {
      LS: { cart },
      window: { location: { href } },
      history: {
        state: null,
        replaceState(state, title, url) {
          replaced.push(url);
        },
      },
      document: { body: element("body"), createElement: element },
    },
  };
}

test("account profile extraction excludes the password", async () => {
  const { readAccountFields } = await loadStorefrontHelpers();
  const values = {
    name: " Ada Lovelace ",
    email: " ada@example.com ",
    phone: " 555 0100 ",
    password: "not-collected",
  };
  const form = {
    querySelector(selector) {
      const name = selector.match(/name="([^"]+)"/)?.[1];
      return name in values ? { value: values[name] } : null;
    },
  };

  assert.deepEqual(
    { ...readAccountFields(form) },
    {
      name: "Ada Lovelace",
      email: "ada@example.com",
      phone: "555 0100",
    }
  );
});

test("gsCheckout=1 posts the cart to the checkout and drops the flag", async () => {
  const store = fakeStorefront("https://store.test/productos/?gsCheckout=1&utm_source=email", {
    id: 2071920999,
    hash: "4fe3735fb3c6d1c09501f5a0f11adefb56c13900",
    items: [{ item_id: 1 }],
  });
  const { redirectToCheckoutIfRequested } = await loadStorefrontHelpers(store.globals);

  assert.equal(redirectToCheckoutIfRequested(), true);
  assert.deepEqual(store.replaced, ["https://store.test/productos/?utm_source=email"]);
  assert.equal(store.submitted.length, 1);

  const [form] = store.submitted;
  assert.equal(form.method, "post");
  assert.equal(form.action, "/comprar/");
  assert.deepEqual(
    form.children.map(({ type, name, value }) => ({ type, name, value })),
    [{ type: "hidden", name: "go_to_checkout", value: "1" }]
  );
});

test("gsCheckout=1 with an empty cart stays on the page", async () => {
  const store = fakeStorefront("https://store.test/?gsCheckout=1", {
    id: null,
    hash: null,
    items: [],
  });
  const { redirectToCheckoutIfRequested } = await loadStorefrontHelpers(store.globals);

  assert.equal(redirectToCheckoutIfRequested(), false);
  assert.deepEqual(store.replaced, ["https://store.test/"]);
  assert.equal(store.submitted.length, 0);
});

test("pages without gsCheckout=1 are left alone", async () => {
  const store = fakeStorefront("https://store.test/?gsCheckout=0", {
    id: 2071920999,
    items: [{ item_id: 1 }],
  });
  const { redirectToCheckoutIfRequested } = await loadStorefrontHelpers(store.globals);

  assert.equal(redirectToCheckoutIfRequested(), false);
  assert.deepEqual(store.replaced, []);
  assert.equal(store.submitted.length, 0);
});

// A signed-in storefront: `account` is what /account/info says (null = request fails),
// `stored` what localStorage holds.
function signedIn(account, stored = {}, customerId = 344323370) {
  const logins = [];
  const store = new Map(Object.entries(stored).map(([k, v]) => [k, JSON.stringify(v)]));
  const form = (values) => ({
    querySelector: (selector) => {
      const name = selector.match(/name="([^"]+)"/)?.[1];
      return values[name] ? { value: values[name] } : null;
    },
  });
  return {
    logins,
    store,
    globals: {
      LS: { customer: customerId },
      window: {
        gsSDK: { login: async (id, data) => logins.push({ id, ...data }) },
        localStorage: {
          getItem: (k) => store.get(k) ?? null,
          setItem: (k, v) => store.set(k, v),
          removeItem: (k) => store.delete(k),
        },
      },
      document: { querySelector: () => null },
      fetch: async () => ({ ok: account !== null, text: async () => "" }),
      DOMParser: class {
        parseFromString() {
          return { querySelector: () => form(account) };
        }
      },
    },
  };
}

test("a signed-in shopper is identified with the account's email", async () => {
  const page = signedIn({ email: " Ada@Example.com ", name: "Ada" });
  const { identifyCustomer } = await loadStorefrontHelpers(page.globals);
  await identifyCustomer();
  await identifyCustomer();

  assert.deepEqual(page.logins.map((l) => ({ ...l })), [
    { id: "344323370", param_updateCartFromCustomer: true, email: "ada@example.com", name: "Ada" },
  ]);
});

test("an email typed on a form never replaces the account's", async () => {
  const page = signedIn(
    { email: "ada@example.com" },
    { "gs-tn-account-pending": { ts: Date.now(), data: { email: "other@example.com" } } }
  );
  const { identifyCustomer } = await loadStorefrontHelpers(page.globals);
  await identifyCustomer();

  assert.equal(page.logins[0].email, "ada@example.com");
});

test("without the account's email there is no login, and a later page retries", async () => {
  const page = signedIn(null, {
    "gs-tn-account-pending": { ts: Date.now(), data: { email: "typed@example.com" } },
  });
  const { identifyCustomer } = await loadStorefrontHelpers(page.globals);
  await identifyCustomer();
  assert.equal(page.logins.length, 0);

  const retry = signedIn({ email: "ada@example.com" }, Object.fromEntries([...page.store].map(([k, v]) => [k, JSON.parse(v)])));
  const second = await loadStorefrontHelpers(retry.globals);
  await second.identifyCustomer();
  assert.equal(retry.logins.length, 1);
});
