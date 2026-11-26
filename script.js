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
    return value.categories.every(item => typeof item === "string" && item.trim()) &&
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      state = next;
      message("storage-error");
      return true;
    } catch {
      message("storage-error", "Не удалось сохранить изменения. Введённые данные остались в форме. Проверьте свободное место и доступ к хранилищу браузера и попробуйте снова.");
      $("storage-error").scrollIntoView({ block: "nearest" });
      return false;
    }
  }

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

  renderCategories("Другое");
  renderEntries();
  updateSchedule();
  if (loadFailed) {
    $("save-entry").disabled = true;
    $("category-add").disabled = true;
  }
})();
