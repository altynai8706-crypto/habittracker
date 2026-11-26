"use strict";

// Local-only, journalled replacement of this application's two user-data keys.
(() => {
  const keys = { entries: "my-day.entries.v1", appearance: "my-day.appearance.v2", previous: "my-day.backup.previous.v1", pending: "my-day.backup.pending.v1" };
  const object = value => value && typeof value === "object" && !Array.isArray(value);
  const rawPair = value => object(value) && ["entries", "appearance"].every(key => Object.hasOwn(value, key) && (value[key] === null || typeof value[key] === "string"));
  function withinFileLimit(text) {
    if (typeof text !== "string" || text.length > 10 * 1024 * 1024) return false;
    let bytes = 0;
    for (const character of text) {
      const code = character.codePointAt(0);
      bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
      if (bytes > 10 * 1024 * 1024) return false;
    }
    return true;
  }

  function create(storage) {
    const service = { recoveryError: "" };
    const put = (key, value) => value === null ? storage.removeItem(key) : storage.setItem(key, value);
    service.snapshot = () => ({ entries: storage.getItem(keys.entries), appearance: storage.getItem(keys.appearance) });
    function rollback(journal) {
      // The journal retains exact originals until every restoration succeeds.
      storage.removeItem(keys.entries);
      storage.removeItem(keys.appearance);
      storage.removeItem(keys.previous);
      put(keys.entries, journal.before.entries);
      put(keys.appearance, journal.before.appearance);
      put(keys.previous, journal.previousBefore);
      storage.removeItem(keys.pending);
    }
    service.recover = () => {
      try {
        const raw = storage.getItem(keys.pending);
        if (raw === null) { service.recoveryError = ""; return true; }
        const journal = JSON.parse(raw);
        if (!object(journal) || journal.version !== 1 || !rawPair(journal.before) || !(journal.previousBefore === null || typeof journal.previousBefore === "string")) throw Error("Invalid recovery journal");
        rollback(journal);
        service.recoveryError = "";
        return true;
      } catch {
        service.recoveryError = "Не удалось завершить восстановление резервной копии. Изменение данных отключено. Журнал сохранён; проверьте доступ к хранилищу и перезагрузите страницу.";
        return false;
      }
    };
    service.previous = () => {
      const raw = storage.getItem(keys.previous);
      if (raw === null) return null;
      const saved = JSON.parse(raw);
      if (!object(saved) || saved.version !== 1 || !rawPair(saved.data)) throw Error("Не удалось прочитать предыдущую копию. Она не перезаписана.");
      return saved.data;
    };
    service.replace = next => {
      let journal;
      let armed = false;
      try {
        if (service.recoveryError || storage.getItem(keys.pending) !== null) {
          service.recoveryError ||= "Обнаружена незавершённая замена. Перезагрузите страницу для восстановления; изменение данных отключено.";
          throw Error(service.recoveryError);
        }
        if (!rawPair(next)) throw Error("Некорректные данные резервной копии.");
        journal = { version: 1, before: service.snapshot(), previousBefore: storage.getItem(keys.previous) };
        storage.setItem(keys.pending, JSON.stringify(journal));
        armed = true;
        storage.setItem(keys.previous, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), data: journal.before }));
        put(keys.entries, next.entries);
        put(keys.appearance, next.appearance);
        storage.removeItem(keys.pending);
        return { ok: true };
      } catch {
        if (armed) {
          try { rollback(journal); }
          catch { service.recoveryError = "Замена не завершена. Прежние данные остались в журнале восстановления. Изменение данных отключено; проверьте хранилище и перезагрузите страницу."; }
        }
        return { ok: false, recoveryPending: Boolean(service.recoveryError), error: service.recoveryError || "Не удалось заменить данные. Прежние данные восстановлены. Проверьте доступное место и доступ к хранилищу." };
      }
    };
    return service;
  }

  function parse(text, validateEntries, validateAppearance) {
    if (!withinFileLimit(text)) throw Error("Выберите JSON размером не более 10 МиБ (UTF-8).");
    let file;
    try { file = JSON.parse(text.replace(/^\uFEFF/, "")); }
    catch { throw Error("Не удалось прочитать JSON. Выберите корректную резервную копию My Day."); }
    if (!object(file) || file.format !== "my-day-backup" || file.version !== 1 || typeof file.exportedAt !== "string" || !Number.isFinite(Date.parse(file.exportedAt)) || new Date(file.exportedAt).toISOString() !== file.exportedAt || !object(file.data) || !Object.hasOwn(file.data, "entries") || !Object.hasOwn(file.data, "appearance")) throw Error("Формат или версия резервной копии не поддерживается.");
    try {
      if (!(file.data.entries === null || validateEntries(file.data.entries)) || !(file.data.appearance === null || validateAppearance(file.data.appearance))) throw Error("Invalid data");
    } catch { throw Error("В копии некорректные записи, даты, история или настройки. Данные не изменены."); }
    return { entries: file.data.entries === null ? null : JSON.stringify(file.data.entries), appearance: file.data.appearance === null ? null : JSON.stringify(file.data.appearance) };
  }

  function stringify(raw, validateEntries, validateAppearance) {
    if (!rawPair(raw)) throw Error("Не удалось прочитать данные для экспорта.");
    const text = JSON.stringify({ format: "my-day-backup", version: 1, exportedAt: new Date().toISOString(), data: { entries: raw.entries === null ? null : JSON.parse(raw.entries), appearance: raw.appearance === null ? null : JSON.parse(raw.appearance) } }, null, 2);
    parse(text, validateEntries, validateAppearance);
    return text;
  }

  window.MyDayBackup = { create, parse, stringify, keys };
  try {
    window.myDayBackup = create(localStorage);
    window.myDayBackup.recover();
  } catch {
    window.myDayBackup = { recoveryError: "Хранилище недоступно. Изменение данных отключено; проверьте доступ и перезагрузите страницу." };
  }
})();
