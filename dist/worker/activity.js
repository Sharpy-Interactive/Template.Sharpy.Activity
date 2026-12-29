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
  function isActivityScope(value) {
    return typeof value === "string" && ACTIVITY_SCOPES.some((scope) => scope === value);
  }
  function guestSafe(scope) {
    return scope === "activity:launch:guest" || scope === "achievements:definitions:read:activity";
  }
  function parseActivityScopes(input) {
    if (!Array.isArray(input) || input.length < 1 || input.length > ACTIVITY_SCOPES.length || !Array.from(input).every(isActivityScope) || new Set(input).size !== input.length)
      return null;
    const scopes = Array.from(input);
    if (!scopes.some((scope) => ACTIVITY_LAUNCH_SCOPES.some((launch) => launch === scope)) || !scopes.includes("activity:launch:account") && scopes.some((scope) => !guestSafe(scope)))
      return null;
    return Object.freeze(scopes);
  }
  function parseActivityScopeJustifications(input, scopes) {
    const required = SENSITIVE_ACTIVITY_SCOPES.filter((scope) => scopes.includes(scope));
    if (input === void 0)
      return required.length ? null : Object.freeze({});
    const value = record(input);
    if (!required.length || !value || Object.keys(value).length !== required.length || !required.every((scope) => Object.hasOwn(value, scope)))
      return null;
    const result = {};
    for (const scope of required) {
      const item = value[scope];
      if (typeof item !== "string" || item.length > 500 || !item || item !== item.trim() || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(item))
        return null;
      result[scope] = item.trim();
    }
    return Object.freeze(result);
  }
  function effectiveActivityScopes(input, mode) {
    const scopes = parseActivityScopes(input);
    if (!scopes || mode !== "guest" && mode !== "account" || !scopes.includes(mode === "guest" ? "activity:launch:guest" : "activity:launch:account"))
      return Object.freeze([]);
    return Object.freeze(scopes.filter((scope) => mode === "guest" ? guestSafe(scope) : scope !== "activity:launch:guest"));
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
    const target = item["target"];
    if (kind !== "counter" && kind !== "threshold" || typeof target !== "number" || !Number.isFinite(target) || target <= 0 || target > Number.MAX_SAFE_INTEGER || kind === "counter" && !Number.isSafeInteger(target))
      throw new RangeError("invalid_achievement_target");
    return Object.freeze({ kind, target });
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
    counter(target) {
      this.rule = progressDefinition({ kind: "counter", target });
      return this;
    }
    threshold(target) {
      this.rule = progressDefinition({ kind: "threshold", target });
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
  function createAchievementCatalog(definitions) {
    if (!Array.isArray(definitions) || definitions.length > 1e4)
      throw new RangeError("invalid_achievement_catalog");
    const entries = /* @__PURE__ */ new Map();
    for (const item of definitions) {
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
      const target = checkedSubject(subject), scope = progressScope(target, false);
      authorize(scope);
      return checkedScopedState(await (adapter.getState ? adapter.getState(checkedId(id), target) : missing(scope)));
    }
    async function setProgress(id, subject, value, operationId) {
      const target = checkedSubject(subject), scope = progressScope(target, true);
      authorize(scope);
      return checkedScopedState(await (adapter.setProgress ? adapter.setProgress(checkedId(id), target, checkedScopedProgress(value), checkedOperationId(operationId)) : missing(scope)));
    }
    async function increment(id, subject, amount, operationId) {
      const target = checkedSubject(subject), scope = progressScope(target, true);
      authorize(scope);
      return checkedScopedState(await (adapter.increment ? adapter.increment(checkedId(id), target, checkedScopedProgress(amount, true), checkedOperationId(operationId)) : missing(scope)));
    }
    async function changeAward(scope, method, id, subject, evidence, operationId) {
      const target = checkedSubject(subject);
      authorize(scope);
      if (target.kind === "authorized")
        authorize("achievements:progress:write:authorized");
      const action = adapter[method];
      if (!action)
        return missing(scope);
      const state = checkedScopedState(await action.call(adapter, checkedId(id), target, checkedEvidence(evidence), checkedOperationId(operationId)));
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
    localize: localizeAchievementText,
    scopes: ACHIEVEMENT_SCOPES,
    connectHost: connectScopedAchievementHost
  });
  var sharpy = Object.freeze({ achievements });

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
    addHeading(text2) {
      return this.addNode({ type: "heading", text: text2 });
    }
    addText(text2) {
      return this.addNode({ type: "text", text: text2 });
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
  var ACTIVITY_ACHIEVEMENT_LIMIT = 100;
  function parseActivityAchievements(input) {
    if (!Array.isArray(input) || input.length < 1 || input.length > ACTIVITY_ACHIEVEMENT_LIMIT)
      return null;
    const result = [];
    try {
      for (const raw of Array.from(input)) {
        const definition = defineActivityAchievement(raw);
        if (result.some((entry) => entry.id === definition.id))
          return null;
        result.push(definition);
      }
    } catch {
      return null;
    }
    return Object.freeze(result);
  }
  function parseMetadata(value) {
    if (value["sdkVersion"] !== SDK_VERSION || !isSlug(value["id"]))
      return null;
    const name = localeText(value["name"], 100);
    const description = localeText(value["description"], 1e3);
    const path = value["entrypoint"];
    if (!name || !description || typeof path !== "string" || path.length > 240 || !/^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:js|mjs)$/.test(path) || /\s/.test(path) || path.split("/").length > 8)
      return null;
    function views(input, min) {
      if (!Array.isArray(input) || input.length < min || input.length > 32 || !Array.from(input).every(isSlug) || new Set(input).size !== input.length)
        return null;
      return [...input];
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
      id: value["id"],
      name,
      description,
      sdkVersion: SDK_VERSION,
      entrypoint: path,
      views: allowedViews,
      ...immersiveViews ? { immersiveViews } : {},
      availability,
      ...network ? { network } : {}
    };
  }
  var metadataKeys = ["schemaVersion", "id", "name", "description", "sdkVersion", "entrypoint", "views", "availability"];
  var optionalMetadataKeys = ["immersiveViews", "network"];
  function parseActivityManifest(input) {
    const value = record(input);
    if (!value || value["schemaVersion"] !== 2 || !exact(value, [...metadataKeys, "scopes"], [...optionalMetadataKeys, "scopeJustifications", "achievements"]))
      return null;
    const metadata = parseMetadata(value);
    const scopes = parseActivityScopes(value["scopes"]);
    if (!metadata || !scopes || Object.hasOwn(value, "scopeJustifications") && value["scopeJustifications"] === void 0)
      return null;
    const justifications = parseActivityScopeJustifications(value["scopeJustifications"], scopes);
    if (!justifications)
      return null;
    const achievements2 = Object.hasOwn(value, "achievements") ? parseActivityAchievements(value["achievements"]) : void 0;
    if (achievements2 === null || achievements2 && !scopes.includes("achievements:definitions:create:activity"))
      return null;
    return {
      schemaVersion: 2,
      ...metadata,
      scopes,
      ...Object.hasOwn(value, "scopeJustifications") ? { scopeJustifications: justifications } : {},
      ...achievements2 ? { achievements: achievements2 } : {}
    };
  }
  function readReviewedLegacyManifest(input) {
    const value = record(input);
    if (!value || value["schemaVersion"] !== 1 || !exact(value, [...metadataKeys, "requiresAccount"], optionalMetadataKeys) || typeof value["requiresAccount"] !== "boolean")
      return null;
    const metadata = parseMetadata(value);
    return metadata ? { schemaVersion: 1, ...metadata, requiresAccount: value["requiresAccount"] } : null;
  }
  function isActivityAvailable(manifest, account, now = Date.now()) {
    if (!effectiveActivityScopes(manifest.scopes, account ? "account" : "guest").length)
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
    getScopes() {
      return [...this.#manifest.scopes];
    }
    getScopeJustifications() {
      return { ...this.#manifest.scopeJustifications };
    }
    /** These definitions are frozen and only proposal metadata until reviewed. */
    getAchievements() {
      return [...this.#manifest.achievements ?? []];
    }
    /** Declaration-derived upper bound only; reviewed grants are host policy. */
    getEffectiveScopes(mode) {
      return effectiveActivityScopes(this.#manifest.scopes, mode);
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
    /** Exact v2 wire schema. Return a fresh copy; no class instance crosses the network. */
    toJSON() {
      const value = this.#manifest;
      return {
        ...value,
        name: { ...value.name },
        description: { ...value.description },
        views: [...value.views],
        ...value.immersiveViews ? { immersiveViews: [...value.immersiveViews] } : {},
        scopes: [...value.scopes],
        ...value.scopeJustifications ? { scopeJustifications: { ...value.scopeJustifications } } : {},
        ...value.achievements ? { achievements: value.achievements.map((definition) => ({
          ...definition,
          title: typeof definition.title === "string" ? definition.title : { ...definition.title },
          description: typeof definition.description === "string" ? definition.description : { ...definition.description },
          progress: { ...definition.progress }
        })) } : {},
        availability: { ...value.availability },
        ...value.network ? { network: copyNetwork(value.network) } : {}
      };
    }
  };
  var ActivityBuilder = class {
    #manifest;
    constructor(id) {
      this.#manifest = {
        schemaVersion: 2,
        sdkVersion: SDK_VERSION,
        id,
        views: ["overview"],
        scopes: ["activity:launch:account"],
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
    setScopes(scopes) {
      const parsed = parseActivityScopes(scopes);
      if (!parsed)
        throw new Error("invalid_activity_scopes");
      this.#manifest.scopes = parsed;
      return this;
    }
    setScopeJustifications(justifications) {
      const value = record(justifications);
      if (!value)
        throw new Error("invalid_activity_scope_justifications");
      this.#manifest.scopeJustifications = { ...justifications };
      return this;
    }
    setAchievements(definitions) {
      const parsed = parseActivityAchievements(definitions);
      if (!parsed)
        throw new Error("invalid_activity_achievements");
      this.#manifest.achievements = parsed;
      return this;
    }
    clearAchievements() {
      delete this.#manifest.achievements;
      return this;
    }
    clearScopeJustifications() {
      delete this.#manifest.scopeJustifications;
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
    scopes = ACTIVITY_SCOPES;
    sensitiveScopes = SENSITIVE_ACTIVITY_SCOPES;
    getEffectiveScopes = effectiveActivityScopes;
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
    /** The trusted host must ensure this is an already-reviewed immutable v1 record. */
    readReviewedLegacyManifest = readReviewedLegacyManifest;
    newActivity(id) {
      return new ActivityBuilder(id);
    }
  };
  var sharpy2 = Object.freeze({ activities: Object.freeze(new ActivitiesService()) });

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
  var worker = sharpy2.activities.worker;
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
