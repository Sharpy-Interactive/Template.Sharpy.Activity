"use strict";
(() => {
  // node_modules/@sharpichka/sdk/dist/core.js
  var SDK_VERSION = "1";
  var LOCALES = ["ru", "en", "uk", "be"];
  var SLUG = /^[a-z][a-z0-9-]{0,63}$/;
  function isSlug(value) {
    return typeof value === "string" && SLUG.test(value) && !/\s/.test(value);
  }
  function record(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return null;
    if (![Object.prototype, null].includes(Object.getPrototypeOf(value)))
      return null;
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)))
      return null;
    for (const key of keys) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !d.enumerable || !("value" in d))
        return null;
    }
    return value;
  }
  function exact(value, required, optional = []) {
    return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
  }
  function boundedText(value, maximum, minimum = 0) {
    return typeof value === "string" && value.length >= minimum && value.length <= maximum;
  }
  function localeText(value, maximum) {
    const item = record(value);
    if (!item || !exact(item, LOCALES))
      return null;
    if (!LOCALES.every((key) => typeof item[key] === "string" && boundedText(item[key].trim(), maximum, 1) && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(item[key])))
      return null;
    return Object.freeze({ ru: item["ru"].trim(), en: item["en"].trim(), uk: item["uk"].trim(), be: item["be"].trim() });
  }
  function utcTime(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value))
      return false;
    const milliseconds = Date.parse(value);
    return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === (value.length === 20 ? value.replace("Z", ".000Z") : value);
  }
  function copyJson(value, maxBytes = 65536) {
    let nodes = 0;
    let characters = 0;
    const ancestors = /* @__PURE__ */ new Set();
    function visit(item, depth) {
      if (++nodes > 1e4 || depth > 12)
        throw new Error("invalid_json");
      if (item === null || typeof item === "boolean")
        return item;
      if (typeof item === "number" && Number.isFinite(item))
        return item;
      if (typeof item === "string") {
        characters += item.length;
        if (characters > maxBytes)
          throw new Error("json_limit");
        return item;
      }
      if (typeof item !== "object" || item === null || ancestors.has(item))
        throw new Error("invalid_json");
      ancestors.add(item);
      try {
        if (Array.isArray(item)) {
          if (Object.getPrototypeOf(item) !== Array.prototype || item.length > 2e3 || Reflect.ownKeys(item).length !== item.length + 1)
            throw new Error("invalid_json");
          return Array.from({ length: item.length }, (_, index) => {
            const d = Object.getOwnPropertyDescriptor(item, String(index));
            if (!d || !d.enumerable || !("value" in d))
              throw new Error("invalid_json");
            return visit(d.value, depth + 1);
          });
        }
        const raw = record(item);
        if (!raw)
          throw new Error("invalid_json");
        return Object.fromEntries(Object.entries(raw).map(([key, data]) => {
          if (key.length > 128)
            throw new Error("invalid_json");
          characters += key.length;
          if (characters > maxBytes)
            throw new Error("json_limit");
          return [key, visit(data, depth + 1)];
        }));
      } finally {
        ancestors.delete(item);
      }
    }
    const cloned = visit(value, 0);
    if (new TextEncoder().encode(JSON.stringify(cloned)).length > maxBytes)
      throw new Error("json_limit");
    return cloned;
  }

  // node_modules/@sharpichka/sdk/dist/panel-wire.js
  var encoder = new TextEncoder();
  var idPattern = /^[a-zA-Z0-9_-]{1,64}$/;
  function record2(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
  }
  function exactKeys(value, allowed) {
    return Object.keys(value).every((key) => allowed.includes(key));
  }
  function isReviewedUrl(value) {
    if (typeof value !== "string" || value.length > 2048)
      return false;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !url.hash && url.href === value;
    } catch {
      return false;
    }
  }
  function reviewedUrls(value) {
    if (!Array.isArray(value) || value.length > 20)
      return null;
    const items = Array.from(value);
    return items.every(isReviewedUrl) && new Set(items).size === items.length ? items : null;
  }
  function parseRuntimeNetwork(value) {
    const obj = record(value);
    if (!obj || !exactKeys(obj, ["images", "media", "http"]))
      return null;
    const images = reviewedUrls(obj["images"]);
    const media = reviewedUrls(obj["media"]);
    const rawHttp = obj["http"];
    if (!images || !media || !Array.isArray(rawHttp) || rawHttp.length > 20)
      return null;
    const http = [];
    for (const raw of rawHttp) {
      const item = record(raw);
      if (!item || !exactKeys(item, ["url", "methods"]) || !isReviewedUrl(item["url"]))
        return null;
      const rawMethods = item["methods"];
      if (!Array.isArray(rawMethods) || !rawMethods.length || rawMethods.length > 2)
        return null;
      const methods = Array.from(rawMethods);
      if (!methods.every((method) => method === "GET" || method === "POST") || new Set(methods).size !== methods.length || http.some((existing) => existing.url === item["url"]))
        return null;
      http.push({ url: item["url"], methods });
    }
    return { images, media, http };
  }
  function parseRuntimeView(value, network) {
    let count = 0;
    let characters = 0;
    const buttonIds = /* @__PURE__ */ new Set();
    const stringValue = (raw, max) => {
      if (typeof raw !== "string" || raw.length > max)
        return false;
      characters += raw.length;
      return characters <= 8e3;
    };
    function parse(raw, depth) {
      if (++count > 64 || depth > 6)
        return null;
      const node = record2(raw);
      if (!node)
        return null;
      const type = node["type"];
      if ((type === "text" || type === "heading") && exactKeys(node, ["type", "text"]) && stringValue(node["text"], 1e3)) {
        return { type, text: node["text"] };
      }
      if (type === "stack" || type === "row") {
        if (!exactKeys(node, ["type", "children"]) || !Array.isArray(node["children"]) || node["children"].length > 16)
          return null;
        const children = [];
        for (const entry of node["children"]) {
          const child = parse(entry, depth + 1);
          if (!child)
            return null;
          children.push(child);
        }
        return { type, children };
      }
      if (type === "button") {
        const id = node["id"];
        const disabled = node["disabled"];
        if (!exactKeys(node, ["type", "id", "label", "disabled"]) || typeof id !== "string" || !idPattern.test(id) || /\s/.test(id) || buttonIds.has(id) || !stringValue(node["label"], 128) || disabled !== void 0 && typeof disabled !== "boolean")
          return null;
        buttonIds.add(id);
        return { type, id, label: node["label"], ...disabled === void 0 ? {} : { disabled } };
      }
      if (type === "image" && exactKeys(node, ["type", "url", "alt"]) && typeof node["url"] === "string" && network.images.includes(node["url"]) && stringValue(node["alt"], 256)) {
        return { type, url: node["url"], alt: node["alt"] };
      }
      if (type === "media" && exactKeys(node, ["type", "url", "label"]) && typeof node["url"] === "string" && network.media.includes(node["url"]) && stringValue(node["label"], 128)) {
        return { type, url: node["url"], label: node["label"] };
      }
      return null;
    }
    return parse(value, 0);
  }

  // node_modules/@sharpichka/sdk/dist/activity-worker.js
  var ACTIVITY_WORKER_RUNTIME = Object.freeze({ kind: "hosted-worker-v1" });
  var buttonId = /^[a-zA-Z0-9_-]{1,64}$/;
  function isButtonId(value) {
    return typeof value === "string" && buttonId.test(value) && !/\s/.test(value);
  }
  function copyMessage(value) {
    try {
      return record(copyJson(value));
    } catch {
      return null;
    }
  }
  function parseActivityHostMessage(value) {
    const message = copyMessage(value);
    if (!message)
      return null;
    if (message["kind"] === "init" && exact(message, ["kind", "context"])) {
      const context = record(message["context"]);
      if (!context || !exact(context, ["activityId", "view"]) || !isSlug(context["activityId"]) || !isSlug(context["view"]))
        return null;
      return { kind: "init", context: Object.freeze({ activityId: context["activityId"], view: context["view"] }) };
    }
    if (message["kind"] === "event" && exact(message, ["kind", "id", "action"]) && message["action"] === "press" && isButtonId(message["id"])) {
      return { kind: "event", id: message["id"], action: "press" };
    }
    return null;
  }
  function isActivityNode(node) {
    if (node.type === "image" || node.type === "media")
      return false;
    return node.type === "stack" || node.type === "row" ? node.children.every(isActivityNode) : true;
  }
  function parseActivityWorkerMessage(value) {
    const message = copyMessage(value);
    if (!message || !exact(message, ["kind", "view"]) || message["kind"] !== "render")
      return null;
    const node = parseRuntimeView(message["view"], { images: [], media: [], http: [] });
    return node && isActivityNode(node) ? { kind: "render", view: node } : null;
  }
  var ActivityViewBuilder = class _ActivityViewBuilder {
    #layout;
    #children = [];
    constructor(layout = "stack") {
      if (layout !== "stack" && layout !== "row")
        throw new TypeError("invalid_activity_layout");
      this.#layout = layout;
    }
    addHeading(text) {
      return this.addNode({ type: "heading", text });
    }
    addText(text) {
      return this.addNode({ type: "text", text });
    }
    addButton(id, label, disabled = false) {
      return this.addNode({ type: "button", id, label, ...disabled ? { disabled } : {} });
    }
    addNode(node) {
      const message = parseActivityWorkerMessage({ kind: "render", view: node instanceof _ActivityViewBuilder ? node.build() : node });
      if (!message)
        throw new Error("invalid_activity_view");
      if (this.#children.length >= 16)
        throw new Error("activity_view_child_limit");
      this.#children.push(message.view);
      return this;
    }
    build() {
      const message = parseActivityWorkerMessage({ kind: "render", view: { type: this.#layout, children: this.#children } });
      if (!message)
        throw new Error("invalid_activity_view");
      return message.view;
    }
  };
  var ActivityWorkerApp = class {
    #port;
    #options;
    #context = null;
    #buttons = /* @__PURE__ */ new Set();
    #closed = false;
    #handling = false;
    constructor(port2, options) {
      if (port2.onmessage !== null)
        throw new Error("activity_transport_in_use");
      if (typeof options.onInit !== "function")
        throw new TypeError("activity_init_required");
      this.#port = port2;
      this.#options = { ...options };
      port2.onmessage = this.#receive;
      Object.freeze(this);
    }
    getContext() {
      return this.#closed ? null : this.#context;
    }
    render(view) {
      if (!this.#context || this.#closed)
        throw new Error("activity_not_initialized");
      const message = parseActivityWorkerMessage({ kind: "render", view: view instanceof ActivityViewBuilder ? view.build() : view });
      if (!message)
        throw new Error("invalid_activity_view");
      const buttons = /* @__PURE__ */ new Set();
      function visit(node) {
        if (node.type === "button" && !node.disabled)
          buttons.add(node.id);
        else if (node.type === "stack" || node.type === "row")
          node.children.forEach(visit);
      }
      visit(message.view);
      this.#port.postMessage(message);
      this.#buttons = buttons;
      return this;
    }
    close() {
      if (this.#closed)
        return;
      this.#closed = true;
      this.#context = null;
      this.#buttons.clear();
      if (this.#port.onmessage === this.#receive)
        this.#port.onmessage = null;
    }
    #fail(error) {
      this.close();
      this.#options.onError?.(error);
    }
    #invoke(callback) {
      this.#handling = true;
      try {
        void Promise.resolve(callback()).then(() => {
          this.#handling = false;
        }, () => this.#fail(new Error("activity_callback_failed")));
      } catch {
        this.#fail(new Error("activity_callback_failed"));
      }
    }
    #receive = (event) => {
      if (this.#closed)
        return;
      const message = parseActivityHostMessage(event.data);
      if (!message)
        return this.#fail(new Error("invalid_activity_host_message"));
      if (message.kind === "init") {
        if (this.#context)
          return this.#fail(new Error("duplicate_activity_init"));
        this.#context = message.context;
        this.#invoke(() => this.#options.onInit(message.context, this));
        return;
      }
      if (!this.#context)
        return this.#fail(new Error("activity_not_initialized"));
      if (!this.#handling && this.#buttons.has(message.id))
        this.#invoke(() => this.#options.onPress?.(message.id, this));
    };
  };
  var activityWorker = Object.freeze({
    runtime: ACTIVITY_WORKER_RUNTIME,
    view: (layout = "stack") => new ActivityViewBuilder(layout),
    createApp: (port2, options) => new ActivityWorkerApp(port2, options)
  });

  // node_modules/@sharpichka/sdk/dist/activities.js
  var ACTIVITY_MANIFEST_PATH = "sharpy.activity.json";
  function parseActivityManifest(input) {
    const value = record(input);
    if (!value || !exact(value, [
      "schemaVersion",
      "id",
      "name",
      "description",
      "sdkVersion",
      "entrypoint",
      "views",
      "requiresAccount",
      "availability"
    ], ["immersiveViews", "network"]) || value["schemaVersion"] !== 1 || value["sdkVersion"] !== SDK_VERSION || !isSlug(value["id"]) || typeof value["requiresAccount"] !== "boolean")
      return null;
    const name = localeText(value["name"], 100);
    const description = localeText(value["description"], 1e3);
    const path = value["entrypoint"];
    if (!name || !description || typeof path !== "string" || path.length > 240 || !/^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:js|mjs)$/.test(path) || /\s/.test(path) || path.split("/").length > 8)
      return null;
    function views(input2, min) {
      if (!Array.isArray(input2) || input2.length < min || input2.length > 32 || !Array.from(input2).every(isSlug) || new Set(input2).size !== input2.length)
        return null;
      return [...input2];
    }
    const allowedViews = views(value["views"], 1);
    const immersiveViews = value["immersiveViews"] === void 0 ? void 0 : views(value["immersiveViews"], 0);
    if (!allowedViews || !allowedViews.includes("overview") || immersiveViews === null || immersiveViews?.some((view) => !allowedViews.includes(view)))
      return null;
    const network = Object.hasOwn(value, "network") ? parseRuntimeNetwork(value["network"]) : void 0;
    if (network === null)
      return null;
    const raw = record(value["availability"]);
    let availability;
    if (raw?.["kind"] === "permanent" && exact(raw, ["kind"]))
      availability = { kind: "permanent" };
    else if (raw?.["kind"] === "seasonal" && exact(raw, ["kind", "startsAt", "endsAt"]) && utcTime(raw["startsAt"]) && utcTime(raw["endsAt"]) && Date.parse(raw["startsAt"]) < Date.parse(raw["endsAt"])) {
      availability = { kind: "seasonal", startsAt: raw["startsAt"], endsAt: raw["endsAt"] };
    } else
      return null;
    return {
      schemaVersion: 1,
      id: value["id"],
      name,
      description,
      sdkVersion: SDK_VERSION,
      entrypoint: path,
      views: allowedViews,
      ...immersiveViews ? { immersiveViews } : {},
      requiresAccount: value["requiresAccount"],
      availability,
      ...network ? { network } : {}
    };
  }
  function isActivityAvailable(manifest, account, now = Date.now()) {
    if (manifest.requiresAccount && !account)
      return false;
    const availability = manifest.availability;
    return availability.kind === "permanent" || Date.parse(availability.startsAt) <= now && now < Date.parse(availability.endsAt);
  }
  function copyNetwork(network) {
    return {
      images: [...network.images],
      media: [...network.media],
      http: network.http.map((item) => ({ url: item.url, methods: [...item.methods] }))
    };
  }
  var Activity = class {
    #manifest;
    constructor(input) {
      const manifest = parseActivityManifest(input);
      if (!manifest)
        throw new Error("invalid_activity_manifest");
      this.#manifest = manifest;
      Object.freeze(this);
    }
    getId() {
      return this.#manifest.id;
    }
    getName(locale = "en") {
      return this.#manifest.name[locale];
    }
    getDescription(locale = "en") {
      return this.#manifest.description[locale];
    }
    getEntrypoint() {
      return this.#manifest.entrypoint;
    }
    getViews() {
      return [...this.#manifest.views];
    }
    getImmersiveViews() {
      return [...this.#manifest.immersiveViews ?? []];
    }
    requiresAccount() {
      return this.#manifest.requiresAccount;
    }
    /** A defensive copy of the proposed allowlist; no network capability implied. */
    getNetwork() {
      const network = this.#manifest.network;
      return network ? copyNetwork(network) : { images: [], media: [], http: [] };
    }
    getAvailability() {
      return { ...this.#manifest.availability };
    }
    isAvailable(account, now = Date.now()) {
      return isActivityAvailable(this.#manifest, account, now);
    }
    /** Exact v1 wire schema. Return a fresh copy; no class instance crosses the network. */
    toJSON() {
      const value = this.#manifest;
      return {
        ...value,
        name: { ...value.name },
        description: { ...value.description },
        views: [...value.views],
        ...value.immersiveViews ? { immersiveViews: [...value.immersiveViews] } : {},
        availability: { ...value.availability },
        ...value.network ? { network: copyNetwork(value.network) } : {}
      };
    }
  };
  var ActivityBuilder = class {
    #manifest;
    constructor(id) {
      this.#manifest = {
        schemaVersion: 1,
        sdkVersion: SDK_VERSION,
        id,
        views: ["overview"],
        requiresAccount: true,
        availability: { kind: "permanent" }
      };
    }
    setName(name) {
      this.#manifest.name = { ...name };
      return this;
    }
    setDescription(description) {
      this.#manifest.description = { ...description };
      return this;
    }
    setEntrypoint(entrypoint) {
      this.#manifest.entrypoint = entrypoint;
      return this;
    }
    setViews(views) {
      this.#manifest.views = [...views];
      return this;
    }
    setImmersiveViews(views) {
      this.#manifest.immersiveViews = [...views];
      return this;
    }
    setNetwork(network) {
      const parsed = parseRuntimeNetwork(network);
      if (!parsed)
        throw new Error("invalid_activity_network");
      this.#manifest.network = parsed;
      return this;
    }
    clearNetwork() {
      delete this.#manifest.network;
      return this;
    }
    setRequiresAccount(required) {
      this.#manifest.requiresAccount = required;
      return this;
    }
    setPermanent() {
      this.#manifest.availability = { kind: "permanent" };
      return this;
    }
    setSeasonal(startsAt, endsAt) {
      this.#manifest.availability = { kind: "seasonal", startsAt, endsAt };
      return this;
    }
    build() {
      return new Activity(this.#manifest);
    }
  };
  var ActivitiesService = class {
    worker = activityWorker;
    isAvailable = isActivityAvailable;
    getManifestPath() {
      return ACTIVITY_MANIFEST_PATH;
    }
    openManifest(input) {
      return new Activity(input);
    }
    tryOpenManifest(input) {
      try {
        return this.openManifest(input);
      } catch {
        return null;
      }
    }
    newActivity(id) {
      return new ActivityBuilder(id);
    }
  };
  var sharpy = Object.freeze({ activities: Object.freeze(new ActivitiesService()) });

  // src/activity.ts
  var Counter = class {
    #value = 0;
    get value() {
      return this.#value;
    }
    increment() {
      this.#value = Math.min(1e3, this.#value + 1);
      return this.#value;
    }
    reset() {
      this.#value = 0;
    }
  };

  // worker/activity.ts
  var port = {
    postMessage: (message) => self.postMessage(message),
    onmessage: null
  };
  self.addEventListener("message", (event) => {
    if ("data" in event) port.onmessage?.({ data: event.data });
  });
  var worker = sharpy.activities.worker;
  var counter = new Counter();
  worker.createApp(port, {
    onInit(_, app) {
      app.render(worker.view().addHeading("Hello counter").addText(String(counter.value)).addNode(worker.view("row").addButton("increment", "+1").addButton("reset", "Reset")));
    },
    onPress(id, app) {
      if (id === "increment") counter.increment();
      else if (id === "reset") counter.reset();
      app.render(worker.view().addHeading("Hello counter").addText(String(counter.value)).addNode(worker.view("row").addButton("increment", "+1", counter.value >= 1e3).addButton("reset", "Reset")));
    }
  });
})();
