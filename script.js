"use strict";

(() => {
  const tips = [
    "Начните с одной небольшой привычки.",
    "Выберите одну главную задачу на сегодня.",
    "Делайте короткие перерывы между делами.",
    "Уделите несколько минут чтению.",
    "Вечером отметьте, чему научились за день.",
    "Даже маленький шаг приближает тебя к цели."
  ];
  let tipIndex = 0;
  const STORAGE_KEY = "my-day.entries.v1";
  const builtInCategories = ["Здоровье", "Спорт", "Питание", "Работа и бизнес", "Обучение", "Саморазвитие", "Семья", "Дом", "Финансы", "Духовное развитие", "Отдых", "Другое"];
  const dayNames = { 1: "Пн", 2: "Вт", 3: "Ср", 4: "Чт", 5: "Пт", 6: "Сб", 0: "Вс" };
  const $ = id => document.getElementById(id);
  const form = $("entry-form");
  const type = $("entry-type");
  const tracking = $("entry-tracking");
  const quantityTarget = $("quantity-target");
  const quantityUnit = $("quantity-unit");
  const quantityStep = $("quantity-step");
  const name = $("entry-name");
  const entryFieldErrors = new Map([
    [name, $("entry-name-error")],
    [quantityTarget, $("quantity-target-error")],
    [quantityUnit, $("quantity-unit-error")],
    [quantityStep, $("quantity-step-error")]
  ]);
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
  const quantityDrafts = new Map();
  const notes = $("day-notes");
  let selectedWeek = weekStart(activeDate);
  const reflectionDrafts = new Map();
  const reflectionFields = ["win", "worked", "improve"];
  const APPEARANCE_KEY = "my-day.appearance.v2";
  let appearance = { version: 2, name: "", moods: {}, started: {}, theme: "system", photo: "", categoryStyles: {} };
  let appearanceFailed = false;
  let searchQuery = "";
  let showAllGoals = false;
  let calendarMonth = activeDate.slice(0, 7) + "-01";
  const colorNames = ["sage", "olive", "jade", "sand", "rose", "sky", "lavender", "peach", "mint", "teal", "clay", "plum"];
  const iconNames = ["leaf", "book", "sun", "home", "heart", "drop", "briefcase", "star", "dumbbell", "music", "palette", "apple", "moon", "wallet", "chat", "target"];
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const lastGraphValues = new Map();
  const graphAnimations = new Set();
  const backupStore = window.myDayBackup;
  let pendingImport = null;
  let importRequest = 0;
  let moodAnchor = activeDate;
  let moodPeriod = "week";
  let draftPhoto = "";
  let photoRequest = 0;
  let photoLoading = false;
  const storageSnapshots = new Map();
  let storageConflict = false;
  const conflictMessage = "Данные изменены в другой вкладке. Изменения в этой вкладке не сохранены. Скопируйте введённый текст, обновите страницу (F5) и повторите действие.";

  function storageIsCurrent() {
    // Check at the write boundary too: storage/focus events may arrive after a click.
    if (localStorage.getItem("my-day.backup.pending.v1") !== null ||
      [...storageSnapshots].some(([key, raw]) => localStorage.getItem(key) !== raw)) storageConflict = true;
    if (storageConflict) {
      for (const id of ["storage-error", "form-storage-error", "profile-error"]) message(id, conflictMessage);
      return false;
    }
    return true;
  }

  function checkOtherTabs() {
    try { storageIsCurrent(); }
    catch { message("storage-error", "Не удалось проверить сохранённые данные. Проверьте доступ к хранилищу и обновите страницу."); }
  }

  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    storageSnapshots.set(APPEARANCE_KEY, raw);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      const record = value => value && typeof value === "object" && !Array.isArray(value);
      if (!record(parsed) || parsed.version !== 2 ||
        (parsed.name !== undefined && typeof parsed.name !== "string") ||
        (parsed.categoryStyles !== undefined && !record(parsed.categoryStyles)) ||
        (parsed.moods !== undefined && (!record(parsed.moods) || !Object.entries(parsed.moods).every(([key, mood]) => validDate(key) && Number.isInteger(mood) && mood >= 0 && mood <= 4))) ||
        (parsed.started !== undefined && (!record(parsed.started) || !Object.entries(parsed.started).every(([key, ids]) => validDate(key) && Array.isArray(ids) && ids.every(id => typeof id === "string"))))) throw new Error("Invalid appearance data");
      appearance = { ...appearance, ...parsed };
      if (!["light", "dark", "system"].includes(appearance.theme)) appearance.theme = "system";
      if (!validPhoto(appearance.photo)) appearance.photo = "";
    }
  } catch {
    appearanceFailed = true;
    message("appearance-error", "Не удалось прочитать настройки оформления. Они не будут перезаписаны. Основные записи доступны.");
  }
  if (backupStore.recoveryError) {
    loadFailed = true;
    appearanceFailed = true;
    message("storage-error", backupStore.recoveryError);
    message("appearance-error", backupStore.recoveryError);
  }

  function graphValue(fill, property, percent, key) {
    const before = lastGraphValues.get(key);
    fill.style.setProperty("--value", percent + "%");
    if (!reducedMotion.matches && before !== undefined && before !== percent && typeof fill.animate === "function") {
      const animation = fill.animate([{ [property]: before + "%" }, { [property]: percent + "%" }], { duration: 650, easing: "cubic-bezier(.22,.61,.36,1)" });
      graphAnimations.add(animation);
      animation.onfinish = animation.oncancel = () => graphAnimations.delete(animation);
    }
    lastGraphValues.set(key, percent);
  }

  function validAppearance(value) {
    const record = item => item && typeof item === "object" && !Array.isArray(item);
    return Boolean(record(value) && value.version === 2 &&
      (value.name === undefined || typeof value.name === "string") &&
      (value.theme === undefined || ["light", "dark", "system"].includes(value.theme)) &&
      (value.photo === undefined || validPhoto(value.photo)) &&
      (value.moods === undefined || (record(value.moods) && Object.entries(value.moods).every(([date, mood]) => validDate(date) && Number.isInteger(mood) && mood >= 0 && mood <= 4))) &&
      (value.started === undefined || (record(value.started) && Object.entries(value.started).every(([date, ids]) => validDate(date) && Array.isArray(ids) && new Set(ids).size === ids.length && ids.every(id => typeof id === "string" && id)))) &&
      (value.categoryStyles === undefined || (record(value.categoryStyles) && Object.values(value.categoryStyles).every(style => record(style) && typeof style.color === "string" && typeof style.icon === "string"))));
  }

  function backupError(text) {
    $("backup-panel").open = true;
    message("backup-error", text);
    message("import-error", text);
  }

  function prepareBackup() {
    ensureDay();
    if (loadFailed || appearanceFailed || backupStore.recoveryError) throw Error("Сначала восстановите доступ к сохранённым данным. Замена и экспорт пока недоступны.");
    if (!persist(state)) throw Error(storageConflict ? conflictMessage : "Не удалось сохранить текущие изменения. Сохраните или скопируйте заметки и повторите попытку.");
    return backupStore.snapshot();
  }

  function stageImport(raw, restore = false) {
    // Reuse the full validator for both downloaded JSON and the recovery point.
    window.MyDayBackup.stringify(raw, validState, validAppearance);
    pendingImport = raw;
    const main = raw.entries === null ? { entries: [] } : JSON.parse(raw.entries);
    $("import-title").textContent = restore ? "Восстановить прежние данные?" : "Заменить данные?";
    $("import-description").textContent = `В копии записей: ${main.entries.length}; дней истории: ${Object.keys(main.days || {}).length}. Будут заменены также настройки, фото и настроение.`;
    message("import-error");
    $("import-dialog").showModal();
  }

  function refreshBackupControls() {
    $("export-backup").disabled = loadFailed || appearanceFailed;
    $("import-backup").disabled = loadFailed || appearanceFailed;
    if (backupStore.recoveryError) { $("restore-backup").disabled = true; backupError(backupStore.recoveryError); return; }
    try { $("restore-backup").disabled = loadFailed || appearanceFailed || !backupStore.previous(); }
    catch (error) { $("restore-backup").disabled = true; backupError(error.message); }
  }

  function installBackupHandlers() {
    $("export-backup").addEventListener("click", () => {
      try {
        const text = window.MyDayBackup.stringify(prepareBackup(), validState, validAppearance);
        const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `my-day-${activeDate}.json`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        message("backup-error");
        $("backup-status").textContent = "Файл подготовлен для скачивания. Сохраните его на устройстве.";
      } catch (error) { backupError(error.message || "Не удалось подготовить резервную копию."); }
    });
    $("import-backup").addEventListener("change", async () => {
      const file = $("import-backup").files[0];
      if (!file) return;
      const request = ++importRequest;
      try {
        if (!file.size || file.size > 10 * 1024 * 1024) throw Error("Выберите JSON размером до 10 МиБ.");
        const raw = window.MyDayBackup.parse(await file.text(), validState, validAppearance);
        if (request !== importRequest) return;
        if (loadFailed || appearanceFailed) throw Error("Хранилище недоступно. Данные не заменены.");
        stageImport(raw);
        message("backup-error");
      } catch (error) { if (request === importRequest) backupError(error.message || "Не удалось проверить файл."); }
      finally { if (request === importRequest) $("import-backup").value = ""; }
    });
    $("restore-backup").addEventListener("click", () => {
      importRequest++;
      try {
        const previous = backupStore.previous();
        if (!previous) throw Error("Предыдущая копия ещё не создана.");
        stageImport(previous, true);
      } catch (error) { backupError(error.message); }
    });
    $("cancel-import").addEventListener("click", () => $("import-dialog").close());
    $("import-dialog").addEventListener("close", () => { pendingImport = null; importRequest++; });
    $("confirm-import").addEventListener("click", () => {
      if (!pendingImport) return;
      try {
        prepareBackup();
        // Revalidate just before mutation; previous snapshot is taken at confirmation.
        window.MyDayBackup.stringify(pendingImport, validState, validAppearance);
        const result = backupStore.replace(pendingImport);
        if (!result.ok) {
          if (result.recoveryPending) { loadFailed = true; appearanceFailed = true; }
          throw Error(result.error);
        }
        pendingImport = null;
        $("backup-status").textContent = "Данные заменены. Применяем изменения…";
        location.reload();
      } catch (error) {
        backupError(error.message || "Не удалось заменить данные.");
        if (backupStore.recoveryError) {
          message("storage-error", backupStore.recoveryError);
          message("appearance-error", backupStore.recoveryError);
          renderToday();
          applyTheme();
        }
        refreshBackupControls();
      }
    });
    refreshBackupControls();
  }

  function applyTheme() {
    const dark = appearance.theme === "dark" || (appearance.theme === "system" && systemTheme.matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $("theme-select").value = appearance.theme;
    $("theme-select").disabled = appearanceFailed;
  }

  function validPhoto(value) {
    return value === "" || (typeof value === "string" && value.length <= 200 * 1024 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
  }

  function photoFileError(file) {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Выберите JPEG, PNG или WebP.";
    if (!file.size || file.size > 5 * 1024 * 1024) return "Размер фотографии должен быть от 1 байта до 5 МиБ.";
    return "";
  }

  async function normalizePhoto(file) {
    const error = photoFileError(file);
    if (error) throw Error(error);
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
    const png = [137,80,78,71,13,10,26,10].every((byte, index) => header[index] === byte);
    const webp = String.fromCharCode(...header.slice(0,4)) === "RIFF" && String.fromCharCode(...header.slice(8,12)) === "WEBP";
    if (!({ "image/jpeg": jpeg, "image/png": png, "image/webp": webp }[file.type])) throw Error("Файл не соответствует формату изображения.");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("Не удалось прочитать фотографию."));
      reader.readAsDataURL(file);
    });
    const image = await new Promise((resolve, reject) => {
      const photo = new Image();
      photo.onload = () => resolve(photo);
      photo.onerror = () => reject(Error("Не удалось открыть изображение. Выберите другой файл."));
      photo.src = data;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw Error("В изображении нет доступных пикселей.");
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Обработка фотографии недоступна в этом браузере.");
    context.fillStyle = "#f4f3ea";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 256, 256);
    const result = canvas.toDataURL("image/jpeg", .85);
    if (!validPhoto(result)) throw Error("Не удалось уменьшить фотографию. Выберите другой файл.");
    return result;
  }

  function previewPhoto() {
    $("photo-preview").hidden = !draftPhoto;
    $("photo-preview").src = draftPhoto;
    $("remove-photo").disabled = !draftPhoto && !photoLoading;
    $("save-profile").disabled = photoLoading || appearanceFailed;
    $("photo-status").textContent = photoLoading ? "Подготавливаем фотографию…" : "";
  }

  function categoryStyle(label) {
    const fallbackIcon = ["Обучение", "Саморазвитие"].includes(label) ? "book" : label === "Работа и бизнес" ? "briefcase" : "leaf";
    const saved = Object.hasOwn(appearance.categoryStyles, label) ? appearance.categoryStyles[label] : null;
    return { color: colorNames.includes(saved?.color) ? saved.color : "sage", icon: iconNames.includes(saved?.icon) ? saved.icon : fallbackIcon };
  }

  function previewCategoryStyle() {
    const preview = $("category-preview");
    preview.replaceChildren();
    const badge = element("span", "category-icon size-8 inline-grid place-items-center bg-surface-variant text-primary rounded-full shrink-0 [&_.icon]:size-4! data-[color=sage]:bg-category-sage data-[color=sage]:text-on-category-sage data-[color=olive]:bg-category-olive data-[color=olive]:text-on-category-olive data-[color=jade]:bg-category-jade data-[color=jade]:text-on-category-jade data-[color=sand]:bg-category-sand data-[color=sand]:text-on-category-sand data-[color=rose]:bg-category-rose data-[color=rose]:text-on-category-rose data-[color=sky]:bg-category-sky data-[color=sky]:text-on-category-sky data-[color=lavender]:bg-category-lavender data-[color=lavender]:text-on-category-lavender data-[color=peach]:bg-category-peach data-[color=peach]:text-on-category-peach data-[color=mint]:bg-category-mint data-[color=mint]:text-on-category-mint data-[color=teal]:bg-category-teal data-[color=teal]:text-on-category-teal data-[color=clay]:bg-category-clay data-[color=clay]:text-on-category-clay data-[color=plum]:bg-category-plum data-[color=plum]:text-on-category-plum");
    badge.dataset.color = $("category-color").value;
    badge.append(svgIcon($("category-icon").value));
    preview.append(badge, element("span", "", category.value || "Категория"));
  }

  function resetCategoryStyle() {
    const style = categoryStyle(category.value);
    $("category-color").value = style.color;
    $("category-icon").value = style.icon;
    $("category-color").disabled = appearanceFailed;
    $("category-icon").disabled = appearanceFailed;
    $("apply-category-style").disabled = appearanceFailed;
    message("category-style-error");
    previewCategoryStyle();
  }

  function saveAppearance(next) {
    if (appearanceFailed) return false;
    try {
      if (!storageIsCurrent()) return false;
      const raw = JSON.stringify(next);
      localStorage.setItem(APPEARANCE_KEY, raw);
      storageSnapshots.set(APPEARANCE_KEY, raw);
      appearance = next;
      message("appearance-error");
      message("profile-error");
      return true;
    } catch {
      message("appearance-error", "Не удалось сохранить настройку. Проверьте доступ к хранилищу и попробуйте снова.");
      message("profile-error", "Не удалось сохранить настройки. Прежние значения сохранены, попробуйте снова.");
      return false;
    }
  }

  function matchesSearch(entry) {
    return !searchQuery || [entry.name, entry.description, entry.category].some(text => text.toLocaleLowerCase("ru").includes(searchQuery));
  }

  function svgIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  function categoryIcon(entry) {
    const icon = element("span", "category-icon size-8 inline-grid place-items-center bg-surface-variant text-primary rounded-full shrink-0 [&_.icon]:size-4! data-[color=sage]:bg-category-sage data-[color=sage]:text-on-category-sage data-[color=olive]:bg-category-olive data-[color=olive]:text-on-category-olive data-[color=jade]:bg-category-jade data-[color=jade]:text-on-category-jade data-[color=sand]:bg-category-sand data-[color=sand]:text-on-category-sand data-[color=rose]:bg-category-rose data-[color=rose]:text-on-category-rose data-[color=sky]:bg-category-sky data-[color=sky]:text-on-category-sky data-[color=lavender]:bg-category-lavender data-[color=lavender]:text-on-category-lavender data-[color=peach]:bg-category-peach data-[color=peach]:text-on-category-peach data-[color=mint]:bg-category-mint data-[color=mint]:text-on-category-mint data-[color=teal]:bg-category-teal data-[color=teal]:text-on-category-teal data-[color=clay]:bg-category-clay data-[color=clay]:text-on-category-clay data-[color=plum]:bg-category-plum data-[color=plum]:text-on-category-plum");
    const style = categoryStyle(entry.category);
    icon.dataset.color = style.color;
    icon.append(svgIcon(style.icon));
    return icon;
  }

  function renderDashboard() {
    const habits = scheduledEntries(state.entries, activeDate).filter(entry => entry.type === "habit");
    const completed = dayState().completed;
    const done = habits.filter(entry => completed.includes(entry.id)).length;
    const started = habits.filter(entry => !completed.includes(entry.id) && (entry.quantityGoal ?
      (dayState().quantities?.[entry.id] ?? 0) > 0 : (appearance.started[activeDate] || []).includes(entry.id))).length;
    $("metric-done").textContent = done;
    $("metric-started").textContent = started;
    $("metric-waiting").textContent = habits.length - done - started;
    const today = progressFor(activeDate);
    $("ring-percent").textContent = today.percent + "%";
    $("mobile-percent").textContent = today.percent + "%";
    $("mobile-progress-detail").textContent = `Выполнено ${today.done} из ${today.total}`;
    $("ring-fill").style.strokeDashoffset = 100 - today.percent;
    $("day-progress-text").textContent = today.total ? `Выполнено ${today.done} из ${today.total}` : "На сегодня ничего не запланировано";
    const groups = new Map();
    habits.forEach(entry => {
      const group = groups.get(entry.category) || { total: 0, done: 0, entry };
      group.total++;
      if (completed.includes(entry.id)) group.done++;
      groups.set(entry.category, group);
    });
    $("goal-list").replaceChildren();
    [...groups].slice(0, showAllGoals ? groups.size : 3).forEach(([category, group]) => {
      const row = element("div", "goal-row grid grid-cols-[32px_minmax(0,1fr)] gap-2 mb-4");
      const content = element("div");
      const track = element("div", "goal-track h-2 rounded-small bg-surface-variant overflow-hidden [&>span]:block [&>span]:h-full [&>span]:rounded-small [&>span]:bg-primary [&>span]:w-(--value) [&>span]:transition-[width] [&>span]:duration-500");
      const fill = element("span");
      const percent = Math.round(group.done / group.total * 100);
      graphValue(fill, "width", percent, `goal:${activeDate}:${category}`);
      track.setAttribute("aria-hidden", "true");
      track.append(fill);
      content.append(element("p", "goal-label text-caption wrap-anywhere mt-0 mb-2 font-medium mt-0", category), track, element("div", "goal-detail text-caption text-on-surface-variant mt-2 text-right", `${group.done} из ${group.total} · ${percent}%`));
      row.append(categoryIcon(group.entry), content);
      $("goal-list").append(row);
    });
    if (!groups.size) $("goal-list").append(element("p", "empty p-4 border border-dashed border-outline rounded-control text-caption text-center text-on-surface-variant mb-2 mt-0", "Добавьте привычку — здесь появятся ваши цели и маленькие победы."));
    $("all-goals").hidden = groups.size <= 3;
    $("all-goals").textContent = showAllGoals ? "Свернуть" : "Все цели";
    const ratio = habits.length ? done / habits.length : 0;
    const plant = $("progress-plant");
    $("plant-art").style.setProperty("--growth", .42 + ratio * .58);
    $("plant-art").style.setProperty("--leaf-saturation", .18 + ratio * .82);
    plant.querySelectorAll(".plant-leaf").forEach((leaf, index) => {
      leaf.style.setProperty("--leaf-scale", Math.max(.08, Math.min(1, (ratio - index * .09) / (1 - index * .09))));
      leaf.style.setProperty("--leaf-opacity", .3 + ratio * .7);
    });
    plant.classList.toggle("is-grown", habits.length > 0 && done === habits.length);
    plant.querySelector(".plant-halo").style.opacity = habits.length > 0 && done === habits.length ? "1" : "0";
    $("plant-caption").textContent = `Привычки: ${done} из ${habits.length} · ${Math.round(ratio * 100)}%`;
    $("plant-fill").style.width = ratio * 100 + "%";
    $("plant-message").textContent = !habits.length ? "Добавьте привычку — начнём расти" : ratio === 1 ? "Сегодня всё расцвело. Спасибо за заботу!" : "Каждый шаг даёт рост";
    $("dialog-plant-caption").textContent = $("plant-caption").textContent;
    $("dialog-plant-message").textContent = $("plant-message").textContent;
    $("open-plant").setAttribute("aria-label", `Общий план ${today.percent}%. Растение: ${done} из ${habits.length} привычек. Открыть растение`);
    plant.setAttribute("aria-label", $("plant-caption").textContent);
    renderProfile();
    renderMonth();
  }

  // Показывает приветствие по местному часу и случайный совет до обновления страницы или смены дня.
  function showGreeting() {
    const hour = new Date().getHours();
    let greeting;
    if (hour < 12) {
      greeting = "Доброе утро";
    } else if (hour < 18) {
      greeting = "Добрый день";
    } else {
      greeting = "Добрый вечер";
    }
    if (appearance.name) {
      greeting += ", " + appearance.name;
    }
    $("greeting").textContent = greeting + "!";

    const tip = $("daily-tip");
    if (tip.dataset.date !== activeDate) {
      tipIndex = Math.floor(Math.random() * tips.length);
      tip.textContent = "Совет дня: " + tips[tipIndex];
      tip.dataset.date = activeDate;
    }
  }

  // Показывает следующий совет, после последнего возвращается к первому.
  function showNextTip() {
    tipIndex += 1;
    if (tipIndex >= tips.length) {
      tipIndex = 0;
    }
    $("daily-tip").textContent = "Совет дня: " + tips[tipIndex];
  }

  function renderProfile() {
    showGreeting();
    $("profile-name").textContent = appearance.name || "Ваш день";
    $("profile-photo").hidden = !appearance.photo;
    $("profile-photo").src = appearance.photo;
    $("profile-avatar").classList.toggle("has-photo", Boolean(appearance.photo));
    $("edit-profile").textContent = appearance.name ? "Изменить имя" : "Как к вам обращаться?";
    $("edit-profile").disabled = appearanceFailed;
    const mood = appearance.moods[activeDate];
    const labels = ["Тяжело", "Грустно", "Спокойно", "Хорошо", "Отлично"];
    $("mood-label").textContent = mood === undefined ? "Прислушайтесь к себе" : labels[mood];
    document.querySelectorAll("[data-mood]").forEach(button => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.mood) === mood));
      button.disabled = appearanceFailed;
    });
    $("clear-mood").hidden = mood === undefined;
    $("clear-mood").disabled = appearanceFailed;
    const quotes = ["Каждый шаг имеет значение.", "Можно продолжить в своём ритме.", "Небольшие действия помогают двигаться вперёд.", "Найдите немного времени для того, что важно вам.", "Сегодня можно начать с малого.", "Забота о себе складывается из простых действий.", "Дайте себе время вырасти.", "Пусть в сегодняшнем дне будет место для отдыха.", "Выберите один посильный шаг.", "Ваш собственный ритм имеет значение.", "Тёплое отношение к себе помогает продолжать.", "Новый день — возможность попробовать снова.", "Даже тихий прогресс остаётся прогрессом.", "Заметьте то, что уже получилось."];
    // UTC is used only to number an already determined local calendar date.
    const dayNumber = Math.floor(Date.UTC(...activeDate.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 86400000);
    $("daily-quote").textContent = quotes[dayNumber % quotes.length];
    let key = activeDate;
    const todaysHabits = scheduledEntries(state.entries, key).filter(entry => entry.type === "habit");
    if (!todaysHabits.length || !todaysHabits.every(entry => dayState().completed.includes(entry.id))) key = shiftDate(key, -1);
    let streak = 0, unknown = false;
    while (validDate(key)) {
      const day = state.days?.[key];
      if (!day) { unknown = true; break; }
      const habits = (key === activeDate ? scheduledEntries(state.entries, key) : scheduledEntries(day.entries, key)).filter(entry => entry.type === "habit");
      if (habits.length && !habits.every(entry => day.completed.includes(entry.id))) break;
      if (habits.length) streak++;
      if (key === "0001-01-01") break;
      key = shiftDate(key, -1);
    }
    const suffix = streak % 10 === 1 && streak % 100 !== 11 ? "день" : streak % 10 >= 2 && streak % 10 <= 4 && (streak % 100 < 12 || streak % 100 > 14) ? "дня" : "дней";
    $("streak-count").textContent = streak + " " + suffix;
    $("streak-note").textContent = unknown ? "По сохранённым дням" : "В вашем собственном ритме";
    renderMoodHistory();
  }

  function moodDates(period = moodPeriod, anchor = moodAnchor) {
    const first = period === "week" ? weekStart(anchor) : anchor.slice(0, 8) + "01";
    const next = dateObject(first);
    if (period === "week") next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    const dates = [];
    for (let key = first; key < localDate(next); key = shiftDate(key, 1)) dates.push(key);
    return dates;
  }

  function renderMoodHistory() {
    const dates = moodDates();
    const current = moodDates(moodPeriod, activeDate)[0];
    $("mood-range").textContent = `${formatDate(dates[0])} — ${formatDate(dates[dates.length - 1])}`;
    $("mood-next").disabled = dates[0] >= current;
    $("mood-current").disabled = dates[0] === current;
    $("mood-previous").disabled = dates[0] <= "0001-01-08";
    const grid = $("mood-history-grid");
    grid.replaceChildren();
    grid.dataset.period = moodPeriod;
    const labels = ["Тяжело", "Грустно", "Спокойно", "Хорошо", "Отлично"];
    for (let blank = 0; moodPeriod === "month" && blank < (dateObject(dates[0]).getDay() + 6) % 7; blank++) {
      const cell = element("li", "mood-spacer");
      cell.setAttribute("aria-hidden", "true");
      grid.append(cell);
    }
    dates.forEach(date => {
      const mood = date > activeDate ? undefined : appearance.moods[date];
      const status = date > activeDate ? "Ещё впереди" : mood === undefined ? "Нет записи" : labels[mood];
      const cell = element("li", mood === undefined ? "mood-day is-empty flex items-center flex-col gap-2 min-h-12" : "mood-day flex items-center flex-col gap-2 min-h-12");
      cell.append(element("span", "mood-date text-caption text-on-surface-variant", date.slice(8)));
      if (mood === undefined) cell.append(element("span", "mood-missing text-on-surface-variant", date > activeDate ? "·" : "—"));
      else { const icon = svgIcon("mood-" + mood); icon.classList.add("mood-history-face"); cell.append(icon); }
      cell.setAttribute("aria-label", formatDate(date) + ": " + status);
      cell.title = formatDate(date) + ": " + status;
      cell.dataset.date = date;
      grid.append(cell);
    });
  }

  function renderMonth() {
    const first = dateObject(calendarMonth);
    $("month-title").textContent = first.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
    const next = dateObject(calendarMonth);
    next.setMonth(next.getMonth() + 1);
    next.setDate(0);
    const grid = $("month-grid");
    grid.replaceChildren();
    ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].forEach(text => grid.append(element("span", "month-weekday text-on-surface-variant text-caption", text)));
    for (let blank = 0; blank < (first.getDay() + 6) % 7; blank++) grid.append(element("span"));
    for (let day = 1; day <= next.getDate(); day++) {
      const key = calendarMonth.slice(0, 8) + String(day).padStart(2, "0");
      const cell = element("span", key === activeDate ? "month-today bg-primary text-on-primary" : key > activeDate ? "month-future text-on-surface-variant" : state.days?.[key] ? "month-known ring-1 ring-inset ring-outline" : "", String(day));
      cell.dataset.date = key;
      const progress = progressFor(key);
      if (key <= activeDate && progress.status === "planned") {
        cell.dataset.productivity = progress.done === progress.total ? "full" : progress.percent === 0 ? "zero" : progress.percent < 50 ? "low" : "medium";
      } else cell.dataset.productivity = progress.status;
      const detail = { unknown: "Нет данных", future: "Ещё впереди", empty: "Нет плана", planned: `${progress.percent}% · выполнено ${progress.done} из ${progress.total}` }[progress.status];
      cell.title = formatDate(key) + ": " + detail;
      cell.setAttribute("aria-label", cell.title);
      grid.append(cell);
    }
    $("month-previous").disabled = calendarMonth <= "0001-01-01";
    $("month-next").disabled = calendarMonth >= "9999-12-01";
  }

  function openEntry(task = false) {
    resetForm();
    if (task) { type.value = "task"; updateSchedule(); }
    $("entry-dialog").showModal();
    name.focus();
  }

  function renderTodayEntry(entry, day) {
    const completed = day.completed.includes(entry.id);
    const priority = day.priorities.includes(entry.id);
    const item = element("li", `entry [&_h3]:leading-snug [&.is-complete_h3]:line-through [&.is-complete_h3]:decoration-outline [&.is-priority]:border-l-4! [&.is-priority]:border-l-primary!${completed ? " is-complete" : ""}${priority ? " is-priority" : ""}`);
    const content = element("div", "today-content min-w-0 wrap-anywhere [&>h3]:m-0! [&>h3]:text-body! [&>h3]:font-medium! [&>.hint]:mt-2 [&>.hint]:mb-0 [&_details_p]:text-on-surface-variant [&_details_p]:whitespace-pre-wrap [&_details]:text-caption [&_details]:mt-2 [&_summary]:flex [&_summary]:items-center");
    const actions = element("div", "today-controls flex items-center justify-end");
    content.append(element("h3", "mt-0 mb-2 text-body font-semibold", entry.name), element("p", "hint mt-0 text-caption text-on-surface-variant font-normal", entry.category + (priority ? " · Приоритет дня" : "")));
    if (entry.description) {
      const details = element("details");
      details.append(element("summary", "min-h-11 content-center cursor-pointer text-body font-semibold text-on-surface focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4", "Подробнее"), element("p", "mt-0", entry.description));
      content.append(details);
    }
    if (entry.quantityGoal) content.append(renderQuantity(entry, day));
    if (entry.type === "habit" && !entry.quantityGoal && !completed) {
      const started = (appearance.started[activeDate] || []).includes(entry.id);
      const start = element("button", `font-sans start-button grid place-items-center p-0! size-11 rounded-full! bg-transparent text-primary [&_.icon]:size-4! [&.is-started]:bg-secondary-container [&.is-started]:text-on-secondary-container [&.is-started]:ring-1 [&.is-started]:ring-outline${started ? " is-started" : ""} min-w-11 min-h-11 border border-solid border-transparent rounded-control px-4 py-2 font-semibold cursor-pointer transition-colors hover:brightness-95 active:brightness-90 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-outline disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4`);
      start.append(svgIcon("clock"));
      start.title = started ? "В процессе · Отложить" : "Начать";
      start.type = "button";
      start.disabled = appearanceFailed || loadFailed;
      start.dataset.dayAction = "started";
      start.dataset.entryId = entry.id;
      start.setAttribute("aria-label", `${started ? "Отложить" : "Начать"}: ${entry.name}`);
      start.addEventListener("click", () => {
        if (ensureDay()) return;
        const ids = appearance.started[activeDate] || [];
        const next = ids.includes(entry.id) ? ids.filter(id => id !== entry.id) : [...ids, entry.id];
        if (saveAppearance({ ...appearance, started: { ...appearance.started, [activeDate]: next } })) renderToday();
        const focus = [...$("today-list").querySelectorAll('[data-day-action="started"]')].find(button => button.dataset.entryId === entry.id);
        focus?.focus();
      });
      actions.append(start);
    }
    const label = element("label", "completion inline-flex items-center justify-center min-h-11 min-w-11 gap-2 cursor-pointer");
    const checkbox = element("input", "font-sans size-11 shrink-0 m-0 accent-primary cursor-pointer focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4");
    checkbox.type = "checkbox";
    checkbox.checked = completed;
    checkbox.disabled = loadFailed || Boolean(entry.quantityGoal);
    if (entry.quantityGoal) checkbox.title = "Выполнение определяется количеством";
    checkbox.dataset.entryId = entry.id;
    checkbox.dataset.dayAction = "completed";
    checkbox.setAttribute("aria-label", `Выполнено: ${entry.name}`);
    checkbox.addEventListener("change", () => changeDayEntry(entry.id, "completed"));
    label.append(checkbox);
    if (!entry.quantityGoal) actions.append(label);
    if (entry.type === "task") {
      const button = element("button", "font-sans secondary priority-button min-w-11 min-h-11 border border-solid border-transparent rounded-control px-4 py-2 font-semibold cursor-pointer transition-colors hover:brightness-95 active:brightness-90 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-outline disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4 bg-surface-variant text-primary border-outline-variant text-caption aria-pressed:bg-primary-container aria-pressed:text-on-primary-container aria-pressed:border-primary aria-pressed:underline", priority ? "Снять приоритет" : "В приоритет");
      button.type = "button";
      button.disabled = loadFailed;
      button.dataset.entryId = entry.id;
      button.dataset.dayAction = "priorities";
      button.setAttribute("aria-pressed", String(priority));
      button.setAttribute("aria-label", `${priority ? "Снять приоритет" : "В приоритет"}: ${entry.name}`);
      button.addEventListener("click", () => changeDayEntry(entry.id, "priorities"));
      actions.append(button);
    }
    item.append(categoryIcon(entry), content, actions);
    return item;
  }

  // Add decimal integers at a common scale to avoid binary floating point drift.
  function quantityDelta(value, step, direction) {
    const parts = number => {
      const [mantissa, exponent = "0"] = String(number).split("e");
      const [whole, fraction = ""] = mantissa.split(".");
      const scale = fraction.length - Number(exponent);
      return { integer: BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale)), scale: Math.max(0, scale) };
    };
    const a = parts(value), b = parts(step);
    const scale = Math.max(a.scale, b.scale);
    const sum = a.integer * 10n ** BigInt(scale - a.scale) +
      BigInt(direction) * b.integer * 10n ** BigInt(scale - b.scale);
    if (sum <= 0n) return 0;
    const digits = sum.toString().padStart(scale + 1, "0");
    return Math.min(1000000, Number(scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits));
  }

  function renderQuantity(entry, day) {
    const key = activeDate + ":" + entry.id;
    const dateKey = activeDate;
    const amount = day.quantities?.[entry.id] ?? 0;
    const goal = entry.quantityGoal;
    const percent = Math.min(100, Math.round(100 * amount / goal.target));
    const box = element("form", "quantity-control grid gap-2 mt-2 min-w-0 [&_p]:m-0 [&_p]:wrap-anywhere");
    box.dataset.entryId = entry.id;
    const label = element("label", "quantity-label font-semibold text-caption grid gap-2 wrap-anywhere", `Количество · ${goal.unit}`);
    const input = element("input", "font-sans block w-full min-w-0 min-h-11 mt-2 border border-solid border-outline rounded-control bg-surface-container text-on-surface px-4 py-2 text-base placeholder:text-on-surface-variant placeholder:opacity-100 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4");
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.setAttribute("aria-label", `Количество: ${entry.name}, ${goal.unit}`);
    input.value = quantityDrafts.get(key)?.value ?? formatQuantity(amount);
    input.disabled = loadFailed;
    const keepDraft = () => quantityDrafts.set(key, { value: input.value, date: dateKey, name: entry.name, unit: goal.unit });
    input.addEventListener("input", () => { keepDraft(); ensureDay(); });
    label.append(input);
    const buttons = element("div", "quantity-buttons flex flex-wrap gap-2");
    const error = element("p", "error mt-0 text-error bg-error-container border border-solid border-error p-4 rounded-control text-caption wrap-anywhere my-2");
    error.setAttribute("role", "alert");
    error.hidden = true;
    const apply = (direction, focusAction) => {
      keepDraft();
      if (ensureDay() || dateKey !== activeDate || loadFailed) return;
      const current = scheduledEntries(state.entries, activeDate).find(item => item.id === entry.id && item.quantityGoal);
      if (!current) return;
      const value = parseQuantityInput(input.value);
      if (!validQuantityNumber(value)) {
        error.textContent = "Введите число от 0 до 1 000 000. Можно использовать запятую или точку.";
        error.hidden = false;
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      const next = direction ? quantityDelta(value, current.quantityGoal.step ?? 1, direction) : value;
      const previous = dayState();
      const updated = { ...previous, quantities: { ...previous.quantities, [entry.id]: next } };
      // persist/withToday derives completed and writes both fields in one operation.
      if (!persist({ ...state, days: { ...state.days, [activeDate]: updated } })) {
        error.textContent = "Не удалось сохранить количество. Повторите попытку.";
        error.hidden = false;
        return;
      }
      quantityDrafts.delete(key);
      renderToday();
      const row = [...$("today-list").querySelectorAll(".quantity-control")].find(node => node.dataset.entryId === entry.id);
      row?.querySelector(`[data-quantity-action="${focusAction}"]`)?.focus();
    };
    for (const [text, action, direction] of [["−", "minus", -1], ["+", "plus", 1], ["Сохранить", "save", 0]]) {
      const button = element("button", "font-sans secondary min-w-11 min-h-11 border border-solid border-transparent rounded-control px-4 py-2 font-semibold cursor-pointer transition-colors hover:brightness-95 active:brightness-90 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-outline disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4 bg-surface-variant text-primary border-outline-variant", text);
      button.type = direction ? "button" : "submit";
      button.disabled = loadFailed;
      button.dataset.quantityAction = action;
      button.setAttribute("aria-label", direction ? `${text} ${formatQuantity(goal.step ?? 1)} ${goal.unit}: ${entry.name}` : `Сохранить количество: ${entry.name}`);
      if (direction) button.addEventListener("click", () => apply(direction, action));
      buttons.append(button);
    }
    box.addEventListener("submit", event => { event.preventDefault(); apply(0, "save"); });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); apply(0, "save"); }
    });
    const progress = element("progress", "quantity-progress w-full h-3 accent-primary");
    progress.max = 100;
    progress.value = percent;
    progress.setAttribute("aria-label", `Прогресс: ${entry.name}`);
    progress.setAttribute("aria-valuetext", `${formatQuantity(amount)} из ${formatQuantity(goal.target)} ${goal.unit} · ${percent}%`);
    box.append(label, buttons, element("p", "hint mt-0 text-caption text-on-surface-variant font-normal", `Шаг: ${formatQuantity(goal.step ?? 1)} ${goal.unit}`),
      element("p", "quantity-result mt-0", `${formatQuantity(amount)} из ${formatQuantity(goal.target)} · ${percent}%`), progress,
      element("p", "hint mt-0 text-caption text-on-surface-variant font-normal", amount >= goal.target ? "Выполнено" : amount > 0 ? "В процессе" : "Ожидает"), error);
    return box;
  }

  function renderQuantityRecovery() {
    const recovery = $("quantity-recovery");
    recovery.replaceChildren();
    const earlier = [...quantityDrafts.values()].filter(draft => draft.date !== activeDate);
    recovery.hidden = earlier.length === 0;
    if (!earlier.length) return;
    recovery.append(element("p", "hint mt-0 text-caption text-on-surface-variant font-normal", "Дата изменилась. Эти количества не сохранены и не перенесены на сегодня. Скопируйте нужное число и введите его в сегодняшний план."));
    for (const draft of earlier) {
      const label = element("label", "quantity-label font-semibold text-caption grid gap-2 wrap-anywhere", `${draft.name} · ${draft.date} · ${draft.unit}`);
      const input = element("input", "font-sans block w-full min-w-0 min-h-11 mt-2 border border-solid border-outline rounded-control bg-surface-container text-on-surface px-4 py-2 text-base placeholder:text-on-surface-variant placeholder:opacity-100 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4");
      input.type = "text";
      input.value = draft.value;
      input.readOnly = true;
      input.setAttribute("aria-label", `Несохранённое количество: ${draft.name}, ${draft.date}, ${draft.unit}`);
      label.append(input);
      recovery.append(label);
    }
  }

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

  function validQuantityNumber(value, positive = false) {
    return typeof value === "number" && Number.isFinite(value) && value <= 1000000 && (positive ? value > 0 : value >= 0);
  }

  function parseQuantityInput(value) {
    const text = value.trim();
    if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
    return Number(text.replace(",", "."));
  }

  // Проверяет название после удаления крайних пробелов по числу Unicode-символов.
  function validateEntryName(value) {
    const text = value.trim();
    if (!text) {
      return "Введите название привычки или задачи.";
    } else if ([...text].length > 100) {
      return "Название должно быть не длиннее 100 символов.";
    } else {
      return "";
    }
  }

  // Проверяет обязательную единицу измерения и предел в 30 Unicode-символов.
  function validateQuantityUnit(value) {
    const text = value.trim();
    if (!text) {
      return "Введите единицу измерения.";
    } else if ([...text].length > 30) {
      return "Единица измерения должна быть не длиннее 30 символов";
    } else {
      return "";
    }
  }

  // Проверяет пустоту, десятичный формат и диапазон цели или шага.
  function validateQuantityField(value, field) {
    const text = value.trim();
    const amount = Number(text.replace(",", "."));
    if (!text) {
      return field === "target" ? "Введите дневную цель." : "Введите шаг.";
    } else if (!/^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text) || Number.isNaN(amount) || !Number.isFinite(amount)) {
      return field === "target" ? "Введите цель числом с точкой или запятой." : "Введите шаг числом с точкой или запятой.";
    } else if (amount <= 0 || amount > 1000000) {
      return field === "target" ? "Цель должна быть больше 0 и не больше 1 000 000." : "Шаг должен быть больше 0 и не больше 1 000 000.";
    } else {
      return "";
    }
  }

  // Собирает результаты проверки всех применимых полей в порядке формы.
  function validateEntryFields(quantitative) {
    const fields = [{ input: name, error: validateEntryName(name.value) }];
    if (quantitative) {
      fields.push(
        { input: quantityTarget, error: validateQuantityField(quantityTarget.value, "target") },
        { input: quantityUnit, error: validateQuantityUnit(quantityUnit.value) },
        { input: quantityStep, error: validateQuantityField(quantityStep.value, "step") }
      );
    }
    return fields;
  }

  // Показывает ошибку поля и обновляет его состояние для вспомогательных технологий.
  function showEntryFieldError(input, text = "") {
    const error = entryFieldErrors.get(input);
    error.textContent = text;
    error.hidden = !text;
    if (text) {
      input.setAttribute("aria-invalid", "true");
    } else {
      input.removeAttribute("aria-invalid");
    }
  }

  // Убирает ошибки всех полей, не меняя введённые значения.
  function clearEntryFieldErrors() {
    for (const input of entryFieldErrors.keys()) showEntryFieldError(input);
  }

  // Перепроверяет при вводе только поле с уже показанной ошибкой.
  function recheckEntryField(event) {
    const input = event.currentTarget;
    if (!entryFieldErrors.get(input).hidden) {
      const quantitative = type.value === "habit" && tracking.value === "quantity";
      const field = validateEntryFields(quantitative).find(field => field.input === input);
      showEntryFieldError(input, field ? field.error : "");
    }
  }

  function validQuantityGoal(entry) {
    if (!Object.hasOwn(entry, "quantityGoal")) return true;
    const goal = entry.quantityGoal;
    return entry.type === "habit" && goal && typeof goal === "object" && !Array.isArray(goal) &&
      validQuantityNumber(goal.target, true) && typeof goal.unit === "string" && Boolean(goal.unit.trim()) &&
      (!Object.hasOwn(goal, "step") || validQuantityNumber(goal.step, true));
  }

  function validDayQuantities(day) {
    if (Object.hasOwn(day, "quantities")) {
      if (!day.quantities || typeof day.quantities !== "object" || Array.isArray(day.quantities)) return false;
      if (!Object.entries(day.quantities).every(([id, amount]) => validQuantityNumber(amount) &&
        day.entries.some(entry => entry.id === id && entry.quantityGoal))) return false;
    }
    return day.entries.every(entry => !entry.quantityGoal ||
      day.completed.includes(entry.id) === ((day.quantities?.[entry.id] ?? 0) >= entry.quantityGoal.target));
  }

  function validState(value) {
    if (!value || !Array.isArray(value.categories) || !Array.isArray(value.entries)) return false;
    const categories = [...builtInCategories, ...value.categories];
    return validReflections(value.reflections) && validHistory(value) && value.categories.every(item => typeof item === "string" && item.trim()) &&
      new Set(categories.map(item => item.trim().toLocaleLowerCase("ru"))).size === categories.length &&
      new Set(value.entries.map(item => item && item.id)).size === value.entries.length &&
      value.entries.every(item => item && typeof item.id === "string" && item.id &&
        ["habit", "task"].includes(item.type) && typeof item.name === "string" && item.name.trim() &&
        typeof item.description === "string" && categories.includes(item.category) && validQuantityGoal(item) &&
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
      day.priorities.every(id => day.entries.some(entry => entry.id === id && entry.type === "task")) && validDayQuantities(day));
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
      const track = element("div", "chart-track border-0 h-32 w-3/4 max-w-6 relative flex items-end rounded-t-small [&:not([data-status=planned])]:border-b [&:not([data-status=planned])]:border-solid [&:not([data-status=planned])]:border-outline");
      track.setAttribute("aria-hidden", "true");
      const fill = element("div", "chart-fill h-(--value) w-full min-h-0 bg-primary rounded-t-small transition-[height] duration-500 [.is-today_&]:outline [.is-today_&]:outline-1 [.is-today_&]:outline-primary");
      graphValue(fill, "height", progress.percent, `day:${key}`);
      track.dataset.status = progress.status;
      if (key === activeDate) row.classList.add("is-today");
      track.append(fill);
      const detail = { future: "Ещё впереди", unknown: "Нет данных", empty: "Нет плана",
        planned: `Выполнено ${progress.done} из ${progress.total}` }[progress.status];
      if (progress.status !== "planned") track.append(element("span", "chart-unknown absolute bottom-2 text-on-surface-variant text-caption", progress.status === "unknown" ? "?" : "—"));
      row.tabIndex = 0;
      row.setAttribute("aria-label", label + ": " + detail + (progress.status === "planned" ? " · " + progress.percent + "%" : ""));
      row.append(track, element("span", "chart-day text-caption text-on-surface-variant mt-2", dayNames[dateObject(key).getDay()]), element("span", "chart-date text-caption text-on-surface-variant", key.slice(8) + "." + key.slice(5, 7)), element("span", "chart-detail absolute z-4 opacity-0 pointer-events-none bottom-1/2 bg-on-surface text-surface p-2 rounded-control text-caption w-32 text-center", detail));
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
    const table = element("table", "habit-table border-separate border-spacing-0 text-caption w-max min-w-full [&_caption]:text-left [&_caption]:p-4 [&_th]:p-2 [&_td]:p-2 [&_th]:border-0 [&_th]:border-b [&_td]:border-0 [&_td]:border-b [&_th]:border-solid [&_td]:border-solid [&_th]:border-outline-variant [&_td]:border-outline-variant [&_th]:text-center [&_td]:text-center [&_th]:min-w-14 [&_td]:min-w-14 [&_thead_th]:bg-surface-variant [&_thead_th]:font-medium [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:z-1 [&_th:first-child]:bg-surface-container [&_th:first-child]:w-36 [&_th:first-child]:min-w-36 [&_th:first-child]:max-w-36 [&_th:first-child]:wrap-anywhere [&_th:first-child]:text-left [&_td]:text-lg [&_.habit-done]:bg-primary-container [&_.habit-done]:text-on-primary-container [&_.habit-missed]:bg-secondary-container [&_.habit-missed]:text-on-secondary-container [&_.habit-unknown]:bg-surface-variant [&_.habit-unknown]:text-on-surface-variant");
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
        const plannedEntry = entries.find(entry => entry.id === id && entry.type === "habit");
        const planned = Boolean(plannedEntry);
        const status = key !== activeDate && !state.days?.[key] ? "unknown" :
          !planned ? "off" : day.completed.includes(id) ? "done" : "missed";
        const [symbol, label] = { unknown: ["?", "Нет данных"], off: ["—", "Не запланировано"],
          done: ["✓", "Выполнено"], missed: ["○", "Не отмечено"] }[status];
        const cell = element("td", `habit-${status}`, symbol);
        const goal = plannedEntry?.quantityGoal;
        const quantity = goal ? ` · ${formatQuantity(day.quantities?.[id] ?? 0)} из ${formatQuantity(goal.target)} ${goal.unit}` : "";
        const description = `${habit.name}, ${formatDate(key)}: ${label}${quantity}`;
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
    if (reflectionDrafts.size || loadFailed) $("history").open = true;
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
    const entries = scheduledEntries(source.entries, key).map(entry => ({ ...entry, days: [...entry.days],
      ...(entry.quantityGoal ? { quantityGoal: { ...entry.quantityGoal } } : {}) }));
    const day = {
      ...previous, entries,
      completed: entries.filter(entry => entry.quantityGoal ?
        (previous.quantities?.[entry.id] ?? 0) >= entry.quantityGoal.target : previous.completed.includes(entry.id)).map(entry => entry.id),
      priorities: previous.priorities.filter(id => entries.some(entry => entry.id === id && entry.type === "task"))
    };
    if (previous.quantities) day.quantities = Object.fromEntries(Object.entries(previous.quantities)
      .filter(([id]) => entries.some(entry => entry.id === id && entry.quantityGoal)));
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
    storageSnapshots.set(STORAGE_KEY, saved);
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
      if (!storageIsCurrent()) { renderNoteStatus(); renderReflectionStatus(); return false; }
      const saved = withToday(next);
      const raw = JSON.stringify(saved);
      localStorage.setItem(STORAGE_KEY, raw);
      storageSnapshots.set(STORAGE_KEY, raw);
      state = saved;
      noteDrafts.clear();
      reflectionDrafts.clear();
      message("storage-error");
      message("form-storage-error");
      renderNoteStatus();
      renderReflectionStatus();
      return true;
    } catch {
      message("storage-error", "Не удалось сохранить изменения. Введённый текст оставлен на странице. Проверьте свободное место и доступ к хранилищу браузера и попробуйте снова.");
      message("form-storage-error", "Не удалось сохранить запись. Введённые значения оставлены в форме. Попробуйте снова.");
      renderNoteStatus();
      renderReflectionStatus();
      return false;
    }
  }

  function renderNoteStatus() {
    if (noteDrafts.size || loadFailed) $("notes").open = true;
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
    $("today-list").replaceChildren();
    $("task-list").replaceChildren();
    const ordered = [...entries.filter(entry => day.priorities.includes(entry.id)), ...entries.filter(entry => !day.priorities.includes(entry.id))];
    const habits = entries.filter(entry => entry.type === "habit");
    $("empty-day").hidden = habits.length > 0;
    $("empty-tasks").hidden = entries.some(entry => entry.type === "task" && matchesSearch(entry));
    $("empty-tasks").textContent = searchQuery ? "Нет подходящих задач" : "На сегодня задач нет.";
    $("no-today-results").hidden = !habits.length || habits.some(matchesSearch);
    ordered.filter(matchesSearch).forEach(entry => {
      $(entry.type === "habit" ? "today-list" : "task-list").append(renderTodayEntry(entry, day));
    });
    renderQuantityRecovery();
    if (loadNotes) notes.value = noteDrafts.has(activeDate) ? noteDrafts.get(activeDate) : day.notes;
    notes.readOnly = loadFailed;
    renderNoteStatus();
    renderStatistics();
    renderDashboard();
  }

  function changeDayEntry(id, field) {
    // A click on yesterday's still-visible row must not mark a different day.
    if (ensureDay()) return;
    const day = dayState();
    const entry = scheduledEntries(state.entries, activeDate).find(item => item.id === id);
    if (!entry || entry.quantityGoal || (field === "priorities" && entry.type !== "task")) return;
    const selected = day[field].includes(id);
    if (field === "priorities" && !selected && day.priorities.length >= 3) {
      message("day-message", "Можно выбрать до трёх задач дня");
      return;
    }
    const updated = { ...day, [field]: selected ? day[field].filter(value => value !== id) : [...day[field], id] };
    const saved = persist({ ...state, days: { ...state.days, [activeDate]: updated } });
    if (saved) {
      message("day-message");
      // Retry cleanup on undo if completing could not save the started flag.
      if (field === "completed" && (appearance.started[activeDate] || []).includes(id)) {
        saveAppearance({ ...appearance, started: { ...appearance.started, [activeDate]: appearance.started[activeDate].filter(value => value !== id) } });
      }
    }
    renderToday();
    const control = [...document.querySelectorAll("#today-list [data-day-action], #task-list [data-day-action]")].find(node => node.dataset.entryId === id && node.dataset.dayAction === field);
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
    if (moodAnchor.slice(0, 7) === activeDate.slice(0, 7) && moodPeriod === "month") moodAnchor = key;
    else if (moodPeriod === "week" && weekStart(moodAnchor) === previousWeek) moodAnchor = key;
    if (calendarMonth.slice(0, 7) === activeDate.slice(0, 7)) calendarMonth = key.slice(0, 8) + "01";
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
  window.addEventListener("storage", event => {
    if (event.storageArea === localStorage && (event.key === null || storageSnapshots.has(event.key) || event.key === "my-day.backup.pending.v1")) checkOtherTabs();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkOtherTabs(); ensureDay(); scheduleDayCheck(); } });
  window.addEventListener("focus", () => { checkOtherTabs(); ensureDay(); scheduleDayCheck(); });
  window.addEventListener("pageshow", () => { checkOtherTabs(); ensureDay(); scheduleDayCheck(); });
  // Also catches a device clock/time zone change while the page is visible.
  setInterval(ensureDay, 30000);

  function renderCategories(selected = category.value || "Другое") {
    category.replaceChildren();
    [...builtInCategories, ...state.categories].forEach(label => category.add(new Option(label, label)));
    category.value = selected;
    resetCategoryStyle();
  }

  function updateSchedule() {
    frequency.querySelector('[value="once"]').disabled = type.value !== "task";
    if (type.value !== "task" && frequency.value === "once") frequency.value = "daily";
    $("weekdays").hidden = frequency.value !== "weekly";
    $("date-field").hidden = frequency.value !== "once";
    date.disabled = frequency.value !== "once";
    dayInputs.forEach(input => { input.disabled = frequency.value !== "weekly"; });
    updateQuantityFields();
  }

  function updateQuantityFields() {
    const previous = state.entries.find(entry => entry.id === editingId);
    type.disabled = Boolean(previous?.quantityGoal);
    $("tracking-field").hidden = type.value !== "habit";
    tracking.disabled = Boolean(previous) || type.value !== "habit";
    const quantitative = type.value === "habit" && tracking.value === "quantity";
    $("quantity-fields").hidden = !quantitative;
    for (const input of [quantityTarget, quantityUnit, quantityStep]) {
      input.disabled = !quantitative;
      if (!quantitative) showEntryFieldError(input);
    }
    $("tracking-locked").hidden = !previous || type.value !== "habit";
  }

  function resetForm() {
    form.reset();
    clearEntryFieldErrors();
    editingId = null;
    tracking.value = "checkbox";
    quantityTarget.value = "";
    quantityUnit.value = "";
    quantityStep.value = "1";
    category.value = "Другое";
    $("form-title").textContent = "Новая запись";
    $("save-entry").textContent = "Добавить";
    $("cancel-edit").hidden = true;
    $("category-editor").hidden = true;
    $("category-toggle").setAttribute("aria-expanded", "false");
    message("category-error");
    message("form-error");
    message("form-storage-error");
    $("category-appearance").open = false;
    resetCategoryStyle();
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

  function quantityText(entry) {
    const goal = entry.quantityGoal;
    return `Цель: ${formatQuantity(goal.target)} ${goal.unit} · Шаг: ${formatQuantity(goal.step ?? 1)}`;
  }

  function formatQuantity(value) {
    return value.toLocaleString("ru-RU", { useGrouping: false, maximumSignificantDigits: 21 });
  }

  function renderEntries() {
    ensureDay();
    renderToday();
    $("entry-list").replaceChildren();
    $("empty-list").hidden = state.entries.some(matchesSearch);
    $("empty-list").textContent = searchQuery ? "Ничего не найдено" : "Пока здесь чистый лист. Добавьте первую привычку или задачу.";
    $("entry-count").textContent = String(state.entries.length);
    state.entries.filter(matchesSearch).forEach(entry => {
      const item = element("li", "entry [&_h3]:leading-snug [&.is-complete_h3]:line-through [&.is-complete_h3]:decoration-outline [&.is-priority]:border-l-4! [&.is-priority]:border-l-primary!");
      const meta = element("div", "entry-meta flex items-center gap-2 flex-wrap text-caption text-on-surface-variant [&>span:not(.category-icon)]:bg-surface-variant [&>span:not(.category-icon)]:p-2 [&>span:not(.category-icon)]:rounded-small");
      meta.append(categoryIcon(entry), element("span", "", entry.type === "habit" ? "Привычка" : "Задача"), element("span", "", entry.category));
      item.append(meta, element("h3", "mt-0 mb-2 text-body font-semibold", entry.name));
      if (entry.description) item.append(element("p", "entry-description whitespace-pre-wrap text-on-surface-variant text-caption mt-0", entry.description));
      item.append(element("p", "entry-schedule text-on-surface-variant text-caption mt-0", scheduleText(entry)));
      if (entry.quantityGoal) item.append(element("p", "entry-schedule text-on-surface-variant text-caption mt-0", quantityText(entry)));
      const actions = element("div", "actions flex flex-wrap gap-2");
      for (const [label, action] of [["Изменить", () => edit(entry.id)], ["Удалить", () => requestDelete(entry.id)]]) {
        const button = element("button", "font-sans secondary min-w-11 min-h-11 border border-solid border-transparent rounded-control px-4 py-2 font-semibold cursor-pointer transition-colors hover:brightness-95 active:brightness-90 disabled:bg-surface-variant disabled:text-on-surface-variant disabled:border-outline disabled:border-dashed disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4 bg-surface-variant text-primary border-outline-variant", label);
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
    tracking.value = entry.quantityGoal ? "quantity" : "checkbox";
    quantityTarget.value = entry.quantityGoal ? formatQuantity(entry.quantityGoal.target) : "";
    quantityUnit.value = entry.quantityGoal?.unit || "";
    quantityStep.value = formatQuantity(entry.quantityGoal?.step ?? 1);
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
    resetCategoryStyle();
    $("entry-dialog").showModal();
    name.focus();
  }

  function requestDelete(id) {
    deletingId = id;
    const entry = state.entries.find(item => item.id === id);
    $("delete-description").textContent = `«${entry.name}» будет удалено из списка.`;
    $("delete-dialog").showModal();
  }

  // Проверяет форму и сохраняет запись только при отсутствии ошибок.
  form.addEventListener("submit", event => {
    event.preventDefault();
    ensureDay();
    message("form-error");
    message("status");
    const days = dayInputs.filter(input => input.checked).map(input => Number(input.value));
    const quantitative = type.value === "habit" && tracking.value === "quantity";
    clearEntryFieldErrors();
    const fields = validateEntryFields(quantitative);
    for (const field of fields) showEntryFieldError(field.input, field.error);
    const invalidField = fields.find(field => field.error);
    if (invalidField) {
      invalidField.input.focus();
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
    if (previous && (Boolean(previous.quantityGoal) !== quantitative || (previous.quantityGoal && type.value !== "habit"))) {
      message("form-error", "Для другого способа учёта создайте отдельную привычку.");
      return;
    }
    let quantityGoal;
    if (quantitative) {
      const target = parseQuantityInput(quantityTarget.value);
      const step = parseQuantityInput(quantityStep.value);
      quantityGoal = { ...previous?.quantityGoal, target, unit: quantityUnit.value.trim(), step };
    }
    const entry = {
      ...previous,
      id: editingId || `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      type: type.value, name: name.value.trim(), description: description.value.trim(), category: category.value,
      frequency: frequency.value, days: frequency.value === "weekly" ? days : [], date: frequency.value === "once" ? date.value : "",
      ...(quantityGoal ? { quantityGoal } : {})
    };
    const entries = editingId ? state.entries.map(item => item.id === editingId ? entry : item) : [...state.entries, entry];
    if (!persist({ ...state, entries })) return;
    const wasEditing = Boolean(editingId);
    renderEntries();
    resetForm();
    $("entry-dialog").close();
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
  $("cancel-edit").addEventListener("click", () => { $("entry-dialog").close(); resetForm(); });
  type.addEventListener("change", updateSchedule);
  tracking.addEventListener("change", updateQuantityFields);
  for (const input of entryFieldErrors.keys()) input.addEventListener("input", recheckEntryField);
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

  document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => openEntry()));
  document.querySelectorAll("[data-add-task]").forEach(button => button.addEventListener("click", () => openEntry(true)));
  $("close-entry").addEventListener("click", () => $("entry-dialog").close());
  $("entry-dialog").addEventListener("close", resetForm);
  $("search").addEventListener("input", () => {
    ensureDay();
    searchQuery = $("search").value.trim().toLocaleLowerCase("ru");
    if (searchQuery) $("records").open = true;
    renderEntries();
  });
  $("all-goals").addEventListener("click", () => { showAllGoals = !showAllGoals; renderDashboard(); });
  $("month-previous").addEventListener("click", () => {
    calendarMonth = shiftDate(calendarMonth, -1).slice(0, 8) + "01";
    renderMonth();
  });
  $("month-next").addEventListener("click", () => {
    const next = dateObject(calendarMonth);
    next.setMonth(next.getMonth() + 1);
    calendarMonth = localDate(next);
    renderMonth();
  });
  $("compact-calendar").addEventListener("toggle", () => { if ($("compact-calendar").open) { ensureDay(); renderMonth(); } });
  $("edit-profile").addEventListener("click", () => {
    photoRequest++;
    photoLoading = false;
    draftPhoto = appearance.photo;
    $("photo-file").value = "";
    message("profile-error");
    previewPhoto();
    $("profile-input").value = appearance.name;
    $("profile-dialog").showModal();
    $("profile-input").focus();
  });
  $("close-profile").addEventListener("click", () => $("profile-dialog").close());
  $("profile-form").addEventListener("submit", event => {
    event.preventDefault();
    if (photoLoading) return;
    if (saveAppearance({ ...appearance, name: $("profile-input").value.trim(), photo: draftPhoto })) {
      $("profile-dialog").close();
      renderProfile();
    }
  });
  $("profile-dialog").addEventListener("close", () => {
    photoRequest++;
    photoLoading = false;
    draftPhoto = appearance.photo;
    $("photo-file").value = "";
  });
  $("photo-file").addEventListener("change", async () => {
    const file = $("photo-file").files[0];
    if (!file) return;
    const request = ++photoRequest;
    photoLoading = true;
    message("profile-error");
    previewPhoto();
    try {
      const photo = await normalizePhoto(file);
      if (request === photoRequest) draftPhoto = photo;
    } catch (error) {
      if (request === photoRequest) message("profile-error", error.message || "Не удалось подготовить фотографию.");
    } finally {
      if (request === photoRequest) {
        photoLoading = false;
        $("photo-file").value = "";
        previewPhoto();
      }
    }
  });
  $("remove-photo").addEventListener("click", () => {
    photoRequest++;
    photoLoading = false;
    draftPhoto = "";
    $("photo-file").value = "";
    message("profile-error");
    previewPhoto();
  });
  $("theme-select").addEventListener("change", () => {
    const theme = $("theme-select").value;
    if (["light", "dark", "system"].includes(theme)) saveAppearance({ ...appearance, theme });
    applyTheme();
  });
  systemTheme.addEventListener("change", applyTheme);
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) {
      for (const animation of graphAnimations) animation.cancel();
      graphAnimations.clear();
    }
  });
  category.addEventListener("change", resetCategoryStyle);
  $("category-appearance").addEventListener("toggle", () => { if ($("category-appearance").open) resetCategoryStyle(); });
  $("category-color").addEventListener("change", previewCategoryStyle);
  $("category-icon").addEventListener("change", previewCategoryStyle);
  $("cancel-category-style").addEventListener("click", () => { resetCategoryStyle(); $("category-appearance").open = false; });
  $("apply-category-style").addEventListener("click", () => {
    const color = $("category-color").value;
    const icon = $("category-icon").value;
    if (!colorNames.includes(color) || !iconNames.includes(icon)) return;
    if (saveAppearance({ ...appearance, categoryStyles: { ...appearance.categoryStyles, [category.value]: { color, icon } } })) {
      renderEntries();
      resetCategoryStyle();
      $("category-appearance").open = false;
    } else message("category-style-error", "Оформление не сохранено. Прежние цвет и иконка остаются на месте.");
  });
  $("open-plant").addEventListener("click", () => $("plant-dialog").showModal());
  $("close-plant").addEventListener("click", () => $("plant-dialog").close());
  $("mood-period").addEventListener("change", () => { moodPeriod = $("mood-period").value === "month" ? "month" : "week"; moodAnchor = activeDate; renderMoodHistory(); });
  $("mood-previous").addEventListener("click", () => { moodAnchor = shiftDate(moodDates()[0], -1); renderMoodHistory(); });
  $("mood-next").addEventListener("click", () => {
    const dates = moodDates();
    const next = shiftDate(dates[dates.length - 1], 1);
    if (next <= activeDate) { moodAnchor = next; renderMoodHistory(); }
  });
  $("mood-current").addEventListener("click", () => { ensureDay(); moodAnchor = activeDate; renderMoodHistory(); });
  document.querySelectorAll("[data-mood]").forEach(button => button.addEventListener("click", () => {
    if (ensureDay()) return;
    if (saveAppearance({ ...appearance, moods: { ...appearance.moods, [activeDate]: Number(button.dataset.mood) } })) renderProfile();
  }));
  $("clear-mood").addEventListener("click", () => {
    if (ensureDay()) return;
    const moods = { ...appearance.moods };
    delete moods[activeDate];
    if (saveAppearance({ ...appearance, moods })) renderProfile();
  });
  document.querySelectorAll('a[href="#history"]').forEach(link => link.addEventListener("click", () => { $("history").open = true; }));
  document.querySelectorAll('a[href="#records"]').forEach(link => link.addEventListener("click", () => { $("records").open = true; }));
  document.querySelectorAll('a[href="#notes"]').forEach(link => link.addEventListener("click", () => { $("notes").open = true; }));
  function updateNavigation() {
    const current = location.hash || "#today";
    document.querySelectorAll(".mobile-nav a").forEach(link => {
      if (link.getAttribute("href") === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    const disclosures = { "#history": "history", "#records": "records", "#notes": "notes" };
    if (Object.hasOwn(disclosures, current)) $(disclosures[current]).open = true;
  }
  // Сворачивает или раскрывает историю по нажатию кнопки.
  function toggleProductivityHistory(event) {
    event.preventDefault();
    const history = document.getElementById("history");
    if (history.open) {
      history.open = false;
    } else {
      history.open = true;
    }
    updateHistoryToggleButton();
  }

  // Обновляет подпись и доступное состояние кнопки истории.
  function updateHistoryToggleButton() {
    const history = document.getElementById("history");
    const button = document.getElementById("toggle-productivity-history");
    if (history.open) {
      button.textContent = "Свернуть";
      button.setAttribute("aria-expanded", "true");
    } else {
      button.textContent = "Развернуть";
      button.setAttribute("aria-expanded", "false");
    }
  }

  document.getElementById("toggle-productivity-history").addEventListener("click", toggleProductivityHistory);
  document.getElementById("history").addEventListener("toggle", updateHistoryToggleButton);
  document.getElementById("next-tip").addEventListener("click", showNextTip);
  window.addEventListener("hashchange", updateNavigation);
  updateNavigation();
  setInterval(renderProfile, 60000);
  applyTheme();
  showGreeting();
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
  installBackupHandlers();
})();
