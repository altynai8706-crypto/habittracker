"use strict";

(() => {
  const STORAGE_KEY = "my-day.entries.v1";
  const builtInCategories = ["Здоровье", "Спорт", "Питание", "Работа и бизнес", "Обучение", "Саморазвитие", "Семья", "Дом", "Финансы", "Духовное развитие", "Отдых", "Другое"];
  const dayNames = { 1: "Пн", 2: "Вт", 3: "Ср", 4: "Чт", 5: "Пт", 6: "Сб", 0: "Вс" };
  const $ = id => document.getElementById(id);
  const form = $("entry-form");
  const type = $("entry-type");
  const name = $("entry-name");
  const description = $("entry-description");
  const category = $("entry-category");
  const frequency = $("entry-frequency");
  const date = $("entry-date");
  const dayInputs = [...document.querySelectorAll('#weekdays input')];
  let state = { categories: [], entries: [] };
  let editingId = null;
  let deletingId = null;
  let loadFailed = false;
  let activeDate = localDate();
  let dayTimer;
  const noteDrafts = new Map();
  const notes = $("day-notes");
  let selectedWeek = weekStart(activeDate);
  const reflectionDrafts = new Map();
  const reflectionFields = ["win", "worked", "improve"];

  function message(id, text = "") {
    $(id).textContent = text;
    $(id).hidden = !text;
  }

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const local = new Date(0);
    local.setFullYear(year, month - 1, day);
    local.setHours(12, 0, 0, 0);
    return year > 0 && local.getFullYear() === year && local.getMonth() === month - 1 && local.getDate() === day;
  }

  function validState(value) {
    if (!value || !Array.isArray(value.categories) || !Array.isArray(value.entries)) return false;
    const categories = [...builtInCategories, ...value.categories];
    return validReflections(value.reflections) && validHistory(value) && value.categories.every(item => typeof item === "string" && item.trim()) &&
      new Set(categories.map(item => item.trim().toLocaleLowerCase("ru"))).size === categories.length &&
      new Set(value.entries.map(item => item && item.id)).size === value.entries.length &&
      value.entries.every(item => item && typeof item.id === "string" && item.id &&
        ["habit", "task"].includes(item.type) && typeof item.name === "string" && item.name.trim() &&
        typeof item.description === "string" && categories.includes(item.category) &&
        ["daily", "weekly", "once"].includes(item.frequency) && Array.isArray(item.days) &&
        item.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
        (item.frequency !== "weekly" || item.days.length > 0) &&
        (item.frequency !== "once" || (item.type === "task" && typeof item.date === "string" && validDate(item.date))));
  }

  function validHistory(value) {
    if (value.days === undefined) return true;
    if (!value.days || typeof value.days !== "object" || Array.isArray(value.days)) return false;
    return Object.entries(value.days).every(([key, day]) => validDate(key) && day &&
      typeof day.notes === "string" && Array.isArray(day.entries) &&
      validState({ categories: value.categories, entries: day.entries }) &&
      Array.isArray(day.completed) && Array.isArray(day.priorities) && day.priorities.length <= 3 &&
      [day.completed, day.priorities].every(ids => new Set(ids).size === ids.length &&
        ids.every(id => typeof id === "string" && day.entries.some(entry => entry.id === id))) &&
      day.priorities.every(id => day.entries.some(entry => entry.id === id && entry.type === "task")));
  }

  function localDate(now = new Date()) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function dateObject(key) {
    const [year, month, day] = key.split("-").map(Number);
    const result = new Date(0);
    result.setFullYear(year, month - 1, day);
    result.setHours(12, 0, 0, 0);
    return result;
  }

  function shiftDate(key, offset) {
    const result = dateObject(key);
    result.setDate(result.getDate() + offset);
    return localDate(result);
  }

  function weekStart(key) {
    return shiftDate(key, -((dateObject(key).getDay() + 6) % 7));
  }

  function formatDate(key) {
    return dateObject(key).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
  }

  function validReflections(value) {
    return value === undefined || (value && typeof value === "object" && !Array.isArray(value) &&
      Object.entries(value).every(([key, fields]) => validDate(key) && weekStart(key) === key &&
        fields && ["win", "worked", "improve"].every(field => typeof fields[field] === "string")));
  }

  function progressFor(key) {
    if (key > activeDate) return { status: "future", total: 0, done: 0, percent: 0 };
    if (key !== activeDate && !state.days?.[key]) return { status: "unknown", total: 0, done: 0, percent: 0 };
    const day = dayState(key);
    const entries = scheduledEntries(key === activeDate ? state.entries : day.entries, key);
    const done = entries.filter(entry => day.completed.includes(entry.id)).length;
    return { status: entries.length ? "planned" : "empty", total: entries.length, done,
      percent: entries.length ? Math.round(done / entries.length * 100) : 0 };
  }

  function renderStatistics() {
    const today = progressFor(activeDate);
    $("statistics-today").textContent = `Сегодня · ${today.percent}% · Выполнено ${today.done} из ${today.total}` +
      (today.total ? "" : ". На сегодня ничего не запланировано");
    $("week-range").textContent = `${formatDate(selectedWeek)} — ${formatDate(shiftDate(selectedWeek, 6))}`;
    $("next-week").disabled = selectedWeek >= weekStart(activeDate);
    $("current-week").disabled = selectedWeek === weekStart(activeDate);
    $("previous-week").disabled = selectedWeek <= "0001-01-08";
    const chart = $("week-chart");
    chart.replaceChildren();
    let total = 0, done = 0, incomplete = false;
    for (let offset = 0; offset < 7; offset++) {
      const key = shiftDate(selectedWeek, offset);
      const progress = progressFor(key);
      total += progress.total;
      done += progress.done;
      incomplete ||= progress.status === "unknown";
      const row = element("li");
      const label = `${dayNames[dateObject(key).getDay()]} ${key.slice(8)}.${key.slice(5, 7)}`;
      const track = element("div", "chart-track");
      track.setAttribute("aria-hidden", "true");
      const fill = element("div", "chart-fill");
      fill.style.width = `${progress.percent}%`;
      track.append(fill);
      const detail = { future: "Ещё впереди", unknown: "Нет данных", empty: "Нет плана",
        planned: `Выполнено ${progress.done} из ${progress.total}` }[progress.status];
      row.append(element("span", "", label), track,
        element("span", "", progress.status === "planned" ? `${progress.percent}%` : "—"),
        element("span", "chart-detail", detail));
      chart.append(row);
    }
    $("week-summary").textContent = `Итог недели · ${total ? Math.round(done / total * 100) : 0}% · Выполнено ${done} из ${total}` +
      (!total ? ". Нет сохранённого плана за прошедшие дни и сегодня" : "") +
      (incomplete ? ". По сохранённым дням" : "");
    renderHabitCalendar();
  }

  function renderHabitCalendar() {
    const dates = Array.from({ length: 21 }, (_, index) => shiftDate(activeDate, index - 20));
    const habits = new Map();
    // Later snapshots and then the live list provide the latest available name.
    for (const key of dates) {
      for (const entry of dayState(key).entries) if (entry.type === "habit") habits.set(entry.id, entry);
    }
    for (const entry of state.entries) if (entry.type === "habit") habits.set(entry.id, entry);
    $("calendar-range").textContent = `${formatDate(dates[0])} — ${formatDate(activeDate)}`;
    $("calendar-empty").hidden = habits.size > 0;
    $("habit-calendar").hidden = habits.size === 0;
    $("calendar-help").hidden = habits.size === 0;
    const table = element("table", "habit-table");
    table.append(element("caption", "", "Ежедневные отметки привычек"));
    const head = element("thead");
    const headings = element("tr");
    const nameHeading = element("th", "", "Привычка");
    nameHeading.scope = "col";
    headings.append(nameHeading);
    for (const key of dates) {
      const heading = element("th", "", `${key.slice(8)}.${key.slice(5, 7)}`);
      heading.scope = "col";
      heading.setAttribute("aria-label", formatDate(key));
      headings.append(heading);
    }
    head.append(headings);
    const body = element("tbody");
    for (const [id, habit] of habits) {
      const row = element("tr");
      const heading = element("th", "", habit.name);
      heading.scope = "row";
      row.append(heading);
      for (const key of dates) {
        const day = dayState(key);
        const entries = key === activeDate ? scheduledEntries(state.entries, key) : scheduledEntries(day.entries, key);
        const planned = entries.some(entry => entry.id === id && entry.type === "habit");
        const status = key !== activeDate && !state.days?.[key] ? "unknown" :
          !planned ? "off" : day.completed.includes(id) ? "done" : "missed";
        const [symbol, label] = { unknown: ["?", "Нет данных"], off: ["—", "Не запланировано"],
          done: ["✓", "Выполнено"], missed: ["○", "Не отмечено"] }[status];
        const cell = element("td", `habit-${status}`, symbol);
        const description = `${habit.name}, ${formatDate(key)}: ${label}`;
        cell.setAttribute("aria-label", description);
        cell.title = description;
        row.append(cell);
      }
      body.append(row);
    }
    table.append(head, body);
    $("habit-calendar").replaceChildren(table);
  }

  function reflectionFor(key) {
    return reflectionDrafts.get(key) || state.reflections?.[key] || { win: "", worked: "", improve: "" };
  }

  function renderReflection() {
    const fields = reflectionFor(selectedWeek);
    for (const field of reflectionFields) {
      $("reflection-" + field).value = fields[field];
      $("reflection-" + field).readOnly = loadFailed;
    }
    renderReflectionStatus();
  }

  function renderReflectionStatus() {
    $("reflection-status").textContent = loadFailed ? "Сохранение недоступно." : reflectionDrafts.size ?
      "Есть несохранённый текст. Скопируйте его или повторите сохранение. До сохранения не закрывайте страницу." :
      "Рефлексия сохраняется автоматически.";
    $("retry-reflections").hidden = !reflectionDrafts.size || loadFailed;
    const earlier = [...reflectionDrafts].filter(([key]) => key !== selectedWeek);
    $("reflection-recovery").hidden = earlier.length === 0;
    $("reflection-recovery-text").value = earlier.map(([key, fields]) =>
      `Неделя с ${formatDate(key)}\nГлавная победа: ${fields.win}\nЧто получилось: ${fields.worked}\nЧто улучшить: ${fields.improve}`).join("\n\n");
  }

  function selectWeek(key) {
    if (key > weekStart(activeDate)) return;
    selectedWeek = key;
    renderStatistics();
    renderReflection();
  }

  $("previous-week").addEventListener("click", () => { ensureDay(); selectWeek(shiftDate(selectedWeek, -7)); });
  $("next-week").addEventListener("click", () => { ensureDay(); selectWeek(shiftDate(selectedWeek, 7)); });
  $("current-week").addEventListener("click", () => { ensureDay(); selectWeek(weekStart(activeDate)); });
  for (const field of reflectionFields) {
    const input = $("reflection-" + field);
    input.addEventListener("beforeinput", () => { ensureDay(); });
    input.addEventListener("input", event => {
      const inserted = event.data;
      const previousWeek = selectedWeek;
      ensureDay();
      if (selectedWeek !== previousWeek) {
        if (typeof inserted !== "string") return;
        input.value += inserted;
      }
      reflectionDrafts.set(selectedWeek, { ...reflectionFor(selectedWeek), [field]: input.value });
      persist(state);
    });
  }
  $("retry-reflections").addEventListener("click", () => { ensureDay(); persist(state); renderReflection(); });

  function scheduledEntries(entries, key) {
    const [year, month, day] = key.split("-").map(Number);
    const local = new Date(0);
    local.setFullYear(year, month - 1, day);
    local.setHours(12, 0, 0, 0);
    return entries.filter(entry => entry.frequency === "daily" ||
      (entry.frequency === "weekly" && entry.days.includes(local.getDay())) ||
      (entry.frequency === "once" && entry.date === key));
  }

  function dayState(key = activeDate, source = state) {
    return source.days?.[key] || { entries: [], completed: [], priorities: [], notes: "" };
  }

  // Only today's snapshot changes. Past snapshots stay independent of the live list.
  function withToday(source) {
    const key = localDate();
    const previous = dayState(key, source);
    const entries = scheduledEntries(source.entries, key).map(entry => ({ ...entry, days: [...entry.days] }));
    const day = {
      ...previous, entries,
      completed: previous.completed.filter(id => entries.some(entry => entry.id === id)),
      priorities: previous.priorities.filter(id => entries.some(entry => entry.id === id && entry.type === "task"))
    };
    const days = { ...source.days, [key]: day };
    for (const [draftDate, text] of noteDrafts) {
      days[draftDate] = { ...(days[draftDate] || dayState(draftDate, source)), notes: text };
    }
    const reflections = { ...source.reflections };
    for (const [key, fields] of reflectionDrafts) reflections[key] = { ...fields };
    return { ...source, days, reflections };
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (!validState(parsed)) throw new Error("Invalid saved data");
      state = parsed;
    }
  } catch {
    loadFailed = true;
    message("storage-error", "Не удалось прочитать данные браузера. Сохранение отключено, чтобы не потерять прежние записи. Проверьте доступ к хранилищу и обновите страницу.");
  }

  function persist(next) {
    if (loadFailed) return false;
    try {
      const saved = withToday(next);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      state = saved;
      noteDrafts.clear();
      reflectionDrafts.clear();
      message("storage-error");
      renderNoteStatus();
      renderReflectionStatus();
      return true;
    } catch {
      message("storage-error", "Не удалось сохранить изменения. Введённый текст оставлен на странице. Проверьте свободное место и доступ к хранилищу браузера и попробуйте снова.");
      renderNoteStatus();
      renderReflectionStatus();
      return false;
    }
  }

  function renderNoteStatus() {
    $("retry-notes").hidden = noteDrafts.size === 0 || loadFailed;
    $("notes-status").textContent = loadFailed ? "Сохранение недоступно." :
      noteDrafts.size ? "Есть несохранённые заметки. Скопируйте текст или повторите сохранение." : "Все изменения заметок сохранены.";
    const earlier = [...noteDrafts].filter(([key]) => key !== activeDate);
    $("notes-recovery").hidden = earlier.length === 0;
    $("notes-recovery-text").value = earlier.map(([key, text]) => `${key}\n${text}`).join("\n\n");
  }

  function renderToday(loadNotes = false) {
    const entries = scheduledEntries(state.entries, activeDate);
    const day = dayState();
    const done = entries.filter(entry => day.completed.includes(entry.id)).length;
    const percent = entries.length ? Math.round(done / entries.length * 100) : 0;
    $("today-date").textContent = new Date(`${activeDate}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    $("day-progress-text").textContent = `Выполнено ${done} из ${entries.length} · ${percent}%`;
    $("day-progress").value = percent;
    $("empty-day").hidden = entries.length > 0;
    $("today-list").replaceChildren();
    const ordered = [...entries.filter(entry => day.priorities.includes(entry.id)), ...entries.filter(entry => !day.priorities.includes(entry.id))];
    ordered.forEach(entry => {
      const completed = day.completed.includes(entry.id);
      const priority = day.priorities.includes(entry.id);
      const item = element("li", `entry${completed ? " is-complete" : ""}${priority ? " is-priority" : ""}`);
      const meta = element("div", "entry-meta");
      meta.append(element("span", "", entry.type === "habit" ? "Привычка" : "Задача"), element("span", "", entry.category));
      if (priority) meta.append(element("span", "", "Приоритет дня"));
      item.append(meta, element("h3", "", entry.name));
      if (entry.description) item.append(element("p", "entry-description", entry.description));
      const actions = element("div", "actions");
      const label = element("label", "completion");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = completed;
      checkbox.disabled = loadFailed;
      checkbox.dataset.entryId = entry.id;
      checkbox.dataset.dayAction = "completed";
      checkbox.setAttribute("aria-label", `Выполнено: ${entry.name}`);
      checkbox.addEventListener("change", () => changeDayEntry(entry.id, "completed"));
      label.append(checkbox, element("span", "", completed ? "Выполнено" : "Отметить"));
      actions.append(label);
      if (entry.type === "task") {
        const button = element("button", "secondary priority-button", priority ? "Снять приоритет" : "В приоритет");
        button.type = "button";
        button.disabled = loadFailed;
        button.dataset.entryId = entry.id;
        button.dataset.dayAction = "priorities";
        button.setAttribute("aria-pressed", String(priority));
        button.setAttribute("aria-label", `${priority ? "Снять приоритет" : "В приоритет"}: ${entry.name}`);
        button.addEventListener("click", () => changeDayEntry(entry.id, "priorities"));
        actions.append(button);
      }
      item.append(actions);
      $("today-list").append(item);
    });
    if (loadNotes) notes.value = noteDrafts.has(activeDate) ? noteDrafts.get(activeDate) : day.notes;
    notes.readOnly = loadFailed;
    renderNoteStatus();
    renderStatistics();
  }

  function changeDayEntry(id, field) {
    // A click on yesterday's still-visible row must not mark a different day.
    if (ensureDay()) return;
    const day = dayState();
    const entry = scheduledEntries(state.entries, activeDate).find(item => item.id === id);
    if (!entry || (field === "priorities" && entry.type !== "task")) return;
    const selected = day[field].includes(id);
    if (field === "priorities" && !selected && day.priorities.length >= 3) {
      message("day-message", "Можно выбрать до трёх задач дня");
      return;
    }
    const updated = { ...day, [field]: selected ? day[field].filter(value => value !== id) : [...day[field], id] };
    const saved = persist({ ...state, days: { ...state.days, [activeDate]: updated } });
    if (saved) message("day-message");
    renderToday();
    const control = [...$("today-list").querySelectorAll("[data-day-action]")].find(node => node.dataset.entryId === id && node.dataset.dayAction === field);
    if (control) control.focus();
  }

  function scheduleDayCheck() {
    clearTimeout(dayTimer);
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    dayTimer = setTimeout(() => { ensureDay(); scheduleDayCheck(); }, Math.max(1, midnight - now));
  }

  function ensureDay() {
    const key = localDate();
    if (key === activeDate) return false;
    const previousWeek = weekStart(activeDate);
    activeDate = key;
    if (weekStart(key) !== previousWeek || selectedWeek > weekStart(key)) selectedWeek = weekStart(key);
    if (!loadFailed) persist(state);
    renderToday(true);
    renderReflection();
    message("day-message", "Новый день. Ваш план обновлён.");
    scheduleDayCheck();
    return true;
  }

  notes.addEventListener("beforeinput", () => { ensureDay(); });
  notes.addEventListener("input", event => {
    // Fallback for input methods that do not send beforeinput after waking.
    const inserted = event.data;
    if (ensureDay()) {
      if (typeof inserted !== "string") return;
      notes.value += inserted;
    }
    noteDrafts.set(activeDate, notes.value);
    persist(state);
  });
  $("retry-notes").addEventListener("click", () => { ensureDay(); persist(state); renderToday(true); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { ensureDay(); scheduleDayCheck(); } });
  window.addEventListener("focus", () => { ensureDay(); scheduleDayCheck(); });
  window.addEventListener("pageshow", () => { ensureDay(); scheduleDayCheck(); });
  // Also catches a device clock/time zone change while the page is visible.
  setInterval(ensureDay, 30000);

  function renderCategories(selected = category.value || "Другое") {
    category.replaceChildren();
    [...builtInCategories, ...state.categories].forEach(label => category.add(new Option(label, label)));
    category.value = selected;
  }

  function updateSchedule() {
    frequency.querySelector('[value="once"]').disabled = type.value !== "task";
    if (type.value !== "task" && frequency.value === "once") frequency.value = "daily";
    $("weekdays").hidden = frequency.value !== "weekly";
    $("date-field").hidden = frequency.value !== "once";
    date.disabled = frequency.value !== "once";
    dayInputs.forEach(input => { input.disabled = frequency.value !== "weekly"; });
  }

  function resetForm() {
    form.reset();
    editingId = null;
    category.value = "Другое";
    $("form-title").textContent = "Новая запись";
    $("save-entry").textContent = "Добавить";
    $("cancel-edit").hidden = true;
    $("category-editor").hidden = true;
    $("category-toggle").setAttribute("aria-expanded", "false");
    message("category-error");
    message("form-error");
    updateSchedule();
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function scheduleText(entry) {
    if (entry.frequency === "daily") return "Ежедневно";
    if (entry.frequency === "weekly") return "По дням: " + [1, 2, 3, 4, 5, 6, 0].filter(day => entry.days.includes(day)).map(day => dayNames[day]).join(", ");
    const [year, month, day] = entry.date.split("-");
    return `Разовая задача · ${day}.${month}.${year}`;
  }

  function renderEntries() {
    ensureDay();
    renderToday();
    $("entry-list").replaceChildren();
    $("empty-list").hidden = state.entries.length > 0;
    $("entry-count").textContent = String(state.entries.length);
    state.entries.forEach(entry => {
      const item = element("li", "entry");
      const meta = element("div", "entry-meta");
      meta.append(element("span", "", entry.type === "habit" ? "Привычка" : "Задача"), element("span", "", entry.category));
      item.append(meta, element("h3", "", entry.name));
      if (entry.description) item.append(element("p", "entry-description", entry.description));
      item.append(element("p", "entry-schedule", scheduleText(entry)));
      const actions = element("div", "actions");
      for (const [label, action] of [["Изменить", () => edit(entry.id)], ["Удалить", () => requestDelete(entry.id)]]) {
        const button = element("button", "secondary", label);
        button.type = "button";
        button.setAttribute("aria-label", `${label}: ${entry.name}`);
        button.addEventListener("click", action);
        actions.append(button);
      }
      item.append(actions);
      $("entry-list").append(item);
    });
  }

  function edit(id) {
    const entry = state.entries.find(item => item.id === id);
    resetForm();
    editingId = id;
    type.value = entry.type;
    name.value = entry.name;
    description.value = entry.description;
    category.value = entry.category;
    frequency.value = entry.frequency;
    dayInputs.forEach(input => { input.checked = entry.days.includes(Number(input.value)); });
    date.value = entry.date || "";
    $("form-title").textContent = "Редактирование";
    $("save-entry").textContent = "Сохранить";
    $("cancel-edit").hidden = false;
    message("status");
    updateSchedule();
    name.focus();
    form.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function requestDelete(id) {
    deletingId = id;
    const entry = state.entries.find(item => item.id === id);
    $("delete-description").textContent = `«${entry.name}» будет удалено из списка.`;
    $("delete-dialog").showModal();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    ensureDay();
    message("form-error");
    message("status");
    const days = dayInputs.filter(input => input.checked).map(input => Number(input.value));
    if (!name.value.trim()) {
      message("form-error", "Введите название привычки или задачи.");
      name.focus();
      return;
    }
    if (frequency.value === "weekly" && !days.length) {
      message("form-error", "Выберите хотя бы один день недели.");
      dayInputs[0].focus();
      return;
    }
    if (frequency.value === "once" && !validDate(date.value)) {
      message("form-error", "Выберите корректную дату разовой задачи.");
      date.focus();
      return;
    }
    const previous = state.entries.find(item => item.id === editingId);
    const entry = {
      ...previous,
      id: editingId || `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      type: type.value, name: name.value.trim(), description: description.value.trim(), category: category.value,
      frequency: frequency.value, days: frequency.value === "weekly" ? days : [], date: frequency.value === "once" ? date.value : ""
    };
    const entries = editingId ? state.entries.map(item => item.id === editingId ? entry : item) : [...state.entries, entry];
    if (!persist({ ...state, entries })) return;
    const wasEditing = Boolean(editingId);
    renderEntries();
    resetForm();
    message("status", wasEditing ? "Изменения сохранены." : "Запись добавлена.");
  });

  $("category-toggle").addEventListener("click", () => {
    const open = $("category-editor").hidden;
    $("category-editor").hidden = !open;
    $("category-toggle").setAttribute("aria-expanded", String(open));
    if (open) $("category-name").focus();
  });

  function addCategory() {
    message("category-error");
    message("status");
    const label = $("category-name").value.trim();
    if (!label) {
      message("category-error", "Введите название категории.");
      $("category-name").focus();
      return;
    }
    const existing = [...builtInCategories, ...state.categories].find(item => item.toLocaleLowerCase("ru") === label.toLocaleLowerCase("ru"));
    if (existing) {
      category.value = existing;
      message("category-error", "Такая категория уже есть — она выбрана в списке.");
      return;
    }
    if (!persist({ ...state, categories: [...state.categories, label] })) return;
    renderCategories(label);
    $("category-name").value = "";
    $("category-editor").hidden = true;
    $("category-toggle").setAttribute("aria-expanded", "false");
    $("category-toggle").focus();
    message("status", "Категория добавлена.");
  }
  $("category-add").addEventListener("click", addCategory);
  $("category-name").addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); addCategory(); }
  });
  $("cancel-edit").addEventListener("click", () => { resetForm(); name.focus(); });
  type.addEventListener("change", updateSchedule);
  frequency.addEventListener("change", updateSchedule);
  $("cancel-delete").addEventListener("click", () => $("delete-dialog").close());
  $("delete-dialog").addEventListener("close", () => { deletingId = null; });
  $("confirm-delete").addEventListener("click", () => {
    ensureDay();
    const id = deletingId;
    message("status");
    const saved = persist({ ...state, entries: state.entries.filter(item => item.id !== id) });
    $("delete-dialog").close();
    if (!saved) return;
    if (editingId === id) resetForm();
    renderEntries();
    message("status", "Запись удалена.");
    $("list-title").setAttribute("tabindex", "-1");
    $("list-title").focus();
  });

  if (!loadFailed) persist(state);
  renderToday(true);
  renderReflection();
  scheduleDayCheck();
  renderCategories("Другое");
  renderEntries();
  updateSchedule();
  if (loadFailed) {
    $("save-entry").disabled = true;
    $("category-add").disabled = true;
  }
})();
