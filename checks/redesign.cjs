"use strict";

// Logic and storage checks with a minimal DOM substitute; not a browser/layout test.
// Run: node checks/redesign.cjs. No dependencies or access to browser user data.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const source = fs.readFileSync(path.join(root, "script.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

class Element {
  constructor(tag = "div", attrs = {}) {
    this.tagName = tag;
    this.attrs = { ...attrs };
    this.children = [];
    this.dataset = {};
    this.events = {};
    this.animations = [];
    this.value = attrs.value || "";
    this.defaultValue = this.value;
    this.checked = false;
    this.hidden = "hidden" in attrs;
    this.open = "open" in attrs;
    this.className = attrs.class || "";
    this.style = { setProperty(key, value) { this[key] = value; } };
    for (const [key, value] of Object.entries(attrs)) if (key.startsWith("data-")) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    this.classList = {
      add: name => { if (!this.className.split(" ").includes(name)) this.className += " " + name; },
      toggle: (name, enabled) => { this.className = this.className.split(" ").filter(x => x !== name).concat(enabled ? [name] : []).join(" "); },
      contains: name => this.className.split(" ").includes(name)
    };
  }
  setAttribute(key, value) { this.attrs[key] = String(value); if (key === "class") this.className = value; }
  getAttribute(key) { return this.attrs[key] ?? null; }
  removeAttribute(key) { delete this.attrs[key]; }
  append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  add(node) { this.append(node); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return (this.text || "") + this.children.map(c => c.textContent).join(""); }
  addEventListener(name, callback) { (this.events[name] ||= []).push(callback); }
  emit(name, details = {}) { return Promise.all((this.events[name] || []).map(callback => callback({ preventDefault() {}, ...details }))); }
  focus() {}
  animate(frames, options) { const run = { frames, options, cancel() { run.cancelled = true; run.oncancel?.(); } }; this.animations.push(run); return run; }
  click() { return this.emit("click"); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  showModal() { this.open = true; }
  close() { this.open = false; this.emit("close"); }
  reset() { for (const node of this.querySelectorAll("input, select, textarea")) { node.value = node.defaultValue; node.checked = false; } }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const descendants = [];
    const walk = node => { for (const child of node.children) { descendants.push(child); walk(child); } };
    walk(this);
    const simple = (node, token) => {
      if (token.startsWith("#")) return node.attrs.id === token.slice(1);
      if (token.startsWith(".")) return node.className.split(" ").includes(token.slice(1));
      if (token.startsWith("[")) {
        const match = token.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        const value = match[1].startsWith("data-") ? node.dataset[match[1].slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] : node.getAttribute(match[1]);
        return match[2] === undefined ? value !== undefined && value !== null : value === match[2];
      }
      const attr = token.indexOf("[");
      if (attr > 0) return node.tagName === token.slice(0, attr) && simple(node, token.slice(attr));
      return node.tagName === token;
    };
    return descendants.filter(node => selector.split(",").some(part => {
      const tokens = part.trim().split(/\s+/);
      if (!simple(node, tokens.pop())) return false;
      let ancestor = node.parent;
      while (tokens.length) {
        const token = tokens.pop();
        while (ancestor && !simple(ancestor, token)) ancestor = ancestor.parent;
        if (!ancestor) return false;
        ancestor = ancestor.parent;
      }
      return true;
    }));
  }
}

function makeDOM() {
  const document = new Element("document");
  const stack = [document];
  const voids = new Set(["input", "meta", "link", "br", "hr", "img"]);
  const ids = new Map();
  for (const match of html.matchAll(/<\/?([a-z][\w-]*)\b([^>]*)>/gi)) {
    const [full, tag, body] = match;
    if (full.startsWith("</")) {
      assert.equal(stack.at(-1).tagName, tag, "Unbalanced HTML: " + tag);
      stack.pop();
      continue;
    }
    const attrs = {};
    for (const attr of body.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[attr[1]] = attr[2] ?? "";
    const node = new Element(tag, attrs);
    stack.at(-1).append(node);
    if (attrs.id) { assert(!ids.has(attrs.id), "Duplicate id " + attrs.id); ids.set(attrs.id, node); }
    if (!voids.has(tag) && !full.endsWith("/>")) stack.push(node);
  }
  assert.equal(stack.length, 1);
  document.getElementById = id => ids.get(id) || null;
  document.documentElement = document.querySelector("html");
  document.body = document.querySelector("body");
  document.createElement = tag => new Element(tag);
  document.createElementNS = (_, tag) => new Element(tag);
  for (const select of document.querySelectorAll("select")) select.value = select.defaultValue = select.children[0]?.value || "";
  return document;
}

const storageKey = "my-day.entries.v1";
const appearanceKey = "my-day.appearance.v2";
function boot(saved, extra, failure = {}) {
  const document = makeDOM();
  const storage = failure.sharedStorage || new Map();
  for (const [key,value] of Object.entries(failure.seedStorage || {})) storage.set(key,value);
  if (saved !== undefined) storage.set(storageKey, typeof saved === "string" ? saved : JSON.stringify(saved));
  if (extra !== undefined) storage.set(appearanceKey, typeof extra === "string" ? extra : JSON.stringify(extra));
  const localStorage = {
    getItem(key) { if (failure.read === key) throw Error("denied"); return storage.get(key) ?? null; },
    setItem(key, value) { if (failure.write === key) throw Error("quota"); storage.set(key, value); },
    removeItem(key) { if (failure.remove === key) throw Error("denied"); storage.delete(key); }
  };
  class DeviceDate extends Date {
    constructor(...args) { super(...(args.length ? args : [failure.now ?? Date.now()])); }
    static now() { return failure.now ?? Date.now(); }
  }
  const media = new Element("media");
  media.matches = Boolean(failure.dark);
  const motion = new Element("motion");
  motion.matches = Boolean(failure.reducedMotion);
  const window = new Element("window");
  window.matchMedia = query => query.includes("reduced-motion") ? motion : media;
  const location = { hash: "", reload() { location.reloaded = true; } };
  const canvasChecks = { drawCalls: [] };
  const create = document.createElement;
  document.createElement = tag => {
    const node = create(tag);
    if (tag === "canvas") {
      node.getContext = () => failure.noCanvas ? null : { fillRect() {}, drawImage(...args) { canvasChecks.drawCalls.push(args); } };
      node.toDataURL = (format, quality) => {
        assert.equal(format, "image/jpeg"); assert.equal(quality, .85);
        canvasChecks.width = node.width; canvasChecks.height = node.height;
        return failure.largePhoto ? "data:image/jpeg;base64," + "A".repeat(210 * 1024) : "data:image/jpeg;base64,YWJj";
      };
    }
    return node;
  };
  class FileReader {
    readAsDataURL() { this.result = "data:image/png;base64,YWJj"; if (failure.readerError) this.onerror(); else this.onload(); }
  }
  class Image {
    constructor() { this.naturalWidth = 800; this.naturalHeight = 600; }
    set src(value) { if (failure.imageError) this.onerror(); else this.onload(); }
  }
  const downloads = {};
  const context = vm.createContext({ document, localStorage, FileReader, Image, Blob, URL: { createObjectURL(blob) { downloads.blob = blob; return "blob:test"; }, revokeObjectURL() {} }, Date: DeviceDate, console, location, window, setTimeout() {}, clearTimeout() {}, setInterval() {}, Option: function(text, value) { return new Element("option", { value }); } });
  vm.runInContext(fs.readFileSync(path.join(root,"backup.js"),"utf8"),context);
  const instrumented = source.replace(/\}\)\(\);\s*$/, 'globalThis.api = { localDate, shiftDate, weekStart, progressFor, scheduledEntries, renderToday, renderDashboard, changeDayEntry, saveAppearance, withToday, validState, selectWeek, ensureDay, validPhoto, photoFileError, normalizePhoto, categoryStyle, validAppearance, prepareBackup, stageImport, moodDates, graphValue, get state() { return state; }, get appearance() { return appearance; } };})();');
  vm.runInContext(instrumented, context);
  return { api: context.api, document, storage, localStorage, failure, media, motion, window, location, downloads, canvasChecks, $: id => document.getElementById(id) };
}

const empty = boot();
const today = empty.api.localDate();
const yesterday = empty.api.shiftDate(today, -1);
const habits = Array.from({ length: 5 }, (_, i) => ({ id: "h" + i, type: "habit", name: "Привычка " + i, description: "Описание <>&", category: i < 2 ? "Здоровье" : "Обучение", frequency: "daily", days: [], date: "" }));
const oldDay = { entries: habits, completed: habits.map(e => e.id), priorities: [], notes: "Прошлые заметки\n<>&" };
const week = empty.api.weekStart(today);
const saved = { categories: [], entries: habits, days: { [yesterday]: oldDay, [today]: { entries: habits, completed: [], priorities: [], notes: "Сегодня" } }, reflections: { [week]: { win: "Победа", worked: "Получилось", improve: "Дальше" } } };
const app = boot(saved);
app.api.changeDayEntry("h0", "completed");
app.api.changeDayEntry("h1", "completed");
assert.equal(app.$("ring-percent").textContent, "40%");
assert.equal(app.$("plant-caption").textContent, "Привычки: 2 из 5 · 40%");
assert.equal(app.$("metric-done").textContent, "2");
assert.equal(app.$("metric-waiting").textContent, "3");
app.api.changeDayEntry("h1", "completed");
assert.equal(app.$("ring-percent").textContent, "20%");
const reload = boot(app.storage.get(storageKey), app.storage.get(appearanceKey));
assert.equal(reload.$("ring-percent").textContent, "20%");
assert.deepEqual(JSON.parse(app.storage.get(storageKey)).days[yesterday], oldDay);
assert.deepEqual(JSON.parse(app.storage.get(storageKey)).reflections, saved.reflections);
assert.equal(reload.$("day-notes").value, "Сегодня");

// Search filters visible rows, never the calculation denominator.
reload.$("search").value = " ПРИВЫЧКА 0 ";
reload.$("search").emit("input");
assert.equal(reload.$("today-list").children.length, 1);
assert.equal(reload.$("ring-percent").textContent, "20%");

// Starting is distinct from completion and survives a reload.
const start = app.$("today-list").querySelectorAll('[data-day-action="started"]')[0];
start.emit("click");
assert.equal(app.$("metric-started").textContent, "1");
assert.equal(app.$("ring-percent").textContent, "20%");
app.api.changeDayEntry(start.dataset.entryId, "completed");
assert.equal(app.$("metric-started").textContent, "0");
app.api.changeDayEntry(start.dataset.entryId, "completed");
assert.equal(app.$("metric-started").textContent, "0");

// Undo must also clear a started flag left behind by a failed settings write.
for (const failSettings of [false, true]) {
  for (const reloadBeforeUndo of [false, true]) {
    let recovery = boot(saved);
    recovery.$("today-list").querySelectorAll('[data-day-action="started"]')[0].emit("click");
    recovery.$("today-list").querySelectorAll('[data-day-action="started"]')[1].emit("click");
    if (failSettings) recovery.failure.write = appearanceKey;
    recovery.api.changeDayEntry("h0", "completed");
    assert.equal(recovery.$("metric-done").textContent, "1");
    assert.equal(recovery.$("metric-started").textContent, "1");
    assert.equal(JSON.parse(recovery.storage.get(appearanceKey)).started[today].includes("h0"), failSettings);
    if (failSettings) assert.equal(recovery.$("appearance-error").hidden, false);
    delete recovery.failure.write;
    if (reloadBeforeUndo) recovery = boot(recovery.storage.get(storageKey), recovery.storage.get(appearanceKey));

    // A failed main write must leave both completion and settings untouched.
    const confirmed = [...recovery.storage];
    recovery.failure.write = storageKey;
    recovery.api.changeDayEntry("h0", "completed");
    assert.deepEqual([...recovery.storage], confirmed);
    assert.equal(recovery.$("metric-done").textContent, "1");
    delete recovery.failure.write;

    recovery.api.changeDayEntry("h0", "completed");
    for (const result of [recovery, boot(recovery.storage.get(storageKey), recovery.storage.get(appearanceKey))]) {
      assert.equal(result.$("metric-done").textContent, "0");
      assert.equal(result.$("metric-started").textContent, "1", "Other started habit is preserved");
      assert.equal(result.$("metric-waiting").textContent, "4");
      assert.deepEqual(Array.from(result.api.appearance.started[today]), ["h1"]);
      assert.deepEqual(JSON.parse(result.storage.get(storageKey)).days[yesterday], oldDay);
      assert.deepEqual(JSON.parse(result.storage.get(storageKey)).reflections, saved.reflections);
    }
  }
}
console.log("PASS: undo returns to waiting after settings failure, normal path, restart before/after undo, failed main write, other started habits and history preserved.");

// Tasks affect the ring, not the plant; priorities do not duplicate a task.
const task = { ...habits[0], id: "t0", type: "task", name: "Задача" };
const mixed = structuredClone(saved);
mixed.entries = [...mixed.entries, task];
mixed.days[today].entries = [...mixed.days[today].entries, task];
mixed.days[today].completed = ["h0", "h1"];
const mixedApp = boot(mixed);
assert.equal(mixedApp.$("ring-percent").textContent, "33%");
assert(mixedApp.$("plant-caption").textContent.endsWith("40%"));
mixedApp.api.changeDayEntry("t0", "priorities");
assert.equal(mixedApp.$("ring-percent").textContent, "33%");
mixedApp.api.changeDayEntry("t0", "completed");
assert.equal(mixedApp.$("ring-percent").textContent, "50%");
assert(mixedApp.$("plant-caption").textContent.endsWith("40%"));

// All habits completed, and undo removes the final glow.
for (const habit of habits.slice(1)) app.api.changeDayEntry(habit.id, "completed");
assert(app.$("progress-plant").classList.contains("is-grown"));
app.api.changeDayEntry("h4", "completed");
assert(!app.$("progress-plant").classList.contains("is-grown"));
assert.equal(empty.$("ring-percent").textContent, "0%");
assert(!empty.$("progress-plant").classList.contains("is-grown"));

// Storage failures must preserve the confirmed progress and the original data.
const before = app.storage.get(storageKey);
app.failure.write = storageKey;
app.api.changeDayEntry("h4", "completed");
assert.equal(app.storage.get(storageKey), before);
assert.equal(app.$("ring-percent").textContent, "80%");
assert(!app.$("storage-error").hidden);
const broken = boot("{broken");
assert.equal(broken.storage.get(storageKey), "{broken");
assert.equal(broken.$("save-entry").disabled, true);
const brokenExtra = boot(saved, "{broken");
assert.equal(brokenExtra.storage.get(appearanceKey), "{broken");
assert.equal(brokenExtra.$("edit-profile").disabled, true);
assert.equal(brokenExtra.api.validState(brokenExtra.api.state), true);
const legacy = boot({ categories: [], entries: habits });
assert.equal(legacy.$("metric-waiting").textContent, "5");
assert.equal(legacy.$("ring-percent").textContent, "0%");

// Existing form validations, schedule, edit/cancel, notes and reflection events.
const editing = boot(saved);
editing.document.querySelectorAll("[data-add]")[0].emit("click");
assert.equal(editing.$("entry-dialog").open, true);
editing.$("entry-name").value = "   ";
editing.$("entry-form").emit("submit");
assert.equal(editing.api.state.entries.length, 5);
assert.equal(editing.$("entry-dialog").open, true);
editing.$("entry-name").value = "Новая привычка";
editing.$("entry-frequency").value = "weekly";
editing.$("entry-form").emit("submit");
assert.equal(editing.api.state.entries.length, 5);
editing.document.querySelectorAll("#weekdays input")[0].checked = true;
editing.$("entry-form").emit("submit");
assert.equal(editing.api.state.entries.length, 6);
assert.equal(editing.$("entry-dialog").open, false);
assert.equal(editing.api.state.entries.at(-1).frequency, "weekly");
const editButton = editing.$("entry-list").querySelectorAll("button").find(button => button.getAttribute("aria-label") === "Изменить: Привычка 0");
editButton.emit("click");
assert.equal(editing.$("entry-name").value, "Привычка 0");
editing.$("entry-name").value = "Отменённая правка";
editing.$("cancel-edit").emit("click");
assert.equal(editing.api.state.entries[0].name, "Привычка 0");
editing.$("day-notes").value = "Новые заметки\n<>&";
editing.$("day-notes").emit("input");
assert.equal(editing.api.state.days[today].notes, "Новые заметки\n<>&");
editing.$("reflection-win").value = "Новая победа";
editing.$("reflection-win").emit("input");
assert.equal(editing.api.state.reflections[week].win, "Новая победа");
assert.deepEqual(JSON.parse(editing.storage.get(storageKey)).days[yesterday], oldDay);

// Optional personal data is local and independent from the original storage.
const personal = boot(saved);
const originalRecords = personal.storage.get(storageKey);
personal.$("edit-profile").emit("click");
personal.$("profile-input").value = "Тестовый профиль А";
personal.$("profile-form").emit("submit");
personal.document.querySelectorAll("[data-mood]")[3].emit("click");
assert.equal(personal.$("profile-name").textContent, "Тестовый профиль А");
assert.equal(personal.$("mood-label").textContent, "Хорошо");
assert.equal(personal.storage.get(storageKey), originalRecords);
const personalReload = boot(personal.storage.get(storageKey), personal.storage.get(appearanceKey));
assert.equal(personalReload.$("profile-name").textContent, "Тестовый профиль А");
assert.equal(personalReload.$("mood-label").textContent, "Хорошо");
personalReload.$("clear-mood").emit("click");
assert.equal(personalReload.$("mood-label").textContent, "Прислушайтесь к себе");

// A real weighted weekly total, not an average of daily percentages.
const weekData = structuredClone(saved);
weekData.days = {};
const prevWeek = empty.api.shiftDate(week, -7);
weekData.days[prevWeek] = { entries: [habits[0]], completed: ["h0"], priorities: [], notes: "" };
weekData.days[empty.api.shiftDate(prevWeek, 1)] = { entries: habits.slice(0, 3), completed: ["h0"], priorities: [], notes: "" };
const weekly = boot(weekData);
weekly.api.selectWeek(prevWeek);
assert(weekly.$("week-summary").textContent.includes("50%"));
assert(weekly.$("week-summary").textContent.includes("По сохранённым дням"));
assert.equal(weekly.$("week-chart").children.length, 7);

// The local midnight/month/year boundary preserves yesterday and resets daily UI.
const midnight = boot({ categories: [], entries: habits }, undefined, { now: new Date(2026, 11, 31, 23, 59).getTime() });
midnight.api.changeDayEntry("h0", "completed");
midnight.$("today-list").querySelectorAll('[data-day-action="started"]')[0].emit("click");
midnight.document.querySelectorAll("[data-mood]")[4].emit("click");
midnight.$("day-notes").value = "Заметка 31 декабря";
midnight.$("day-notes").emit("input");
midnight.failure.now = new Date(2027, 0, 1, 0, 0).getTime();
assert.equal(midnight.api.ensureDay(), true);
assert.equal(midnight.$("ring-percent").textContent, "0%");
assert.equal(midnight.$("metric-started").textContent, "0");
assert.equal(midnight.$("mood-label").textContent, "Прислушайтесь к себе");
assert.equal(midnight.$("day-notes").value, "");
assert.equal(midnight.api.state.days["2026-12-31"].notes, "Заметка 31 декабря");
assert.equal(midnight.api.state.days["2026-12-31"].completed[0], "h0");
assert(midnight.$("month-title").textContent.includes("2027"));

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, "Unique HTML IDs");
for (const match of source.matchAll(/\$\("([^"]+)"\)/g)) assert(ids.includes(match[1]), "Missing element: " + match[1]);
const tailwindCdn = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4';
const externalUrls = html.match(/https?:\/\/[^"'\s<>]+/gi) || [];
assert.deepEqual(externalUrls, [tailwindCdn], "Only the approved Tailwind v4 CDN is allowed");
// The JavaScript nullish-coalescing operator (??) is valid source, not garbled text.
assert(!/\uFFFD/.test(html + source + css), "UTF-8 content");
assert(css.includes("prefers-reduced-motion: reduce"));
console.log("PASS: HTML structure/runtime, 40% → 20%, reload, legacy storage/history, search, started state, tasks/priorities, plant/glow, storage failures, weighted week, form/validation/cancel, notes/reflection, profile/mood, local midnight/month/year. Layout and browser behavior require separate browser QA.");

async function checkRefinements() {
  const themes = boot(saved, undefined, { dark: true });
  const root = themes.document.documentElement;
  assert.equal(root.getAttribute("data-theme"), "dark");
  assert.equal(themes.$("theme-select").value, "system");
  themes.$("theme-select").value = "light";
  await themes.$("theme-select").emit("change");
  assert.equal(root.getAttribute("data-theme"), "light");
  themes.media.matches = true;
  await themes.media.emit("change");
  assert.equal(root.getAttribute("data-theme"), "light", "Explicit choice takes precedence");
  const themeReload = boot(themes.storage.get(storageKey), themes.storage.get(appearanceKey), { dark: true });
  assert.equal(themeReload.document.documentElement.getAttribute("data-theme"), "light");
  themes.$("theme-select").value = "system";
  await themes.$("theme-select").emit("change");
  themes.media.matches = false;
  await themes.media.emit("change");
  assert.equal(root.getAttribute("data-theme"), "light");
  themes.media.matches = true;
  await themes.media.emit("change");
  assert.equal(root.getAttribute("data-theme"), "dark");
  themes.failure.write = appearanceKey;
  themes.$("theme-select").value = "light";
  await themes.$("theme-select").emit("change");
  assert.equal(root.getAttribute("data-theme"), "dark", "Failed write restores confirmed preference");

  // Bootstrap and main script agree; bootstrap never writes to storage.
  const bootstrap = fs.readFileSync(path.join(__dirname, "..", "theme-init.js"), "utf8");
  for (const [theme, dark, expected] of [["light",true,"light"],["dark",false,"dark"],["system",true,"dark"],["system",false,"light"]]) {
    const node = new Element("html");
    vm.runInNewContext(bootstrap, { document: { documentElement: node }, localStorage: { getItem: () => JSON.stringify({ version:2, theme }) }, window: { matchMedia: () => ({ matches: dark }) } });
    assert.equal(node.getAttribute("data-theme"), expected);
  }

  const categories = boot(saved);
  await categories.document.querySelectorAll("[data-add]")[0].emit("click");
  categories.$("entry-category").value = "Здоровье";
  await categories.$("entry-category").emit("change");
  const originalMain = categories.storage.get(storageKey);
  categories.$("category-color").value = "rose";
  categories.$("category-icon").value = "heart";
  await categories.$("category-color").emit("change");
  assert.equal(categories.$("category-preview").children[0].dataset.color, "rose");
  assert.equal(categories.api.categoryStyle("Здоровье").color, "sage");
  await categories.$("cancel-category-style").emit("click");
  assert.equal(categories.$("category-color").value, "sage");
  categories.$("category-color").value = "rose";
  categories.$("category-icon").value = "heart";
  await categories.$("apply-category-style").emit("click");
  assert.equal(categories.api.categoryStyle("Здоровье").icon, "heart");
  assert.equal(categories.$("today-list").children[0].children[0].dataset.color, "rose");
  assert.equal(categories.storage.get(storageKey), originalMain);
  const styleReload = boot(categories.storage.get(storageKey), categories.storage.get(appearanceKey));
  assert.equal(styleReload.api.categoryStyle("Здоровье").color, "rose");
  assert.equal(styleReload.api.categoryStyle("Обучение").color, "sage");
  categories.failure.write = appearanceKey;
  categories.$("category-color").value = "sky";
  await categories.$("apply-category-style").emit("click");
  assert.equal(categories.api.categoryStyle("Здоровье").color, "rose");
  assert.equal(categories.$("category-style-error").hidden, false);
  const unknownStyle = boot(saved, { version:2, categoryStyles: { "Здоровье": { color: "unknown", icon: "foreign" } } });
  assert.equal(unknownStyle.api.categoryStyle("Здоровье").color, "sage");
  assert.equal(unknownStyle.api.categoryStyle("Здоровье").icon, "leaf");

  const onlyTasks = { categories: [], entries: [{ ...task }, { ...task, id:"t1" }], days: { [today]: { entries: [{ ...task }, { ...task,id:"t1" }], completed:["t0","t1"], priorities:[], notes:"" } } };
  const tasksApp = boot(onlyTasks);
  assert.equal(tasksApp.$("metric-done").textContent, "0");
  assert.equal(tasksApp.$("ring-percent").textContent, "100%");
  assert.equal(tasksApp.$("mobile-percent").textContent, "100%");
  assert(tasksApp.$("plant-caption").textContent.endsWith("0%"));
  assert(tasksApp.$("dialog-plant-caption").textContent.endsWith("0%"));
  assert(!tasksApp.$("progress-plant").classList.contains("is-grown"));
  const seven = structuredClone(saved);
  seven.entries = [...seven.entries, { ...task }, { ...task, id: "t1" }];
  seven.days[today].entries = seven.entries;
  seven.days[today].completed = ["h0", "h1", "t0", "t1"];
  const weighted = boot(seven);
  assert.equal(weighted.$("ring-percent").textContent, "57%");
  assert(weighted.$("plant-caption").textContent.endsWith("40%"));
  assert.equal(weighted.$("metric-done").textContent,"2");
  assert.equal(weighted.$("metric-waiting").textContent,"3");
  assert.match(html, /Привычки и задачи<\/p><div class="ring-wrap(?:\s[^"]*)?"/);
  assert(weighted.document.querySelector('.ring-wrap'));
  assert(html.includes("Только привычки"));

  const panels = boot(saved);
  assert(!panels.$("records").open && !panels.$("notes").open && panels.$("history").open);
  panels.location.hash = "#records";
  await panels.window.emit("hashchange");
  assert(panels.$("records").open);
  panels.failure.write = storageKey;
  panels.$("day-notes").value = "Несохранённая заметка";
  await panels.$("day-notes").emit("input");
  assert(panels.$("notes").open);
  panels.$("reflection-win").value = "Несохранённая рефлексия";
  await panels.$("reflection-win").emit("input");
  assert(panels.$("history").open);
  await panels.$("open-plant").emit("click");
  assert(panels.$("plant-dialog").open);
  await panels.$("close-plant").emit("click");
  assert(!panels.$("plant-dialog").open);

  // Photo decoding/canvas are mocked, while the app's async pipeline and state are real.
  const profile = boot(saved);
  const photo = "data:image/jpeg;base64,YWJj";
  const jpegFile = { type:"image/jpeg", size:1024, slice() { return { async arrayBuffer() { return Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0]).buffer; } }; } };
  assert(profile.api.photoFileError({ type:"image/svg+xml", size:100 }));
  assert(profile.api.photoFileError({ type:"image/png", size:6*1024*1024 }));
  assert(profile.api.photoFileError({ type:"image/png", size:0 }));
  assert(!profile.api.validPhoto("data:image/svg+xml;base64,YWJj"));
  assert(!profile.api.validPhoto("https://example.test/photo.jpg"));
  assert.equal(await profile.api.normalizePhoto(jpegFile), photo);
  assert.equal(profile.canvasChecks.width,256);
  assert.equal(profile.canvasChecks.height,256);
  assert.deepEqual(profile.canvasChecks.drawCalls[0].slice(1),[100,0,600,600,0,0,256,256]);
  await assert.rejects(profile.api.normalizePhoto({ ...jpegFile, type:"image/png" }), /формату/);
  for (const issue of ["readerError","imageError","noCanvas","largePhoto"]) {
    profile.failure[issue] = true;
    await assert.rejects(profile.api.normalizePhoto(jpegFile));
    delete profile.failure[issue];
  }
  await profile.$("edit-profile").emit("click");
  profile.$("photo-file").files = [jpegFile];
  await profile.$("photo-file").emit("change");
  assert.equal(profile.$("photo-preview").src,photo);
  assert.equal(profile.api.appearance.photo,"");
  await profile.$("close-profile").emit("click");
  assert.equal(profile.api.appearance.photo,"");
  await profile.$("edit-profile").emit("click");
  await profile.$("photo-file").emit("change");
  profile.$("profile-input").value = "Тестовый профиль А";
  await profile.$("profile-form").emit("submit");
  const avatarReload = boot(profile.storage.get(storageKey),profile.storage.get(appearanceKey));
  assert.equal(avatarReload.$("profile-photo").src,photo);
  assert.equal(avatarReload.$("profile-photo").hidden,false);
  await avatarReload.$("edit-profile").emit("click");
  await avatarReload.$("remove-photo").emit("click");
  await avatarReload.$("close-profile").emit("click");
  assert.equal(avatarReload.api.appearance.photo,photo);
  await avatarReload.$("edit-profile").emit("click");
  await avatarReload.$("remove-photo").emit("click");
  avatarReload.failure.write = appearanceKey;
  avatarReload.$("profile-input").value = "Не сохранено";
  await avatarReload.$("profile-form").emit("submit");
  assert.equal(avatarReload.api.appearance.photo,photo);
  assert.equal(avatarReload.api.appearance.name,"Тестовый профиль А");
  assert(avatarReload.$("profile-dialog").open);
  assert.equal(avatarReload.$("profile-error").hidden,false);
  delete avatarReload.failure.write;
  await avatarReload.$("profile-form").emit("submit");
  assert.equal(avatarReload.api.appearance.photo,"");
  assert.equal(avatarReload.$("profile-photo").hidden,true);
  assert.deepEqual(JSON.parse(profile.storage.get(storageKey)).days[yesterday],oldDay);
  const race = boot(saved);
  await race.$("edit-profile").emit("click");
  let resolveHeader;
  const delayedFile = { ...jpegFile, slice() { return { arrayBuffer: () => new Promise(resolve => { resolveHeader = resolve; }) }; } };
  race.$("photo-file").files = [delayedFile];
  const pending = race.$("photo-file").emit("change");
  assert.equal(race.$("save-profile").disabled,true);
  await race.$("close-profile").emit("click");
  await race.$("edit-profile").emit("click");
  resolveHeader(await jpegFile.slice().arrayBuffer());
  await pending;
  assert.equal(race.$("photo-preview").hidden,true,"Cancelled async preview cannot enter a reopened dialog");
  assert.equal(race.api.appearance.photo,"");
  assert.equal(race.$("save-profile").disabled,false);
  console.log("PASS: theme persistence/system/bootstrap/failure, category preview/apply/cancel/fallback, distinct habit/task scopes, mobile overview/dialog, disclosures/recovery, photo format/size/decode/crop/preview/cancel/save/reload/delete/quota. Browser rendering and real image decoding remain separate QA.");
}
async function checkFinal() {
  const extra = {version:2,name:"Тестовый профиль А",theme:"dark",photo:"data:image/jpeg;base64,YWJj",moods:{[yesterday]:3,[today]:4},categoryStyles:{"Здоровье":{color:"lavender",icon:"dumbbell"}},started:{[today]:["h1"]}};
  const sourceApp = boot(saved,extra);
  sourceApp.api.changeDayEntry("h0","completed");
  const fill = sourceApp.$("goal-list").querySelector(".goal-track").children[0];
  assert.equal(fill.animations.length,1);
  assert.equal(fill.animations[0].frames[0].width,"0%");
  assert.equal(fill.animations[0].frames[1].width,"50%");
  sourceApp.motion.matches = true;
  await sourceApp.motion.emit("change");
  assert(fill.animations[0].cancelled);
  const still = boot(saved,undefined,{reducedMotion:true});
  still.api.changeDayEntry("h0","completed");
  assert.equal(still.$("goal-list").querySelector(".goal-track").children[0].animations.length,0);
  for(const habit of habits.slice(1)) sourceApp.api.changeDayEntry(habit.id,"completed");
  assert.equal(sourceApp.$("progress-plant").querySelector(".plant-halo").style.opacity,"1");
  for(const leaf of sourceApp.$("progress-plant").querySelectorAll(".plant-leaf")) assert.equal(leaf.style["--leaf-scale"],1);
  assert.equal(sourceApp.api.categoryStyle("Здоровье").icon,"dumbbell");
  await sourceApp.$("export-backup").emit("click");
  const text = await sourceApp.downloads.blob.text();
  const exported = JSON.parse(text);
  assert.equal(exported.data.appearance.photo,extra.photo);
  assert.equal(exported.data.appearance.moods[yesterday],3);
  assert.equal(exported.data.appearance.theme,"dark");
  assert.deepEqual(exported.data.entries.days[yesterday],oldDay);
  assert.deepEqual(exported.data.entries.reflections,saved.reflections);
  const target = boot({categories:[],entries:[]},{version:2,name:"До импорта",theme:"light"});
  target.storage.set("other-app","preserved");
  const oldTarget = target.storage.get(storageKey);
  const oldSettings = target.storage.get(appearanceKey);
  const beforeSelect = [...target.storage];
  target.$("import-backup").files = [{size:text.length,text:async()=>text}];
  await target.$("import-backup").emit("change");
  assert(target.$("import-dialog").open);
  assert.deepEqual([...target.storage],beforeSelect,"Selecting a file cannot mutate storage");
  await target.$("cancel-import").emit("click");
  assert.deepEqual([...target.storage],beforeSelect,"Cancel preserves current data");
  await target.$("import-backup").emit("change");
  await target.$("confirm-import").emit("click");
  assert(target.location.reloaded);
  assert.equal(target.storage.get("other-app"),"preserved");
  const restoredApp = boot(undefined,undefined,{seedStorage:Object.fromEntries(target.storage)});
  assert.equal(restoredApp.$("ring-percent").textContent,"100%");
  assert.equal(restoredApp.$("profile-name").textContent,"Тестовый профиль А");
  assert.equal(restoredApp.document.documentElement.getAttribute("data-theme"),"dark");
  assert.equal(restoredApp.$("profile-photo").src,extra.photo);
  assert.equal(restoredApp.$("mood-label").textContent,"Отлично");
  assert.deepEqual(JSON.parse(restoredApp.storage.get(storageKey)).days[yesterday],oldDay);
  assert.equal(restoredApp.$("restore-backup").disabled,false);
  await restoredApp.$("restore-backup").emit("click");
  assert(restoredApp.$("import-dialog").open);
  await restoredApp.$("confirm-import").emit("click");
  assert.equal(restoredApp.storage.get(storageKey),oldTarget);
  assert.equal(restoredApp.storage.get(appearanceKey),oldSettings);

  const badFiles = ["{bad",text.replace('"version": 1','"version": 8')];
  const invalidState = JSON.parse(text);
  invalidState.data.entries.entries.push(invalidState.data.entries.entries[0]);
  badFiles.push(JSON.stringify(invalidState));
  const invalidPhoto = JSON.parse(text);
  invalidPhoto.data.appearance.photo = "data:image/svg+xml;base64,YWJj";
  badFiles.push(JSON.stringify(invalidPhoto));
  const invalidMood = JSON.parse(text);
  invalidMood.data.appearance.moods["2026-02-30"] = 7;
  badFiles.push(JSON.stringify(invalidMood));
  const invalidHistory = JSON.parse(text);
  invalidHistory.data.entries.days[yesterday].completed.push("missing-id");
  badFiles.push(JSON.stringify(invalidHistory));
  for(const bad of badFiles) {
    const page = boot(saved,extra);
    const before = [...page.storage];
    page.$("import-backup").files = [{size:bad.length,text:async()=>bad}];
    await page.$("import-backup").emit("change");
    assert.equal(page.$("backup-error").hidden,false);
    assert(!page.$("import-dialog").open);
    assert.deepEqual([...page.storage],before);
  }
  const huge = boot(saved);
  huge.$("import-backup").files = [{size:11*1024*1024,text:async()=>{throw Error("Must not read oversize file");}}];
  await huge.$("import-backup").emit("change");
  assert(huge.$("backup-error").textContent.includes("10 МиБ"));
  const blocked = boot(saved);
  blocked.failure.write = storageKey;
  blocked.$("day-notes").value="Несохранённый текст";
  await blocked.$("day-notes").emit("input");
  await blocked.$("export-backup").emit("click");
  assert.equal(blocked.downloads.blob,undefined);
  assert(blocked.$("notes").open);

  const main = {categories:[],entries:habits,days:{}};
  for(const [date,count] of [["2026-11-23",0],["2026-11-24",1],["2026-11-25",3],["2026-11-26",4]]) main.days[date]={entries:habits.slice(0,4),completed:habits.slice(0,count).map(h=>h.id),priorities:[],notes:""};
  main.days["2026-11-22"]={entries:[],completed:[],priorities:[],notes:""};
  const moodData = {version:2,moods:{"2026-11-23":4,"2026-10-12":1,"2026-11-28":4}};
  const calendar = boot(main,moodData,{now:new Date(2026,10,27,12).getTime()});
  const cells = calendar.$("month-grid").children;
  for(const [date,level] of [["23","zero"],["24","low"],["25","medium"],["26","full"],["28","future"],["21","unknown"],["22","empty"]]) {
    const cell = cells.find(node=>node.dataset.date === "2026-11-"+date);
    assert.equal(cell.dataset.productivity,level);
    assert.equal(cell.textContent, String(Number(date)), "Calendar day remains a number after styling");
  }
  assert.equal(calendar.api.moodDates().length,7);
  assert(calendar.$("mood-history-grid").children.find(cell=>cell.dataset.date === "2026-11-23").classList.contains("mood-day"));
  assert(calendar.$("mood-history-grid").children.find(cell=>cell.dataset.date === "2026-11-23").getAttribute("aria-label").includes("Отлично"));
  assert(calendar.$("mood-history-grid").children.find(cell=>cell.dataset.date === "2026-11-28").getAttribute("aria-label").includes("Ещё впереди"));
  calendar.$("mood-period").value="month";
  await calendar.$("mood-period").emit("change");
  assert.equal(calendar.api.moodDates("month","2026-11-27").length,30);
  assert.equal(calendar.api.moodDates("month","2024-02-15").length,29);
  await calendar.$("mood-previous").emit("click");
  assert(calendar.$("mood-history-grid").children.find(cell=>cell.dataset.date === "2026-10-12").getAttribute("aria-label").includes("Грустно"));
  await calendar.$("mood-current").emit("click");
  assert(calendar.$("mood-next").disabled);
  const quote = calendar.$("daily-quote").textContent;
  const moodReload=boot(undefined,undefined,{seedStorage:Object.fromEntries(calendar.storage),now:calendar.failure.now});
  assert.equal(moodReload.$("daily-quote").textContent,quote);
  assert.equal(moodReload.api.appearance.moods["2026-10-12"],1);
  calendar.failure.now=new Date(2026,10,28,0,0).getTime();
  calendar.api.ensureDay();
  assert.notEqual(calendar.$("daily-quote").textContent,quote);
  assert(css.includes("261px") && html.includes("size-[124px]") && html.includes("w-[330px]"));
  const interruptedSeed = Object.fromEntries(sourceApp.storage);
  interruptedSeed["my-day.backup.pending.v1"] = "{broken";
  const interrupted = boot(undefined,undefined,{seedStorage:interruptedSeed});
  assert.equal(interrupted.$("save-entry").disabled,true);
  assert.equal(interrupted.$("theme-select").disabled,true);
  assert.equal(interrupted.$("import-backup").disabled,true);
  assert.equal(interrupted.storage.get(storageKey),interruptedSeed[storageKey]);
  assert.equal(interrupted.storage.get(appearanceKey),interruptedSeed[appearanceKey]);
  assert.equal(interrupted.storage.get("my-day.backup.pending.v1"),"{broken");
  assert(html.indexOf('src="backup.js"') < html.indexOf('src="theme-init.js"'));
  console.log("PASS: final persistence/backup UI/download payload/validation/confirmation/cancel/restore, all saved fields, calendar buckets/future/unknown/empty, mood week/month/leap year, daily quotes, smooth graph values/reduced-motion cancellation, full plant and expanded categories.");
}
async function checkQuantityConfiguration() {
  const app = boot(saved);
  const openNew = async () => {
    await app.document.querySelectorAll("[data-add]")[0].emit("click");
    app.$("entry-name").value = "Вода";
    app.$("entry-tracking").value = "quantity";
    await app.$("entry-tracking").emit("change");
    app.$("quantity-target").value = "1,5";
    app.$("quantity-unit").value = " литра ";
    app.$("quantity-step").value = "0.25";
  };
  await openNew();
  assert.equal(app.$("quantity-fields").hidden, false);
  for (const [id, bad] of [["quantity-target", "0"], ["quantity-target", "-1"], ["quantity-target", "1000001"],
    ["quantity-target", "Infinity"], ["quantity-target", "1,2.3"], ["quantity-target", ""],
    ["quantity-unit", "   "], ["quantity-step", "0"], ["quantity-step", "-0,5"], ["quantity-step", "1000001"]]) {
    const before = app.$(id).value;
    app.$(id).value = bad;
    await app.$("entry-form").emit("submit");
    assert.equal(app.api.state.entries.length, habits.length, id + ": " + bad);
    assert.equal(app.$(id).value, bad);
    assert(app.$(id + "-error").textContent);
    app.$(id).value = before;
  }
  await app.$("entry-form").emit("submit");
  const water = JSON.parse(app.storage.get(storageKey)).entries.at(-1);
  assert.deepEqual(water.quantityGoal, { target: 1.5, unit: "литра", step: .25 });
  assert.deepEqual(JSON.parse(app.storage.get(storageKey)).days[yesterday], oldDay);
  assert(app.$("entry-list").textContent.includes("Цель: 1,5 литра · Шаг: 0,25"));
  assert(app.api.validState(app.api.state));
  app.api.changeDayEntry(water.id, "completed");
  assert(!app.api.state.days[today].completed.includes(water.id), "No manual completion for a quantity record");
  const reloaded = boot(app.storage.get(storageKey));
  const editWater = async () => reloaded.$("entry-list").querySelectorAll("button")
    .find(button => button.getAttribute("aria-label") === "Изменить: Вода").emit("click");
  await editWater();
  assert.equal(reloaded.$("entry-tracking").disabled, true);
  assert.equal(reloaded.$("entry-type").disabled, true);
  assert.equal(reloaded.$("quantity-target").value, "1,5");
  assert.equal(reloaded.$("quantity-step").value, "0,25");
  reloaded.$("quantity-target").value = "2.5";
  reloaded.$("quantity-step").value = "0,5";
  await reloaded.$("cancel-edit").emit("click");
  assert.equal(reloaded.api.state.entries.at(-1).quantityGoal.target, 1.5);
  await editWater();
  reloaded.$("quantity-target").value = "2.5";
  reloaded.$("quantity-step").value = "0,5";
  await reloaded.$("entry-form").emit("submit");
  assert.equal(reloaded.api.state.entries.at(-1).quantityGoal.target, 2.5);
  assert.equal(reloaded.api.state.entries.at(-1).quantityGoal.step, .5);
  await reloaded.document.querySelectorAll("[data-add-task]")[0].emit("click");
  assert.equal(reloaded.$("tracking-field").hidden, true);
  assert.equal(reloaded.$("quantity-target").disabled, true);
  await reloaded.$("close-entry").emit("click");
  await reloaded.document.querySelectorAll("[data-add]")[0].emit("click");
  assert.equal(reloaded.$("entry-type").disabled, false);
  assert.equal(reloaded.$("entry-tracking").value, "checkbox");
  assert.equal(reloaded.$("quantity-step").value, "1");

  const fixture = { ...structuredClone(saved), entries: [water, ...habits], days: {
    ...structuredClone(saved.days),
    [yesterday]: { ...structuredClone(oldDay), entries: [water, ...habits],
      completed: [water.id, ...oldDay.completed], quantities: { [water.id]: 1.75 } }
  } };
  assert(app.api.validState(fixture));
  const noStep = structuredClone(fixture);
  delete noStep.entries[0].quantityGoal.step;
  assert(app.api.validState(noStep));
  const variants = [
    value => { value.entries[0].quantityGoal = null; },
    value => { value.entries[0].quantityGoal.target = 0; },
    value => { value.entries[0].quantityGoal.target = "1.5"; },
    value => { value.entries[0].quantityGoal.step = -.25; },
    value => { value.entries[0].quantityGoal.step = 0; },
    value => { value.days[yesterday].entries[0].quantityGoal.target = 0; },
    value => { value.days[yesterday].entries[0].quantityGoal.step = 0; },
    value => { value.entries[0].quantityGoal.unit = " "; },
    value => { value.entries[0].type = "task"; },
    value => { value.days[yesterday].quantities[water.id] = -1; },
    value => { value.days[yesterday].quantities[water.id] = Infinity; },
    value => { value.days[yesterday].quantities.unknown = 1; },
    value => { value.days[yesterday].completed = []; },
    value => { delete value.days[yesterday].quantities; },
    value => { value.days[yesterday].quantities = []; }
  ];
  for (const mutate of variants) {
    const bad = structuredClone(fixture);
    mutate(bad);
    assert.equal(app.api.validState(bad), false);
    const before = [...app.storage];
    assert.throws(() => app.api.stageImport({ entries: JSON.stringify(bad), appearance: null }));
    assert.deepEqual([...app.storage], before, "Invalid import must not write storage");
    const invalidJSON = JSON.stringify({ format: "my-day-backup", version: 1,
      exportedAt: new Date().toISOString(), data: { entries: bad, appearance: null } });
    app.$("import-backup").files = [{ size: Buffer.byteLength(invalidJSON, "utf8"), text: async () => invalidJSON }];
    await app.$("import-backup").emit("change");
    assert.equal(app.$("backup-error").hidden, false);
    assert.equal(Boolean(app.$("import-dialog").open), false);
    assert.deepEqual([...app.storage], before, "Invalid JSON file must not write storage");
  }
  const settings = { version: 2, name: "Смешанная история", theme: "dark", moods: { [yesterday]: 3 } };
  const sourceApp = boot(fixture, settings);
  await sourceApp.$("export-backup").emit("click");
  const json = await sourceApp.downloads.blob.text();
  const target = boot(saved);
  const beforeImport = [...target.storage];
  target.$("import-backup").files = [{ size: json.length, text: async () => json }];
  await target.$("import-backup").emit("change");
  await target.$("cancel-import").emit("click");
  assert.deepEqual([...target.storage], beforeImport, "Cancel quantity import preserves all data");
  await target.$("import-backup").emit("change");
  await target.$("confirm-import").emit("click");
  const imported = boot(undefined, undefined, { seedStorage: Object.fromEntries(target.storage) });
  assert.equal(imported.api.state.entries[0].quantityGoal.step, .25);
  assert.equal(imported.api.state.days[yesterday].quantities[water.id], 1.75);
  assert.deepEqual(JSON.parse(imported.storage.get(storageKey)).days[yesterday], fixture.days[yesterday]);
  assert.deepEqual(JSON.parse(imported.storage.get(storageKey)).reflections, saved.reflections);
  assert.deepEqual(JSON.parse(imported.storage.get(appearanceKey)), JSON.parse(sourceApp.storage.get(appearanceKey)));
  await imported.$("export-backup").emit("click");
  assert.equal(imported.$("backup-error").hidden, true);
  await imported.$("restore-backup").emit("click");
  await imported.$("confirm-import").emit("click");
  const restored = boot(undefined, undefined, { seedStorage: Object.fromEntries(imported.storage) });
  assert.equal(restored.storage.get(storageKey), new Map(beforeImport).get(storageKey));
  assert.equal(restored.storage.get(appearanceKey), new Map(beforeImport).get(appearanceKey));

  const denied = boot(saved, undefined, { write: storageKey });
  await denied.document.querySelectorAll("[data-add]")[0].emit("click");
  denied.$("entry-name").value = "Не потерять";
  denied.$("entry-tracking").value = "quantity";
  await denied.$("entry-tracking").emit("change");
  denied.$("quantity-target").value = "1,5";
  denied.$("quantity-unit").value = "литра";
  denied.$("quantity-step").value = "0,25";
  await denied.$("entry-form").emit("submit");
  assert.equal(denied.api.state.entries.length, habits.length);
  assert.equal(denied.$("quantity-target").value, "1,5");
  assert.equal(denied.$("entry-dialog").open, true);
  console.log("PASS: quantity configuration/decimals/steps/edit/cancel/reload, legacy data, goal/history validation, backup round-trip and invalid import isolation, storage failure.");
}

async function checkDailyQuantity() {
  const reading = { ...habits[0], id: "reading", quantityGoal: { target: 20, step: 5, unit: "минут" } };
  const ordinary = { ...habits[1], id: "ordinary" };
  const app = boot({ categories: [], entries: [ordinary, reading] });
  const row = () => app.$("today-list").querySelector(".quantity-control");
  const input = () => row().querySelector("input");
  const press = action => row().querySelector(`[data-quantity-action="${action}"]`).emit("click");
  const enter = async value => { input().value = value; await input().emit("input"); await row().emit("submit"); };
  const amount = () => app.api.state.days[today].quantities?.reading ?? 0;
  app.api.changeDayEntry("ordinary", "completed");
  await enter("10");
  assert.equal(amount(), 10);
  assert(row().textContent.includes("10 из 20 · 50%"));
  assert.equal(app.$("ring-percent").textContent, "50%");
  assert.equal(app.$("metric-started").textContent, "1");
  await press("plus");
  assert(row().textContent.includes("15 из 20 · 75%"));
  await press("plus");
  assert.equal(app.$("ring-percent").textContent, "100%");
  assert.equal(app.$("metric-done").textContent, "2");
  assert.equal(app.$("plant-caption").textContent, "Привычки: 2 из 2 · 100%");
  assert(app.$("streak-count").textContent.includes("1"));
  await press("minus");
  assert.equal(amount(), 15);
  assert.equal(app.$("ring-percent").textContent, "50%");
  await enter("25");
  assert.equal(amount(), 25);
  assert.equal(row().querySelector("progress").value, 100);
  assert.equal(boot(app.storage.get(storageKey)).api.state.days[today].quantities.reading, 25);
  for (const bad of ["-1", "", "Infinity", "1000001", "abc"]) {
    await enter(bad);
    await press("minus");
    assert.equal(amount(), 25);
    assert.equal(input().value, bad);
    assert.equal(input().getAttribute("aria-invalid"), "true");
  }
  await enter("0,1");
  await press("minus");
  assert.equal(amount(), 0);
  await enter("999999");
  await press("plus");
  assert.equal(amount(), 1000000);
  await enter("0");
  app.failure.write = storageKey;
  input().value = "20";
  await input().emit("input");
  await row().emit("submit");
  assert.equal(amount(), 0);
  assert.equal(input().value, "20");
  assert.equal(app.$("ring-percent").textContent, "50%");
  app.api.renderToday();
  assert.equal(input().value, "20", "Draft survives other interface updates");
  delete app.failure.write;
  await row().emit("submit");
  assert.equal(amount(), 20);
  assert(app.api.validState(app.api.state));
  for (const [target, step, values] of [[1.5, .25, ["0,75", "1.5", "1,75"]], [5000, 500, ["2750", "4999"]], [.3, .1, []]]) {
    const record = { ...reading, quantityGoal: { target, step, unit: "единиц" } };
    const test = boot({ categories: [], entries: [record] });
    const control = () => test.$("today-list").querySelector(".quantity-control");
    for (const value of values) {
      control().querySelector("input").value = value;
      await control().emit("submit");
      const n = Number(value.replace(",", "."));
      assert.equal(test.api.state.days[today].quantities.reading, n);
      assert.equal(test.api.state.days[today].completed.includes("reading"), n >= target);
    }
    if (target === .3) {
      for (let i = 0; i < 3; i++) await control().querySelector('[data-quantity-action="plus"]').emit("click");
      assert.equal(test.api.state.days[today].quantities.reading, .3);
      assert(test.api.state.days[today].completed.includes("reading"));
    }
  }
  // Specification examples: configured buttons, completion reversal and a text alternative to color.
  for (const [target, step, count, partialPercent] of [[8, 1, 1, 13], [1.5, .25, 3, 50],
    [5000, 500, 5, 50], [30, 5, 3, 50]]) {
    const unit = "длиннаяединица".repeat(12);
    const record = { ...reading, quantityGoal: { target, step, unit } };
    const test = boot({ categories: [], entries: [record] });
    const control = () => test.$("today-list").querySelector(".quantity-control");
    const button = action => control().querySelector(`[data-quantity-action="${action}"]`).emit("click");
    for (let i = 0; i < count; i++) await button("plus");
    assert.equal(control().querySelector("progress").value, partialPercent);
    assert(control().textContent.includes("В процессе"));
    assert(control().querySelector("progress").getAttribute("aria-valuetext").includes(unit));
    for (let i = count; i < target / step; i++) await button("plus");
    assert(test.api.state.days[today].completed.includes(record.id));
    assert(control().textContent.includes("Выполнено"));
    await button("minus");
    assert(!test.api.state.days[today].completed.includes(record.id));
  }
  console.log("PASS: daily quantities, decimal buttons, limits, automatic completion/metrics/plant/streak, validation, reload and retry after storage failure.");
}

async function checkQuantityHistory() {
  const start = "2026-12-31", next = "2027-01-01";
  const reading = { ...habits[0], id: "reading", name: "Чтение", quantityGoal: { target: 20, step: 5, unit: "минут" } };
  const water = { ...reading, id: "water", quantityGoal: { target: 1.5, step: .25, unit: "литра" } };
  const clock = { now: new Date(start + "T23:59:00").getTime() };
  const app = boot({ categories: [], entries: [reading, water] }, undefined, clock);
  const row = id => app.$("today-list").querySelectorAll(".quantity-control").find(node => node.dataset.entryId === id);
  const enter = async (id, value) => {
    row(id).querySelector("input").value = value;
    await row(id).querySelector("input").emit("input");
    await row(id).emit("submit");
  };
  await enter("reading", "25");
  await enter("water", "1,75");
  const old = JSON.parse(app.storage.get(storageKey)).days[start];
  const stale = row("reading");
  stale.querySelector("input").value = "17,5";
  await stale.querySelector("input").emit("input");
  clock.now = new Date(next + "T00:01:00").getTime();
  await stale.emit("submit");
  assert.equal(row("reading").querySelector("input").value, "0");
  assert.equal(row("water").querySelector("input").value, "0");
  assert.equal(app.$("quantity-recovery").hidden, false);
  assert(app.$("quantity-recovery").textContent.includes(start));
  assert.equal(app.$("quantity-recovery").querySelector("input").value, "17,5");
  assert.equal(app.$("quantity-recovery").querySelector("input").readOnly, true);
  assert.deepEqual(JSON.parse(app.storage.get(storageKey)).days[start], old);
  assert.deepEqual([...app.api.state.days[next].completed], []);
  const descriptions = () => app.$("habit-calendar").querySelectorAll("td").map(cell => cell.getAttribute("aria-label"));
  assert(descriptions().some(text => text.includes("25 из 20 минут")));
  assert(descriptions().some(text => text.includes("1,75 из 1,5 литра")));
  assert(descriptions().some(text => text.includes("0 из 20 минут")));
  assert(app.$("month-grid").querySelectorAll("span").some(cell => cell.dataset.date === next && cell.dataset.productivity === "zero"));
  // Returning to a saved local date restores its saved result, never the draft.
  clock.now = new Date(start + "T23:59:30").getTime();
  await app.window.emit("focus");
  assert.equal(app.api.state.days[start].quantities.reading, 25);
  clock.now = new Date(next + "T08:00:00").getTime();
  await app.window.emit("pageshow");
  await enter("reading", "20");
  await app.$("entry-list").querySelectorAll("button").find(button => button.getAttribute("aria-label") === "Изменить: Чтение").emit("click");
  app.$("quantity-target").value = "30";
  app.$("quantity-step").value = "10";
  app.$("quantity-unit").value = "страниц";
  await app.$("entry-form").emit("submit");
  assert.equal(app.api.state.days[next].quantities.reading, 20);
  assert(!app.api.state.days[next].completed.includes("reading"));
  await row("reading").querySelector('[data-quantity-action="plus"]').emit("click");
  assert.equal(app.api.state.days[next].quantities.reading, 30);
  assert(app.api.state.days[next].completed.includes("reading"));
  assert.equal(app.api.state.days[next].quantities?.water ?? 0, 0, "Same names keep separate results by ID");
  assert.deepEqual(JSON.parse(app.storage.get(storageKey)).days[start], old);
  const removedControl = row("reading");
  await app.$("entry-list").querySelectorAll("button").find(button => button.getAttribute("aria-label") === "Удалить: Чтение").emit("click");
  await app.$("confirm-delete").emit("click");
  await removedControl.querySelector('[data-quantity-action="plus"]').emit("click");
  assert(!app.api.state.days[next].entries.some(entry => entry.id === "reading"));
  assert.deepEqual(JSON.parse(app.storage.get(storageKey)).days[start], old);
  assert(descriptions().some(text => text.includes("25 из 20 минут")));
  assert.equal(app.api.progressFor(start).percent, 100);
  assert.equal(app.api.progressFor("2026-12-30").status, "unknown");
  assert.equal(app.api.state.days["2026-12-30"], undefined);
  assert(app.api.validState(app.api.state));
  const restored = boot(app.storage.get(storageKey), undefined, clock);
  assert.equal(restored.api.state.days[start].quantities.water, 1.75);
  assert.deepEqual(JSON.parse(restored.storage.get(storageKey)).days[start], old);

  // A clock jump discovered by typing also preserves the original date and text.
  const sleep = boot({ categories: [], entries: [water] }, undefined, { now: new Date(start + "T23:59:00").getTime() });
  const field = sleep.$("today-list").querySelector("input");
  sleep.failure.now = new Date("2027-01-04T09:00:00").getTime();
  field.value = "1,25";
  await field.emit("input");
  assert.equal(sleep.$("quantity-recovery").querySelector("input").value, "1,25");
  assert(sleep.$("quantity-recovery").textContent.includes(start));
  assert.equal(sleep.api.state.days["2027-01-02"], undefined);
  assert.equal(sleep.api.state.days["2027-01-04"].quantities?.water ?? 0, 0);
  console.log("PASS: quantitative history, tracker descriptions, year/week rollover, wake/clock return, dated draft recovery, goal/step/unit edits, deletion, same names and unknown days.");
}

async function checkMultipleTabs() {
  // Separate DOMs and JS contexts, same localStorage. Deliberately omit event
  // delivery first: a second click can precede the queued storage event.
  const sharedStorage = new Map();
  const open = () => boot(undefined, undefined, { sharedStorage });
  const first = boot(saved, undefined, { sharedStorage });
  const second = open();
  const read = () => JSON.parse(sharedStorage.get(storageKey));
  const warning = tab => assert.match(tab.$("storage-error").textContent, /другой вкладке/);
  first.api.changeDayEntry("h0", "completed");
  const confirmed = sharedStorage.get(storageKey);
  second.api.changeDayEntry("h1", "completed");
  warning(second);
  assert.equal(sharedStorage.get(storageKey), confirmed, "Stale checkbox cannot erase the first mark");
  const refreshed = open();
  refreshed.api.changeDayEntry("h1", "completed");
  assert.deepEqual(read().days[today].completed, ["h0", "h1"]);
  assert.equal(open().$("ring-percent").textContent, "40%");
  const uncheck = open();
  uncheck.api.changeDayEntry("h1", "completed");
  assert.equal(open().$("ring-percent").textContent, "20%");

  const add = async (tab, label) => {
    await tab.document.querySelector("[data-add]").emit("click");
    tab.$("entry-name").value = label;
    await tab.$("entry-form").emit("submit");
  };
  const a = open(), b = open();
  await add(a, "Запись А");
  const afterAdd = sharedStorage.get(storageKey);
  await add(b, "Запись Б");
  warning(b);
  assert.equal(sharedStorage.get(storageKey), afterAdd);
  assert.equal(b.$("entry-name").value, "Запись Б", "Unsaved form stays available for copying");
  assert.equal(b.$("entry-dialog").open, true);
  await add(open(), "Запись Б");
  assert.deepEqual(read().entries.slice(-2).map(entry => entry.name), ["Запись А", "Запись Б"]);
  assert.deepEqual(read().days[yesterday], saved.days[yesterday], "Past history is unchanged");

  const notesTab = open(), writer = open();
  writer.api.changeDayEntry("h2", "completed");
  const beforeDraft = sharedStorage.get(storageKey);
  notesTab.$("day-notes").value = "Черновик из устаревшей вкладки";
  await notesTab.$("day-notes").emit("input");
  warning(notesTab);
  assert.equal(notesTab.$("day-notes").value, "Черновик из устаревшей вкладки");
  assert.equal(notesTab.$("retry-notes").hidden, false);
  await notesTab.$("retry-notes").emit("click");
  assert.equal(sharedStorage.get(storageKey), beforeDraft);
  assert.equal(notesTab.api.saveAppearance({ ...notesTab.api.appearance, theme: "dark" }), false,
    "Main-data conflict also blocks stale settings");

  const settingsA = open(), settingsB = open();
  assert(settingsA.api.saveAppearance({ ...settingsA.api.appearance, name: "Новое имя" }));
  const settings = sharedStorage.get(appearanceKey);
  assert.equal(settingsB.api.saveAppearance({ ...settingsB.api.appearance, theme: "dark" }), false);
  assert.equal(sharedStorage.get(appearanceKey), settings);
  assert.equal(open().api.appearance.name, "Новое имя");
  const beforeStaleMain = sharedStorage.get(storageKey);
  settingsB.api.changeDayEntry("h3", "completed");
  assert.equal(sharedStorage.get(storageKey), beforeStaleMain, "Settings conflict also blocks main writes");

  const eventTab = open(), eventWriter = open();
  eventWriter.api.changeDayEntry("h3", "completed");
  await eventTab.window.emit("storage", { key: storageKey, storageArea: eventTab.localStorage });
  warning(eventTab);
  const focusTab = open();
  open().api.changeDayEntry("h4", "completed");
  await focusTab.window.emit("focus");
  warning(focusTab);

  const importer = open(), staleImport = open();
  const replacement = {
    entries: JSON.stringify({ categories: [], entries: [habits[0]] }),
    appearance: JSON.stringify({ version: 2, name: "После импорта", theme: "light" })
  };
  importer.api.stageImport(replacement);
  await importer.$("confirm-import").emit("click");
  assert.equal(importer.location.reloaded, true);
  const imported = [...sharedStorage];
  staleImport.api.changeDayEntry("h0", "completed");
  assert.equal(staleImport.api.saveAppearance({ ...staleImport.api.appearance, name: "Старое имя" }), false);
  assert.deepEqual([...sharedStorage], imported, "Stale tab cannot undo an import");
  const afterImport = open();
  assert.equal(afterImport.api.state.entries.length, 1);
  assert.equal(afterImport.api.appearance.name, "После импорта");
  afterImport.api.changeDayEntry("h0", "completed");
  assert.deepEqual(read().days[today].completed, ["h0"]);

  const pending = open(), other = open();
  pending.api.stageImport(replacement);
  await add(other, "После открытия подтверждения");
  const beforeConfirm = [...sharedStorage];
  await pending.$("confirm-import").emit("click");
  warning(pending);
  assert.deepEqual([...sharedStorage], beforeConfirm, "Stale import confirmation changes no keys");
  assert.equal(pending.location.reloaded, undefined);

  const cleared = open();
  sharedStorage.clear();
  cleared.api.changeDayEntry("h0", "completed");
  warning(cleared);
  assert.equal(sharedStorage.size, 0, "A stale tab cannot resurrect cleared data");
  console.log("PASS: two contexts/shared storage, delayed storage event, marks 40% → 20% and restart, additions/retry, history, draft retention, settings, focus/storage warnings, import/stale confirmation and cleared storage.");
}

(async()=>{ await checkRefinements(); await checkFinal(); await checkQuantityConfiguration(); await checkDailyQuantity(); await checkQuantityHistory(); await checkMultipleTabs(); })().catch(error => { console.error(error); process.exitCode = 1; });
