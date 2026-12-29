"use strict";
(() => {
  // node_modules/@sharpichka/sdk/dist/core.js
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
    if (node.type === "media")
      return false;
    return node.type === "stack" || node.type === "row" ? node.children.every(isActivityNode) : true;
  }
  function parseActivityImagePolicy(value) {
    const policy = copyMessage(value);
    if (!policy || !exact(policy, ["images"]))
      return null;
    const network = parseRuntimeNetwork({ images: policy["images"], media: [], http: [] });
    if (!network)
      return null;
    if (network.images.some((url) => {
      const authority = url.slice(8).split(/[/?]/, 1)[0] ?? "";
      const host = new URL(url).hostname;
      return authority.includes(":") || authority.includes("%") || !host.includes(".") || /^[0-9.]+$/.test(host) || /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|home|lan|arpa|corp|intranet)$/.test(host) || host === "sharpichka.ru" || host.endsWith(".sharpichka.ru");
    }))
      return null;
    return Object.freeze({ images: Object.freeze([...network.images]) });
  }
  var denyImages = Object.freeze({ images: Object.freeze([]) });
  function imagePolicyOrThrow(input) {
    if (input === void 0)
      return denyImages;
    const policy = parseActivityImagePolicy(input);
    if (!policy)
      throw Error("invalid_activity_image_policy");
    return policy;
  }
  function parseActivityWorkerMessage(value, imagePolicy) {
    const policy = imagePolicy === void 0 ? denyImages : parseActivityImagePolicy(imagePolicy);
    if (!policy)
      return null;
    const message = copyMessage(value);
    if (!message || !exact(message, ["kind", "view"]) || message["kind"] !== "render")
      return null;
    const node = parseRuntimeView(message["view"], { images: [...policy.images], media: [], http: [] });
    return node && isActivityNode(node) ? { kind: "render", view: node } : null;
  }
  function activeButtons(node) {
    const buttons = /* @__PURE__ */ new Set();
    function visit(value) {
      if (value.type === "button" && !value.disabled)
        buttons.add(value.id);
      else if (value.type === "stack" || value.type === "row")
        value.children.forEach(visit);
    }
    visit(node);
    return buttons;
  }
  var ActivityWorkerViewSession = class {
    #context;
    #imagePolicy;
    #state = "waiting";
    #buttons = /* @__PURE__ */ new Set();
    constructor(context, imagePolicy) {
      const message = parseActivityHostMessage({ kind: "init", context });
      if (!message || message.kind !== "init")
        throw new Error("invalid_activity_context");
      this.#context = message.context;
      this.#imagePolicy = imagePolicyOrThrow(imagePolicy);
      Object.freeze(this);
    }
    /** Emit one immutable context, never a user ID, token or scope grant. */
    getInitMessage() {
      if (this.#state === "closed")
        throw new Error("activity_session_closed");
      if (this.#state === "started") {
        this.close();
        throw new Error("duplicate_activity_init");
      }
      this.#state = "started";
      return { kind: "init", context: this.#context };
    }
    /** A null return means no render may enter the host UI. Fail closed even
     * on well-formed messages sent before initialization. */
    receive(value) {
      if (this.#state !== "started") {
        this.close();
        return null;
      }
      const message = parseActivityWorkerMessage(value, this.#imagePolicy);
      if (!message) {
        this.close();
        return null;
      }
      this.#buttons = activeButtons(message.view);
      return message.view;
    }
    /** Only the most recently accepted render can authorize button routing.
     * A host must still validate its own authorization and rate limits. */
    press(id) {
      return this.#state === "started" && this.#buttons.has(id) ? { kind: "event", id, action: "press" } : null;
    }
    isClosed() {
      return this.#state === "closed";
    }
    close() {
      this.#state = "closed";
      this.#buttons.clear();
    }
  };
  var ActivityViewBuilder = class _ActivityViewBuilder {
    #layout;
    #children = [];
    #imagePolicy;
    constructor(layout = "stack", imagePolicy) {
      if (layout !== "stack" && layout !== "row")
        throw new TypeError("invalid_activity_layout");
      this.#layout = layout;
      this.#imagePolicy = imagePolicyOrThrow(imagePolicy);
    }
    addHeading(text2) {
      return this.addNode({ type: "heading", text: text2 });
    }
    addText(text2) {
      return this.addNode({ type: "text", text: text2 });
    }
    addButton(id, label, disabled = false) {
      return this.addNode({ type: "button", id, label, ...disabled ? { disabled } : {} });
    }
    addImage(url, alt) {
      return this.addNode({ type: "image", url, alt });
    }
    addNode(node) {
      const message = parseActivityWorkerMessage({ kind: "render", view: node instanceof _ActivityViewBuilder ? node.build() : node }, this.#imagePolicy);
      if (!message)
        throw new Error("invalid_activity_view");
      if (this.#children.length >= 16)
        throw new Error("activity_view_child_limit");
      this.#children.push(message.view);
      return this;
    }
    build() {
      const message = parseActivityWorkerMessage({ kind: "render", view: { type: this.#layout, children: this.#children } }, this.#imagePolicy);
      if (!message)
        throw new Error("invalid_activity_view");
      return message.view;
    }
  };
  var ActivityWorkerApp = class {
    #port;
    #options;
    #imagePolicy;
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
      this.#imagePolicy = imagePolicyOrThrow(options.imagePolicy);
      port2.onmessage = this.#receive;
      Object.freeze(this);
    }
    getContext() {
      return this.#closed ? null : this.#context;
    }
    render(view) {
      if (!this.#context || this.#closed)
        throw new Error("activity_not_initialized");
      const message = parseActivityWorkerMessage({ kind: "render", view: view instanceof ActivityViewBuilder ? view.build() : view }, this.#imagePolicy);
      if (!message)
        throw new Error("invalid_activity_view");
      const buttons = activeButtons(message.view);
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
    view: (layout = "stack", imagePolicy) => new ActivityViewBuilder(layout, imagePolicy),
    createApp: (port2, options) => new ActivityWorkerApp(port2, options),
    createViewSession: (context, imagePolicy) => new ActivityWorkerViewSession(context, imagePolicy)
  });
  var activity_worker_default = activityWorker;

  // sharpy.activity.json
  var sharpy_activity_default = {
    schemaVersion: 2,
    id: "hello-counter",
    name: {
      ru: "\u0421\u0447\u0451\u0442\u0447\u0438\u043A",
      en: "Hello counter",
      uk: "\u041B\u0456\u0447\u0438\u043B\u044C\u043D\u0438\u043A",
      be: "\u041B\u0456\u0447\u044B\u043B\u044C\u043D\u0456\u043A"
    },
    description: {
      ru: "\u041F\u0440\u043E\u0441\u0442\u0430\u044F \u0434\u0435\u043C\u043E\u043D\u0441\u0442\u0440\u0430\u0446\u0438\u043E\u043D\u043D\u0430\u044F \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u0441 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u043C \u0441\u0447\u0451\u0442\u0447\u0438\u043A\u043E\u043C.",
      en: "A simple example activity with a local counter.",
      uk: "\u041F\u0440\u043E\u0441\u0442\u0430 \u0434\u0435\u043C\u043E\u043D\u0441\u0442\u0440\u0430\u0446\u0456\u0439\u043D\u0430 \u0430\u043A\u0442\u0438\u0432\u043D\u0456\u0441\u0442\u044C \u0456\u0437 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u0438\u043C \u043B\u0456\u0447\u0438\u043B\u044C\u043D\u0438\u043A\u043E\u043C.",
      be: "\u041F\u0440\u043E\u0441\u0442\u0430\u044F \u0434\u044D\u043C\u0430\u043D\u0441\u0442\u0440\u0430\u0446\u044B\u0439\u043D\u0430\u044F \u0430\u043A\u0442\u044B\u045E\u043D\u0430\u0441\u0446\u044C \u0437 \u043B\u0430\u043A\u0430\u043B\u044C\u043D\u044B\u043C \u043B\u0456\u0447\u044B\u043B\u044C\u043D\u0456\u043A\u0430\u043C."
    },
    sdkVersion: "1",
    entrypoint: "dist/worker/activity.js",
    views: [
      "overview",
      "counter"
    ],
    immersiveViews: [
      "counter"
    ],
    availability: {
      kind: "permanent"
    },
    scopes: [
      "activity:launch:guest",
      "activity:launch:account"
    ]
  };

  // node_modules/@sharpichka/sdk/dist/activity-scopes.js
  var ACTIVITY_LAUNCH_SCOPES = Object.freeze(["activity:launch:guest", "activity:launch:account"]);
  var ACHIEVEMENT_SCOPES = Object.freeze([
    "achievements:definitions:read:activity",
    "achievements:definitions:create:activity",
    "achievements:progress:read:self",
    "achievements:progress:write:self",
    "achievements:progress:read:authorized",
    "achievements:progress:write:authorized",
    "achievements:unlock",
    "achievements:grant",
    "achievements:revoke"
  ]);
  var ACTIVITY_SCOPES = Object.freeze([...ACTIVITY_LAUNCH_SCOPES, ...ACHIEVEMENT_SCOPES]);
  var SENSITIVE_ACTIVITY_SCOPES = Object.freeze([
    "achievements:definitions:create:activity",
    "achievements:progress:write:self",
    "achievements:progress:read:authorized",
    "achievements:progress:write:authorized",
    "achievements:unlock",
    "achievements:grant",
    "achievements:revoke"
  ]);
  function isAchievementScope(value) {
    return typeof value === "string" && ACHIEVEMENT_SCOPES.some((scope) => scope === value);
  }

  // node_modules/@sharpichka/sdk/dist/achievements.js
  function isActivityAchievementIcon(input) {
    return typeof input === "string" && input.length <= 240 && input.split("/").length <= 8 && /^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:png|jpe?g|webp)$/i.test(input) && !/\s/.test(input);
  }
  var AchievementCapabilityError = class extends Error {
    capability;
    constructor(capability) {
      super("achievement_capability_unavailable");
      this.capability = capability;
      this.name = "AchievementCapabilityError";
    }
  };
  function text(value, maximum) {
    const valid = (item) => boundedText(item, maximum, 1) && item.trim().length > 0 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(item);
    if (valid(value))
      return value.trim();
    const localized = record(value);
    if (!localized || !exact(localized, ["en"], LOCALES.filter((locale) => locale !== "en")) || !Object.values(localized).every(valid))
      throw new TypeError("invalid_achievement_text");
    const result = { en: localized["en"].trim() };
    for (const locale of LOCALES) {
      if (locale !== "en" && valid(localized[locale]))
        result[locale] = localized[locale].trim();
    }
    return Object.freeze(result);
  }
  function localizeAchievementText(value, locale) {
    return typeof value === "string" ? value : value[locale] ?? value.en;
  }
  function progressDefinition(value) {
    const item = record(value);
    if (!item || !exact(item, ["kind", "target"]))
      throw new TypeError("invalid_achievement_progress");
    const kind = item["kind"];
    const target2 = item["target"];
    if (kind !== "counter" && kind !== "threshold" || typeof target2 !== "number" || !Number.isFinite(target2) || target2 <= 0 || target2 > Number.MAX_SAFE_INTEGER || kind === "counter" && !Number.isSafeInteger(target2))
      throw new RangeError("invalid_achievement_target");
    return Object.freeze({ kind, target: target2 });
  }
  function defineAchievement(definition) {
    const item = record(definition);
    if (!item || !exact(item, ["id", "title", "description", "progress"], ["icon", "hidden"]) || !isSlug(item["id"]) || Object.hasOwn(item, "icon") && !isSlug(item["icon"]) && !isActivityAchievementIcon(item["icon"]) || Object.hasOwn(item, "hidden") && typeof item["hidden"] !== "boolean")
      throw new TypeError("invalid_achievement_definition");
    return Object.freeze({
      id: definition.id,
      title: text(item["title"], 120),
      description: text(item["description"], 1e3),
      progress: progressDefinition(item["progress"]),
      ...definition.icon !== void 0 ? { icon: definition.icon } : {},
      ...definition.hidden !== void 0 ? { hidden: definition.hidden } : {}
    });
  }
  function defineActivityAchievement(definition) {
    const validated = defineAchievement(definition);
    const canonicalText = (value) => typeof value === "string" ? value === value.trim() : Object.values(value).every((item) => item === item.trim());
    if (!canonicalText(definition.title) || !canonicalText(definition.description))
      throw new TypeError("invalid_achievement_text");
    if (validated.icon !== void 0 && !isActivityAchievementIcon(validated.icon))
      throw new TypeError("invalid_activity_achievement_icon");
    return validated;
  }
  var AchievementBuilder = class {
    id;
    name;
    details;
    rule;
    asset;
    concealed;
    constructor(id) {
      this.id = id;
      if (!isSlug(id))
        throw new TypeError("invalid_achievement_id");
    }
    title(value) {
      this.name = text(value, 120);
      return this;
    }
    description(value) {
      this.details = text(value, 1e3);
      return this;
    }
    counter(target2) {
      this.rule = progressDefinition({ kind: "counter", target: target2 });
      return this;
    }
    threshold(target2) {
      this.rule = progressDefinition({ kind: "threshold", target: target2 });
      return this;
    }
    icon(value) {
      if (!isSlug(value) && !isActivityAchievementIcon(value))
        throw new TypeError("invalid_achievement_icon");
      this.asset = value;
      return this;
    }
    hidden(value = true) {
      this.concealed = value;
      return this;
    }
    build() {
      if (this.name === void 0 || this.details === void 0 || this.rule === void 0)
        throw new TypeError("incomplete_achievement_definition");
      return defineAchievement({
        id: this.id,
        title: this.name,
        description: this.details,
        progress: this.rule,
        ...this.asset === void 0 ? {} : { icon: this.asset },
        ...this.concealed === void 0 ? {} : { hidden: this.concealed }
      });
    }
  };
  function checkedProgress(value, rule) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > rule.target || rule.kind === "counter" && !Number.isSafeInteger(value))
      throw new RangeError("invalid_achievement_progress");
    return value;
  }
  function checkedState(value, rule) {
    const data = record(value);
    if (!data || !exact(data, ["progress", "unlocked", "unlockedAt"]) || typeof data["unlocked"] !== "boolean" || (data["unlocked"] ? !utcTime(data["unlockedAt"]) : data["unlockedAt"] !== null))
      throw new TypeError("invalid_achievement_state");
    return Object.freeze({
      progress: checkedProgress(data["progress"], rule),
      unlocked: data["unlocked"],
      unlockedAt: data["unlockedAt"]
    });
  }
  function checkedOperationId(value) {
    if (typeof value !== "string" || value.length < 1 || value.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(value))
      throw new TypeError("invalid_achievement_operation_id");
    return value;
  }
  function createAchievementCatalog(definitions2) {
    if (!Array.isArray(definitions2) || definitions2.length > 1e4)
      throw new RangeError("invalid_achievement_catalog");
    const entries = /* @__PURE__ */ new Map();
    for (const item of definitions2) {
      const definition = defineAchievement(item);
      if (entries.has(definition.id))
        throw new TypeError("duplicate_achievement_id");
      entries.set(definition.id, definition);
    }
    const list = Object.freeze([...entries.values()]);
    function getDefinition(id) {
      const definition = entries.get(id);
      if (!definition)
        throw new RangeError("unknown_achievement_id");
      return definition;
    }
    function read(adapter) {
      if (typeof adapter?.getState !== "function")
        throw new TypeError("achievement_read_adapter_required");
      async function getAchievement(id) {
        const definition = getDefinition(id);
        const state = checkedState(await adapter.getState(id), definition.progress);
        return Object.freeze({ definition, state });
      }
      return Object.freeze({
        getAchievement,
        async getProgress(id) {
          return (await getAchievement(id)).state.progress;
        },
        async isUnlocked(id) {
          return (await getAchievement(id)).state.unlocked;
        }
      });
    }
    return Object.freeze({ getDefinition, list: () => list, read });
  }
  var ACTIVITY_ACHIEVEMENT_LIMIT = 100;
  function createRuleCatalog(metadata, rules) {
    if (!Array.isArray(metadata) || metadata.length < 1 || metadata.length > ACTIVITY_ACHIEVEMENT_LIMIT) {
      throw new RangeError("invalid_activity_achievement_catalog");
    }
    const entries = /* @__PURE__ */ new Map();
    const ruleMap = record(rules);
    if (!ruleMap)
      throw new TypeError("invalid_achievement_rules");
    const definitions2 = Object.freeze(Array.from(metadata).map((item) => defineActivityAchievement(item)));
    const ids = definitions2.map((definition) => definition.id);
    if (new Set(ids).size !== ids.length)
      throw new TypeError("duplicate_achievement_id");
    if (!exact(ruleMap, ids) || !Object.values(ruleMap).every((value) => typeof value === "function")) {
      throw new TypeError("invalid_achievement_rules");
    }
    for (const definition of definitions2) {
      entries.set(definition.id, Object.freeze({ definition, calculate: rules[definition.id] }));
    }
    function evaluateOne(id, evidence) {
      const entry = entries.get(id);
      if (!entry)
        throw new RangeError("unknown_achievement_id");
      const calculate = entry.calculate;
      const proposed = calculate(evidence);
      const explicit = typeof proposed === "object" && proposed !== null ? record(proposed) : null;
      if (typeof proposed === "object" && (!explicit || !exact(explicit, ["progress", "unlocked"]) || typeof explicit["unlocked"] !== "boolean")) {
        throw new TypeError("invalid_achievement_condition_result");
      }
      const progress = checkedProgress(explicit ? explicit["progress"] : proposed === true ? entry.definition.progress.target : proposed === false ? 0 : proposed, entry.definition.progress);
      const completed = progress === entry.definition.progress.target;
      return Object.freeze({ id, progress, completed, unlocked: explicit ? explicit["unlocked"] : completed });
    }
    return Object.freeze({
      listDefinitions: () => definitions2,
      evaluateOne,
      evaluate: (evidence) => Object.freeze(definitions2.map(({ id }) => evaluateOne(id, evidence)))
    });
  }
  function checkedId(value) {
    if (!isSlug(value))
      throw new TypeError("invalid_achievement_id");
    return value;
  }
  function checkedRevision(value) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
      throw new RangeError("invalid_achievement_revision");
    return value;
  }
  function checkedReference(value) {
    if (typeof value !== "string" || value.length < 1 || value.length > 512 || !/^[a-zA-Z0-9._:-]+$/.test(value)) {
      throw new TypeError("invalid_achievement_reference");
    }
    return value;
  }
  function checkedSubject(value) {
    const subject = record(value);
    if (subject?.["kind"] === "self" && exact(subject, ["kind"]))
      return Object.freeze({ kind: "self" });
    if (subject?.["kind"] === "authorized" && exact(subject, ["kind", "reference"])) {
      return Object.freeze({ kind: "authorized", reference: checkedReference(subject["reference"]) });
    }
    throw new TypeError("invalid_achievement_subject");
  }
  function checkedEvidence(value) {
    const evidence = record(value);
    if (!evidence || !exact(evidence, ["receipt"]))
      throw new TypeError("invalid_achievement_evidence");
    return Object.freeze({ receipt: checkedReference(evidence["receipt"]) });
  }
  function checkedScopedDefinition(value, id) {
    const item = record(value);
    if (!item || !exact(item, ["definition", "revision"])) {
      throw new TypeError("invalid_achievement_definition_state");
    }
    const definition = defineActivityAchievement(item["definition"]);
    if (id !== void 0 && definition.id !== id)
      throw new TypeError("invalid_achievement_definition_id");
    return Object.freeze({ definition, revision: checkedRevision(item["revision"]) });
  }
  function checkedScopedProgress(value, increment = false) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER || increment && value <= 0)
      throw new RangeError("invalid_achievement_progress");
    return value;
  }
  function checkedScopedState(value) {
    const item = record(value);
    if (!item || !exact(item, ["progress", "unlocked", "unlockedAt"]) || typeof item["unlocked"] !== "boolean" || (item["unlocked"] ? !utcTime(item["unlockedAt"]) : item["unlockedAt"] !== null))
      throw new TypeError("invalid_achievement_state");
    return Object.freeze({ progress: checkedScopedProgress(item["progress"]), unlocked: item["unlocked"], unlockedAt: item["unlockedAt"] });
  }
  function connectScopedAchievementHost(adapter) {
    if (typeof adapter?.effectiveScopes !== "function")
      throw new TypeError("achievement_scoped_adapter_required");
    function authorize(scope) {
      const scopes = adapter.effectiveScopes();
      if (!Array.isArray(scopes) || !Array.from(scopes).every(isAchievementScope) || new Set(scopes).size !== scopes.length || !scopes.includes(scope))
        throw new AchievementCapabilityError(scope);
    }
    function missing(scope) {
      throw new AchievementCapabilityError(scope);
    }
    function progressScope(subject, write) {
      return write ? subject.kind === "self" ? "achievements:progress:write:self" : "achievements:progress:write:authorized" : subject.kind === "self" ? "achievements:progress:read:self" : "achievements:progress:read:authorized";
    }
    async function getDefinition(id) {
      const scope = "achievements:definitions:read:activity";
      authorize(scope);
      const checked = checkedId(id);
      return checkedScopedDefinition(await (adapter.getDefinition ? adapter.getDefinition(checked) : missing(scope)), checked);
    }
    async function listDefinitions(limit = 50, cursor = null) {
      const scope = "achievements:definitions:read:activity";
      authorize(scope);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
        throw new RangeError("invalid_achievement_limit");
      const page = record(await (adapter.listDefinitions ? adapter.listDefinitions(limit, cursor === null ? null : checkedReference(cursor)) : missing(scope)));
      if (!page || !exact(page, ["items", "nextCursor"]) || !Array.isArray(page["items"]) || page["items"].length > limit) {
        throw new TypeError("invalid_achievement_page");
      }
      const items = Array.from(page["items"]).map((item) => checkedScopedDefinition(item));
      if (new Set(items.map((item) => item.definition.id)).size !== items.length)
        throw new TypeError("duplicate_achievement_id");
      return Object.freeze({ items: Object.freeze(items), nextCursor: page["nextCursor"] === null ? null : checkedReference(page["nextCursor"]) });
    }
    async function createDefinition(definition, operationId) {
      const scope = "achievements:definitions:create:activity";
      authorize(scope);
      const checked = defineActivityAchievement(definition);
      return checkedScopedDefinition(await (adapter.createDefinition ? adapter.createDefinition(checked, checkedOperationId(operationId)) : missing(scope)), checked.id);
    }
    async function getState(id, subject = { kind: "self" }) {
      const target2 = checkedSubject(subject), scope = progressScope(target2, false);
      authorize(scope);
      return checkedScopedState(await (adapter.getState ? adapter.getState(checkedId(id), target2) : missing(scope)));
    }
    async function setProgress(id, subject, value, operationId) {
      const target2 = checkedSubject(subject), scope = progressScope(target2, true);
      authorize(scope);
      return checkedScopedState(await (adapter.setProgress ? adapter.setProgress(checkedId(id), target2, checkedScopedProgress(value), checkedOperationId(operationId)) : missing(scope)));
    }
    async function increment(id, subject, amount, operationId) {
      const target2 = checkedSubject(subject), scope = progressScope(target2, true);
      authorize(scope);
      return checkedScopedState(await (adapter.increment ? adapter.increment(checkedId(id), target2, checkedScopedProgress(amount, true), checkedOperationId(operationId)) : missing(scope)));
    }
    async function changeAward(scope, method, id, subject, evidence, operationId) {
      const target2 = checkedSubject(subject);
      authorize(scope);
      if (target2.kind === "authorized")
        authorize("achievements:progress:write:authorized");
      const action = adapter[method];
      if (!action)
        return missing(scope);
      const state = checkedScopedState(await action.call(adapter, checkedId(id), target2, checkedEvidence(evidence), checkedOperationId(operationId)));
      if (state.unlocked !== (method !== "revoke"))
        throw new TypeError("invalid_achievement_award_result");
      return state;
    }
    return Object.freeze({
      getDefinition,
      listDefinitions,
      createDefinition,
      getState,
      setProgress,
      increment,
      unlock: (id, subject, evidence, operationId) => changeAward("achievements:unlock", "unlock", id, subject, evidence, operationId),
      grant: (id, subject, evidence, operationId) => changeAward("achievements:grant", "grant", id, subject, evidence, operationId),
      revoke: (id, subject, evidence, operationId) => changeAward("achievements:revoke", "revoke", id, subject, evidence, operationId)
    });
  }
  var achievements = Object.freeze({
    define: defineAchievement,
    newAchievement: (id) => new AchievementBuilder(id),
    catalog: createAchievementCatalog,
    createRuleCatalog,
    localize: localizeAchievementText,
    scopes: ACHIEVEMENT_SCOPES,
    connectHost: connectScopedAchievementHost
  });
  var achievements_default = achievements;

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

  // src/local-achievements.json
  var local_achievements_default = [
    {
      id: "three-presses",
      progress: {
        kind: "counter",
        target: 3
      },
      title: {
        ru: "\u0422\u0440\u0438 \u043D\u0430\u0436\u0430\u0442\u0438\u044F",
        en: "Three presses",
        uk: "\u0422\u0440\u0438 \u043D\u0430\u0442\u0438\u0441\u043A\u0430\u043D\u043D\u044F",
        be: "\u0422\u0440\u044B \u043D\u0430\u0446\u0456\u0441\u043A\u0430\u043D\u043D\u0456"
      },
      description: {
        ru: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u0439 \u0441\u0447\u0451\u0442\u0447\u0438\u043A \u0442\u0440\u0438 \u0440\u0430\u0437\u0430.",
        en: "Press the local counter three times.",
        uk: "\u041D\u0430\u0442\u0438\u0441\u043D\u0456\u0442\u044C \u043D\u0430 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u0438\u0439 \u043B\u0456\u0447\u0438\u043B\u044C\u043D\u0438\u043A \u0442\u0440\u0438\u0447\u0456.",
        be: "\u041D\u0430\u0446\u0456\u0441\u043D\u0456\u0446\u0435 \u043D\u0430 \u043B\u0430\u043A\u0430\u043B\u044C\u043D\u044B \u043B\u0456\u0447\u044B\u043B\u044C\u043D\u0456\u043A \u0442\u0440\u044B \u0440\u0430\u0437\u044B."
      }
    }
  ];

  // src/local-achievements.ts
  var definitions = local_achievements_default.map((definition) => {
    if (definition.id !== "three-presses" || definition.progress.kind !== "counter") {
      throw new TypeError("invalid_local_achievement_definition");
    }
    return {
      id: definition.id,
      title: definition.title,
      description: definition.description,
      progress: { kind: definition.progress.kind, target: definition.progress.target }
    };
  });
  var goal = definitions[0];
  if (!goal) throw new Error("local_achievement_missing");
  var target = goal.progress.target;
  var catalog = achievements_default.createRuleCatalog(definitions, {
    "three-presses": (evidence) => Math.min(target, evidence.presses)
  });
  function localCounterProgress(presses) {
    return catalog.evaluateOne("three-presses", { presses });
  }
  var localCounterTarget = target;
  var localCounterTitle = achievements_default.localize(goal.title, "en");

  // worker/activity.ts
  var port = {
    postMessage: (message) => self.postMessage(message),
    onmessage: null
  };
  self.addEventListener("message", (event) => {
    if ("data" in event) port.onmessage?.({ data: event.data });
  });
  var worker = activity_worker_default;
  var counter = new Counter();
  function render(app) {
    const localGoal = localCounterProgress(counter.value);
    app.render(worker.view().addHeading(sharpy_activity_default.name.en).addText(String(counter.value)).addNode(worker.view("row").addButton("increment", "+1", counter.value >= 1e3).addButton("reset", "Reset")).addText("Local demo only \xB7 " + localCounterTitle + ": " + localGoal.progress + "/" + localCounterTarget + (localGoal.completed ? " (goal reached)" : "")));
  }
  worker.createApp(port, {
    onInit(_, app) {
      render(app);
    },
    onPress(id, app) {
      if (id === "increment") counter.increment();
      else if (id === "reset") counter.reset();
      render(app);
    }
  });
})();
