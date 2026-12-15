'use strict';

const assert = require('node:assert/strict');

// Проверяет спецификацию 010 в настоящем браузере с временным тестовым профилем.
module.exports = async function checkEntryValidation({ evaluate, send, setField, text, readState, reload, seed }) {
  const fieldIds = ['entry-name', 'quantity-target', 'quantity-unit', 'quantity-step'];
  const emptyName = 'Введите название привычки или задачи.';
  const longName = 'Название должно быть не длиннее 100 символов.';
  const targetRange = 'Цель должна быть больше 0 и не больше 1 000 000.';
  const targetFormat = 'Введите цель числом с точкой или запятой.';
  // Дожидается штатного события close, прежде чем открывать следующую форму.
  const click = id => evaluate(`(async () => {
    const dialog = document.getElementById('entry-dialog');
    let finish;
    const closed = new Promise(resolve => { finish = resolve; });
    dialog.addEventListener('close', finish, { once: true });
    const wasOpen = dialog.open;
    document.getElementById(${JSON.stringify(id)}).click();
    if (wasOpen && !dialog.open) await closed;
    else dialog.removeEventListener('close', finish);
  })()`);
  // Меняет режим поля штатным событием формы.
  const change = async (id, value) => {
    await setField(id, value);
    await evaluate(`document.getElementById(${JSON.stringify(id)}).dispatchEvent(new Event('change', { bubbles: true }))`);
  };
  // Открывает новую количественную привычку с корректными исходными значениями.
  const openQuantity = async () => {
    await evaluate(`document.querySelector('[data-add]').click()`);
    await change('entry-tracking', 'quantity');
    for (const [index, value] of ['  Вода  ', '5,5', ' литра ', '0.25'].entries()) await setField(fieldIds[index], value);
  };
  // Считывает ошибки, исходный ввод и фокус для проверки отсутствия потерь.
  const formState = () => evaluate(`({
    values: ${JSON.stringify(fieldIds)}.map(id => document.getElementById(id).value),
    errors: ${JSON.stringify(fieldIds)}.map(id => {
      const input = document.getElementById(id), error = document.getElementById(id + '-error');
      return { text: error.textContent, hidden: error.hidden, invalid: input.getAttribute('aria-invalid') };
    }), focus: document.activeElement.id, open: document.getElementById('entry-dialog').open
  })`);
  // Подтверждает отказ сохранения, точный текст ошибки и фокус нужного поля.
  const rejectField = async (id, value, error) => {
    await openQuantity();
    await setField(id, value);
    const before = await readState();
    const values = (await formState()).values;
    await click('save-entry');
    const after = await formState();
    assert.deepEqual(await readState(), before, id + ': ' + value);
    assert.deepEqual(after.values, values);
    assert.equal(after.open, true);
    assert.equal(after.focus, id);
    assert.deepEqual(after.errors[fieldIds.indexOf(id)], { text: error, hidden: false, invalid: 'true' });
    await click('cancel-edit');
  };

  // Воспроизводит восемь исходных случаев, включая успешную дробную цель.
  for (const [id, value, error] of [
    ['entry-name', '', emptyName], ['entry-name', '   ', emptyName],
    ['quantity-target', '-500', targetRange], ['quantity-target', '0', targetRange],
    ['quantity-target', 'abc', targetFormat], ['quantity-target', '99999999999', targetRange],
    ['entry-name', 'Я'.repeat(300), longName]
  ]) await rejectField(id, value, error);
  await openQuantity();
  await click('save-entry');
  assert.deepEqual((await readState()).entries.at(-1).quantityGoal, { target: 5.5, unit: 'литра', step: .25 });
  assert.equal((await readState()).entries.at(-1).name, 'Вода');
  await reload();
  assert.deepEqual((await readState()).entries.at(-1).quantityGoal, { target: 5.5, unit: 'литра', step: .25 });
  console.log('PASS: specification 010, all eight original cases, exact errors/focus/preserved input, decimal goal and reload');

  for (const id of ['quantity-target', 'quantity-step']) {
    const target = id === 'quantity-target';
    for (const value of ['', '   ', 'abc', 'NaN', 'Infinity', '1,2.3', '1e3', '0x10', '+5', '1 2', '0', '-0,5', '1000001']) {
      const error = !value.trim() ? (target ? 'Введите дневную цель.' : 'Введите шаг.')
        : ['0', '-0,5', '1000001'].includes(value) ? (target ? targetRange : 'Шаг должен быть больше 0 и не больше 1 000 000.')
        : (target ? targetFormat : 'Введите шаг числом с точкой или запятой.');
      await rejectField(id, value, error);
    }
  }
  await rejectField('quantity-unit', '', 'Введите единицу измерения.');
  await rejectField('quantity-unit', '   ', 'Введите единицу измерения.');
  for (const symbol of ['а', '🌿']) {
    await rejectField('quantity-unit', ` ${symbol.repeat(31)} `, 'Единица измерения должна быть не длиннее 30 символов');
  }
  await rejectField('entry-name', 'а'.repeat(101), longName);
  for (const value of ['5,5', '5.5', '0,25', '0.25', '.5', ',5', '5.', '5,', ' 2 ', '1000000']) {
    await openQuantity();
    await setField('entry-name', 'а'.repeat(100));
    await setField('quantity-target', value);
    await setField('quantity-step', value);
    await click('save-entry');
    const amount = Number(value.trim().replace(',', '.'));
    assert.deepEqual((await readState()).entries.at(-1).quantityGoal, { target: amount, unit: 'литра', step: amount });
  }
  for (const target of ['5,5', '1']) {
    await openQuantity();
    await setField('quantity-target', target);
    await setField('quantity-step', '2');
    await click('save-entry');
    assert.equal((await readState()).entries.at(-1).quantityGoal.step, 2);
  }
  await openQuantity();
  await setField('entry-name', '🌿'.repeat(100));
  await setField('quantity-unit', ' ' + '🌿'.repeat(30) + ' ');
  await click('save-entry');
  assert.equal((await readState()).entries.at(-1).name, '🌿'.repeat(100), 'Unicode code points, not UTF-16 units');
  assert.equal((await readState()).entries.at(-1).quantityGoal.unit, '🌿'.repeat(30));
  await openQuantity();
  await setField('quantity-unit', ' ' + 'а'.repeat(30) + ' ');
  await click('save-entry');
  assert.equal((await readState()).entries.at(-1).quantityGoal.unit, 'а'.repeat(30));
  await reload();
  assert.equal((await readState()).entries.at(-1).quantityGoal.unit, 'а'.repeat(30));

  await openQuantity();
  for (const [index, value] of ['', '0', '   ', 'abc'].entries()) await setField(fieldIds[index], value);
  const beforeErrors = await readState();
  await click('save-entry');
  assert.equal((await formState()).focus, 'entry-name');
  assert((await formState()).errors.every(error => !error.hidden && error.invalid === 'true'));
  await setField('quantity-target', 'abc');
  assert.equal(await text('quantity-target-error'), targetFormat);
  await setField('quantity-target', '5,5');
  const corrected = await formState();
  assert.equal(corrected.focus, 'entry-name', 'input does not move focus');
  assert.equal(corrected.errors[1].hidden, true);
  assert.equal(corrected.errors[1].invalid, null);
  assert(corrected.errors.filter((error, index) => index !== 1).every(error => !error.hidden));
  assert.deepEqual(await readState(), beforeErrors, 'input does not save');

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  for (const theme of ['light', 'dark']) {
    await change('theme-select', theme);
    assert(await evaluate(`(() => {
      const dialog = document.getElementById('entry-dialog'), rect = dialog.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && dialog.scrollWidth <= dialog.clientWidth &&
        ${JSON.stringify([...fieldIds, 'save-entry', 'close-entry'])}.every(id => {
          const r = document.getElementById(id).getBoundingClientRect();
          return r.width >= 44 && r.height >= 44 && r.left >= rect.left && r.right <= rect.right;
        }) && ${JSON.stringify(fieldIds)}.every(id => {
          const input = document.getElementById(id), error = document.getElementById(id + '-error');
          return input.getAttribute('aria-describedby').split(' ').includes(error.id) &&
            (error.hidden || (error.scrollWidth <= error.clientWidth && error.getBoundingClientRect().top >= input.getBoundingClientRect().bottom));
        });
    })()`), 'Fields, buttons and error text fit 375px in ' + theme);
  }
  assert(await evaluate(`document.getElementById('entry-form').noValidate &&
    ${JSON.stringify(fieldIds)}.every(id => document.getElementById(id).required) &&
    document.getElementById('quantity-step').getAttribute('aria-describedby').includes('quantity-hint')`));
  await setField('entry-name', 'Исправленная привычка');
  await setField('quantity-unit', 'литра');
  await setField('quantity-step', '0,25');
  assert((await formState()).errors.every(error => error.hidden && error.invalid === null));
  await click('save-entry');
  assert.equal((await readState()).entries.at(-1).name, 'Исправленная привычка');
  await openQuantity();
  for (const [index, value] of ['', '0', '   ', 'abc'].entries()) await setField(fieldIds[index], value);
  await click('save-entry');
  await change('entry-tracking', 'checkbox');
  assert((await formState()).errors.slice(1).every(error => error.hidden && error.invalid === null));
  await change('entry-tracking', 'quantity');
  assert((await formState()).errors.slice(1).every(error => error.hidden));
  await click('save-entry');
  assert.equal((await formState()).errors[2].hidden, false);
  await change('entry-type', 'task');
  assert((await formState()).errors.slice(1).every(error => error.hidden));
  await click('save-entry');
  assert.equal(await text('entry-name-error'), emptyName);
  await setField('entry-name', 'Задача');
  await click('save-entry');
  assert.equal((await readState()).entries.at(-1).type, 'task');
  await openQuantity();
  assert((await formState()).errors.every(error => error.hidden));
  await change('entry-tracking', 'checkbox');
  for (const id of fieldIds.slice(1)) await setField(id, '');
  await setField('entry-name', '');
  await click('save-entry');
  assert.equal(await text('entry-name-error'), emptyName);
  await setField('entry-name', 'Обычная привычка');
  await evaluate(`document.getElementById('save-entry').focus()`);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  assert.equal((await formState()).open, false, 'Space activates the focused submit button');
  assert.equal((await readState()).entries.at(-1).name, 'Обычная привычка');

  await openQuantity();
  await change('entry-frequency', 'weekly');
  await evaluate(`document.querySelectorAll('#weekdays input').forEach(input => input.checked = false)`);
  await click('save-entry');
  assert.equal(await text('form-error'), 'Выберите хотя бы один день недели.');
  await change('entry-type', 'task');
  await change('entry-frequency', 'once');
  await setField('entry-date', '');
  await click('save-entry');
  assert.equal(await text('form-error'), 'Выберите корректную дату разовой задачи.');
  await click('cancel-edit');

  const water = (await readState()).entries.find(entry => entry.name === 'Вода');
  const fixture = await readState();
  fixture.days['2026-11-25'] = { entries: [water], completed: [water.id], quantities: { [water.id]: 6 }, priorities: [], notes: 'Прошлый день' };
  await seed(fixture);
  const past = (await readState()).days['2026-11-25'];
  // Открывает сохранённую привычку через кнопку редактирования.
  const editWater = () => evaluate(`document.getElementById('records').open = true;
    [...document.querySelectorAll('#entry-list button')].find(button => button.getAttribute('aria-label') === 'Изменить: Вода').click()`);
  for (const symbol of ['а', '🌿']) {
    await editWater();
    const beforeUnitEdit = await readState();
    const longUnit = ' ' + symbol.repeat(31) + ' ';
    await setField('quantity-unit', longUnit);
    await click('save-entry');
    const rejected = await formState();
    assert.deepEqual(await readState(), beforeUnitEdit);
    assert.equal(rejected.open, true);
    assert.equal(rejected.focus, 'quantity-unit');
    assert.equal(rejected.values[2], longUnit);
    assert.deepEqual(rejected.errors[2], { text: 'Единица измерения должна быть не длиннее 30 символов', hidden: false, invalid: 'true' });
    await setField('quantity-unit', ' ' + symbol.repeat(30) + ' ');
    assert.deepEqual((await formState()).errors[2], { text: '', hidden: true, invalid: null });
    await click('save-entry');
    assert.equal((await readState()).entries.find(entry => entry.id === water.id).quantityGoal.unit, symbol.repeat(30));
    assert.deepEqual((await readState()).days['2026-11-25'], past);
  }
  console.log('PASS: unit length 30/31, Unicode, trim, create/edit, exact error/focus/preserved input, live correction and unchanged history');
  await editWater();
  const beforeEdit = await readState();
  await setField('quantity-target', '0');
  await click('save-entry');
  assert.deepEqual(await readState(), beforeEdit);
  assert.equal((await formState()).focus, 'quantity-target');
  await change('entry-tracking', 'checkbox');
  await click('save-entry');
  assert.equal(await text('form-error'), 'Для другого способа учёта создайте отдельную привычку.');
  await click('cancel-edit');
  await editWater();
  await setField('quantity-target', '10');
  await click('save-entry');
  await reload();
  assert.equal((await readState()).entries.find(entry => entry.id === water.id).quantityGoal.target, 10);
  assert.deepEqual((await readState()).days['2026-11-25'], past);
  await editWater();
  await evaluate(`window.validationSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) { if (key === 'my-day.entries.v1') throw Error('test quota'); return validationSetItem.call(this, key, value); }`);
  const beforeFailure = await readState();
  await setField('quantity-target', '11');
  await click('save-entry');
  assert.deepEqual(await readState(), beforeFailure);
  assert((await formState()).errors.every(error => error.hidden));
  assert.equal((await formState()).open, true);
  assert(await text('form-storage-error'));
  await evaluate('Storage.prototype.setItem = window.validationSetItem');
  await click('cancel-edit');
  const legacy = await readState();
  legacy.entries.find(entry => entry.id === water.id).name = 'Я'.repeat(300);
  await seed(legacy);
  assert.equal((await readState()).entries.find(entry => entry.id === water.id).name.length, 300);
  await evaluate(`document.getElementById('records').open = true;
    [...document.querySelectorAll('#entry-list button')].find(button => button.getAttribute('aria-label') === 'Изменить: ' + 'Я'.repeat(300)).click()`);
  assert.equal((await formState()).values[0], 'Я'.repeat(300));
  const beforeLegacySave = await readState();
  await click('save-entry');
  assert.equal(await text('entry-name-error'), longName);
  assert.deepEqual(await readState(), beforeLegacySave);
  await click('cancel-edit');
  assert.deepEqual(await evaluate('window.testErrors'), []);
  assert.equal(await evaluate(`/NaN|undefined|null/.test(document.body.innerText)`), false);
  console.log('PASS: specification 010 decimal boundaries/formats, simultaneous errors/input/reset/modes, keyboard submit, schedule, edit/history/storage failure, both themes at 375px, no JavaScript errors');
  await change('theme-select', 'light');
  await send('Emulation.clearDeviceMetricsOverride');
  await seed({ categories: [], entries: [] });
};
