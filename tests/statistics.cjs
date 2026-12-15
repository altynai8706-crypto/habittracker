// Run with node tests/statistics.cjs. Uses installed Chrome/Edge, no packages.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'my-day-statistics-'));
  const candidates = [process.env.MY_DAY_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
  let browserPath;
  for (const candidate of candidates) {
    try { await fs.access(candidate); browserPath = candidate; break; } catch {}
  }
  assert.ok(browserPath, 'Set MY_DAY_BROWSER to an installed Chromium browser');
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  try {
    let sequence = 0;
    let sessionId;
    const pending = new Map();
    const browserErrors = [];
    const onMessage = data => {
      const result = JSON.parse(data);
      if (result.method === 'Runtime.exceptionThrown' ||
          (result.method === 'Runtime.consoleAPICalled' && result.params.type === 'error')) {
        browserErrors.push(result.params);
      }
      if (!result.id) return;
      const job = pending.get(result.id);
      if (!job) return;
      pending.delete(result.id);
      if (result.error) job.reject(Error(JSON.stringify(result.error))); else job.resolve(result.result);
    };
    let buffer = '';
    browser.stdio[4].on('data', chunk => {
      buffer += chunk.toString();
      let end;
      while ((end = buffer.indexOf('\0')) >= 0) {
        const data = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (data) onMessage(data);
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(Error(`Timed out: ${method}`)); }, 10000);
      pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); } });
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
    const targets = await send('Target.getTargets');
    const target = targets.targetInfos.find(target => target.type === 'page');
    sessionId = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Qyzylorda' });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.testNow = sessionStorage.getItem('testNow') || '2026-11-26T12:00:00+05:00';
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [window.testNow])); }
        static now() { return new NativeDate(window.testNow).getTime(); }
      };
      window.testErrors = [];
      window.addEventListener('error', event => testErrors.push(event.message));
    ` });
    const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
    const waitForPage = async () => {
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`document.readyState === 'complete' && !!document.querySelector('#week-chart li')`)) return;
        await delay(50);
      }
      throw Error('Page did not render');
    };
    await send('Page.navigate', { url });
    await waitForPage();
    const reload = async () => {
      await evaluate('window.location.reload()');
      await delay(150);
      await waitForPage();
    };
    const seed = async value => {
      await evaluate(`localStorage.setItem('my-day.entries.v1', ${JSON.stringify(JSON.stringify(value))})`);
      await reload();
    };
    const text = id => evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
    const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
    const setField = (id, value) => evaluate(`{
      const input = document.getElementById(${JSON.stringify(id)});
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }`);
    const entry = (id, extra = {}) => ({ id, type: 'habit', name: `Привычка ${id}`,
      description: '', category: 'Другое', frequency: 'daily', days: [], date: '', ...extra });
    const day = (entries, completed = []) => ({ entries, completed, priorities: [], notes: '' });
    const readState = () => evaluate(`JSON.parse(localStorage.getItem('my-day.entries.v1'))`);
    await require('./entry-validation.cjs')({ evaluate, send, setField, click, text, readState, reload, seed });
    assert.match(await text('statistics-today'), /0%/);
    assert.equal(await evaluate(`document.querySelectorAll('#week-chart li').length`), 7);

    // Basic acceptance flow through the actual form, checkboxes and reload.
    for (let i = 1; i <= 5; i++) {
      await evaluate(`document.querySelector('[data-add]').click()`);
      await setField('entry-name', `Привычка ${i}`);
      await click('save-entry');
      assert.equal((await readState()).entries.length, i, 'Created habit ' + i + ': ' + await text('form-error'));
    }
    await evaluate(`document.querySelectorAll('#today-list input[type=checkbox]')[0].click()`);
    await evaluate(`document.querySelectorAll('#today-list input[type=checkbox]')[1].click()`);
    assert.match(await text('statistics-today'), /40%/);
    assert.match(await text('ring-percent'), /40%/);
    await evaluate(`document.querySelectorAll('#today-list input[type=checkbox]')[0].click()`);
    assert.match(await text('statistics-today'), /20%/);
    await reload();
    assert.match(await text('statistics-today'), /20%/);
    assert.equal(await evaluate(`document.querySelectorAll('#habit-calendar thead th').length`), 22);
    await evaluate(`document.querySelector('#today-list input[type=checkbox]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.match(await text('statistics-today'), /40%/);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    assert.match(await text('statistics-today'), /20%/);

    // Quantity step 1: actual form, decimal configuration, mobile layout and reload.
    const beforeQuantity = await readState();
    await evaluate(`document.querySelector('[data-add]').click()`);
    await setField('entry-name', 'Вода');
    await setField('entry-tracking', 'quantity');
    await evaluate(`document.getElementById('entry-tracking').dispatchEvent(new Event('change'))`);
    await setField('quantity-target', '1,5');
    await setField('quantity-unit', ' литра ');
    await setField('quantity-step', '0.25');
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    for (const theme of ['light', 'dark']) {
      await setField('theme-select', theme);
      await evaluate(`document.getElementById('theme-select').dispatchEvent(new Event('change'))`);
      assert(await evaluate(`(() => {
        const dialog = document.getElementById('entry-dialog');
        const rect = dialog.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && dialog.scrollWidth <= dialog.clientWidth &&
          ['entry-tracking', 'quantity-target', 'quantity-unit', 'quantity-step'].every(id => {
            const r = document.getElementById(id).getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 && r.left >= rect.left && r.right <= rect.right;
          });
      })()`), 'Quantity configuration fits 375 px in ' + theme);
    }
    await setField('quantity-target', '0');
    await click('save-entry');
    assert.equal((await readState()).entries.length, 5);
    assert.equal(await text('quantity-target-error'), 'Цель должна быть больше 0 и не больше 1 000 000.');
    await setField('quantity-target', '1,5');
    await click('save-entry');
    let water = (await readState()).entries.at(-1);
    assert.deepEqual(water.quantityGoal, { target: 1.5, unit: 'литра', step: .25 });
    await reload();
    assert.deepEqual((await readState()).entries.at(-1).quantityGoal, water.quantityGoal);
    await evaluate(`document.getElementById('records').open = true;
      [...document.querySelectorAll('#entry-list button')].find(button => button.getAttribute('aria-label') === 'Изменить: Вода').click()`);
    assert.equal(await evaluate(`document.getElementById('entry-tracking').disabled && document.getElementById('entry-type').disabled`), true);
    assert.equal(await evaluate(`document.getElementById('quantity-step').value`), '0,25');
    await setField('quantity-target', '2.5');
    await click('cancel-edit');
    assert.equal((await readState()).entries.at(-1).quantityGoal.target, 1.5);
    await evaluate(`document.querySelector('[data-add]').click()`);
    await setField('entry-name', 'Ходьба');
    await setField('entry-tracking', 'quantity');
    await evaluate(`document.getElementById('entry-tracking').dispatchEvent(new Event('change'))`);
    await setField('quantity-target', '5000');
    await setField('quantity-unit', 'шагов');
    await setField('quantity-step', '500');
    await click('save-entry');
    assert.deepEqual((await readState()).entries.at(-1).quantityGoal, { target: 5000, unit: 'шагов', step: 500 });
    // Daily quantity controls in the actual DOM, keyboard submit and reload.
    const quantitySelector = `.quantity-control[data-entry-id="${water.id}"]`;
    const quantityInput = quantitySelector + ' input';
    const setQuantity = value => evaluate(`{
      const input = document.querySelector(${JSON.stringify(quantityInput)});
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }`);
    const quantityButton = action => evaluate(`document.querySelector(${JSON.stringify(quantitySelector + ' [data-quantity-action="')} + ${JSON.stringify(action)} + '"]').click()`);
    const waterAmount = async () => (await readState()).days['2026-11-26'].quantities[water.id];
    await setQuantity('0,75');
    await evaluate(`document.querySelector(${JSON.stringify(quantityInput)}).focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await waterAmount(), .75);
    for (let i = 0; i < 3; i++) await quantityButton('plus');
    assert.equal(await waterAmount(), 1.5);
    assert((await readState()).days['2026-11-26'].completed.includes(water.id));
    await quantityButton('plus');
    assert.equal(await waterAmount(), 1.75);
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(quantitySelector + ' progress')}).value`), 100);
    await reload();
    assert.equal(await waterAmount(), 1.75);
    await quantityButton('minus');
    await quantityButton('minus');
    assert.equal(await waterAmount(), 1.25);
    assert(!(await readState()).days['2026-11-26'].completed.includes(water.id));
    await setQuantity('-1');
    await quantityButton('plus');
    assert.equal(await waterAmount(), 1.25);
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(quantityInput)}).value`), '-1');
    await evaluate(`window.originalSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) {
      if (key === 'my-day.entries.v1') throw Error('test quota');
      return window.originalSetItem.call(this, key, value);
    }`);
    await setQuantity('1,5');
    await quantityButton('save');
    assert.equal(await waterAmount(), 1.25);
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(quantityInput)}).value`), '1,5');
    await evaluate('Storage.prototype.setItem = window.originalSetItem');
    await quantityButton('save');
    assert.equal(await waterAmount(), 1.5);
    for (const theme of ['light', 'dark']) {
      await setField('theme-select', theme);
      await evaluate(`document.getElementById('theme-select').dispatchEvent(new Event('change'))`);
      await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
      assert(await evaluate(`(() => {
        const row = document.querySelector(${JSON.stringify(quantitySelector)});
        return document.documentElement.scrollWidth <= innerWidth &&
          !row.closest('li').querySelector('input[type=checkbox]') &&
          [...row.querySelectorAll('button, input')].every(node => {
            const rect = node.getBoundingClientRect();
            return rect.width >= 44 && rect.height >= 44 && rect.right <= innerWidth;
          });
      })()`), 'Daily quantity controls fit 375 px in ' + theme);
    }
    console.log('PASS: daily quantity input/Enter/buttons/completion/reload/storage retry and 44 px controls at 375 px in both themes');
    const quantityHistory = (await readState()).days['2026-11-26'];
    await setQuantity('1,25');
    await evaluate(`window.testNow = '2026-11-27T00:00:01+05:00';
      document.querySelector(${JSON.stringify(quantitySelector)}).requestSubmit();`);
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(quantityInput)}).value`), '0');
    assert.deepEqual((await readState()).days['2026-11-26'], quantityHistory);
    assert.equal(await evaluate(`document.querySelector('#quantity-recovery input').value`), '1,25');
    assert.match(await text('quantity-recovery'), /2026-11-26/);
    assert(await evaluate(`Array.from(document.querySelectorAll('#habit-calendar td')).some(cell =>
      cell.title.includes('1,5 из 1,5 литра') && cell.getAttribute('aria-label') === cell.title)`));
    for (const theme of ['light', 'dark']) {
      await setField('theme-select', theme);
      await evaluate(`document.getElementById('theme-select').dispatchEvent(new Event('change'))`);
      assert(await evaluate(`(() => {
        const field = document.querySelector('#quantity-recovery input');
        const rect = field.getBoundingClientRect();
        return field.readOnly && rect.width >= 44 && rect.height >= 44 && rect.left >= 0 &&
          rect.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
      })()`), 'Dated quantity recovery fits 375 px in ' + theme);
    }
    await evaluate(`window.testNow = '2026-11-26T12:00:00+05:00'; window.dispatchEvent(new Event('focus'));`);
    assert.equal(await waterAmount(), 1.5);
    console.log('PASS: browser date guard, dated copyable draft, historical quantity tooltip/accessible label, saved-date return and recovery layout in both themes');
    await seed(beforeQuantity);
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    console.log('PASS: quantity configuration in browser, decimals/step/reload/cancel/validation, light and dark form at 375 px');

    // Editing or deleting a live record never changes an earlier snapshot.
    const original = await readState();
    original.days['2026-11-25'] = day(original.entries, [original.entries[0].id]);
    await seed(original);
    await evaluate(`document.getElementById('records').open = true`);
    await evaluate(`document.querySelector('#entry-list button').click()`);
    await setField('entry-description', 'Новое описание');
    await click('save-entry');
    assert.deepEqual((await readState()).days['2026-11-25'], original.days['2026-11-25']);
    await evaluate(`document.querySelectorAll('#entry-list button')[1].click()`);
    await click('confirm-delete');
    assert.deepEqual((await readState()).days['2026-11-25'], original.days['2026-11-25']);

    // Weighted totals, future records, missing history, deleted and duplicate names.
    const a = entry('a');
    const b = entry('b', { name: a.name });
    const task = entry('task', { type: 'task', frequency: 'once', date: '2026-11-24' });
    const future = entry('future', { type: 'task', frequency: 'once', date: '2026-11-27' });
    const later = entry('later', { frequency: 'weekly', days: [5] });
    const fixture = { categories: [], entries: [future, later], days: {
      '2026-10-01': day([a], ['a']),
      '2026-11-23': day([a], ['a']),
      '2026-11-24': day([a, b, task], ['b']),
      '2026-11-25': day([]),
      // Even stored future records must not count.
      '2026-11-27': day([future], ['future'])
    } };
    await seed(fixture);
    assert.match(await text('week-summary'), /50% · Выполнено 2 из 4/);
    assert.match(await text('week-chart'), /Ещё впереди/);
    assert.match(await text('statistics-today'), /0% · Выполнено 0 из 0/);
    assert.equal(await evaluate(`document.querySelectorAll('#habit-calendar tbody tr').length`), 3);
    assert.equal(await evaluate(`document.querySelectorAll('#habit-calendar td.habit-done').length`), 2);
    assert.ok(await evaluate(`document.querySelectorAll('#habit-calendar td.habit-unknown').length > 0`));
    assert.ok(await evaluate(`document.querySelectorAll('#habit-calendar td.habit-missed').length > 0`));
    assert.ok(await evaluate(`document.querySelectorAll('#habit-calendar td.habit-off').length > 0`));
    await click('previous-week');
    assert.match(await text('week-summary'), /По сохранённым дням/);
    await click('current-week');
    assert.equal(await evaluate(`document.getElementById('next-week').disabled`), true);

    // Reflection isolation, special characters, clearing and failure recovery.
    await evaluate(`document.getElementById('history').open = true`);
    const reflection = 'Победа <>&\nПрогулка';
    await setField('reflection-win', reflection);
    await setField('reflection-worked', 'Маленькие шаги');
    await setField('reflection-improve', 'Больше отдыха');
    await click('previous-week');
    assert.equal(await evaluate(`document.getElementById('reflection-win').value`), '');
    await setField('reflection-win', 'Прошлая неделя');
    await click('current-week');
    assert.equal(await evaluate(`document.getElementById('reflection-win').value`), reflection);
    await reload();
    assert.equal(await evaluate(`document.getElementById('reflection-win').value`), reflection);
    await setField('reflection-improve', '');
    await reload();
    assert.equal((await readState()).reflections['2026-11-23'].improve, '');
    await evaluate(`window.realSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function() { throw Error('Quota'); }`);
    await setField('reflection-win', 'Несохранённая победа');
    assert.match(await text('reflection-status'), /несохранённый/);
    assert.equal((await readState()).reflections['2026-11-23'].win, reflection);
    await click('previous-week');
    assert.equal(await evaluate(`document.getElementById('reflection-recovery').hidden`), false);
    assert.match(await evaluate(`document.getElementById('reflection-recovery-text').value`), /Несохранённая победа/);
    await evaluate('Storage.prototype.setItem = window.realSetItem');
    await click('retry-reflections');
    assert.equal((await readState()).reflections['2026-11-23'].win, 'Несохранённая победа');
    assert.deepEqual((await readState()).days['2026-10-01'], fixture.days['2026-10-01']);

    // A Monday rollover retains failed drafts under their original week.
    await click('current-week');
    await evaluate(`Storage.prototype.setItem = function() { throw Error('Quota'); }`);
    await setField('reflection-worked', 'Перед сменой недели');
    await evaluate(`window.testNow = '2026-11-30T00:00:01+05:00'; window.dispatchEvent(new Event('focus'));`);
    assert.match(await text('week-range'), /30 нояб/);
    assert.equal(await evaluate(`document.getElementById('reflection-worked').value`), '');
    assert.match(await evaluate(`document.getElementById('reflection-recovery-text').value`), /Перед сменой недели/);
    await evaluate('Storage.prototype.setItem = window.realSetItem');
    await click('retry-reflections');
    assert.equal((await readState()).reflections['2026-11-23'].worked, 'Перед сменой недели');
    await setField('reflection-worked', 'Новая неделя');
    assert.equal((await readState()).reflections['2026-11-30'].worked, 'Новая неделя');

    // Small-screen geometry, full calendar and controls; capture visual evidence.
    await evaluate(`window.testNow = '2026-11-26T12:00:00+05:00'; window.dispatchEvent(new Event('focus'));`);
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await evaluate(`document.getElementById('history').open = true`);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= 375'), true);
    assert.equal(await evaluate(`document.querySelector('#habit-calendar tbody tr').children.length`), 22);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('button, textarea, select, input:not([type=checkbox])'))
      .filter(el => el.getClientRects().length).every(el => el.getBoundingClientRect().height >= 44)`), true);
    assert.equal(await evaluate(`document.getElementById('habit-calendar').scrollWidth > document.getElementById('habit-calendar').clientWidth`), true);
    await evaluate(`document.getElementById('statistics-title').scrollIntoView()`);
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    const screenshotPath = path.join(os.tmpdir(), 'my-day-statistics-mobile.png');
    await fs.writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));
    console.log('Mobile screenshot:', screenshotPath);
    await evaluate(`document.getElementById('calendar-title').scrollIntoView();
      document.getElementById('habit-calendar').focus();`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
    assert.equal(await evaluate(`getComputedStyle(document.getElementById('habit-calendar')).outlineStyle !== 'none'`), true);
    const calendarScreenshot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(os.tmpdir(), 'my-day-calendar-mobile.png'), Buffer.from(calendarScreenshot.data, 'base64'));
    assert.deepEqual(await evaluate('window.testErrors'), []);

    // Local year boundary and Sunday scheduling, including fallback input at rollover.
    await evaluate(`window.testNow = '2026-12-31T23:59:59+05:00'; window.dispatchEvent(new Event('focus'));`);
    assert.match(await text('week-range'), /28 дек.*3 янв/s);
    await setField('reflection-win', 'Победа года');
    await evaluate(`window.testNow = '2027-01-01T00:00:01+05:00'; window.dispatchEvent(new Event('focus'));`);
    assert.equal(await evaluate(`document.getElementById('reflection-win').value`), 'Победа года');
    assert.match(await text('calendar-range'), /12 дек.*1 янв/s);
    await evaluate(`window.testNow = '2027-01-03T12:00:00+05:00';
      sessionStorage.setItem('testNow', window.testNow); window.dispatchEvent(new Event('focus'));`);
    await seed({ categories: [], entries: [entry('sunday', { frequency: 'weekly', days: [0] }),
      entry('monday', { frequency: 'weekly', days: [1] })] });
    assert.match(await text('statistics-today'), /Выполнено 0 из 1/);
    await setField('reflection-win', 'Воскресенье');
    await evaluate(`window.testNow = '2027-01-04T00:00:01+05:00';
      const field = document.getElementById('reflection-win');
      field.value += 'Новый ввод';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Новый ввод', inputType: 'insertText' }));`);
    assert.equal((await readState()).reflections['2026-12-28'].win, 'Воскресенье');
    assert.equal((await readState()).reflections['2027-01-04'].win, 'Новый ввод');
    assert.match(await text('statistics-today'), /Выполнено 0 из 1/);
    assert.equal(await evaluate(`document.querySelectorAll('#habit-calendar thead th').length`), 22);

    // Release checks: real image decoding, theme/profile/mood persistence and backup UI.
    await evaluate(`sessionStorage.setItem('testNow', window.testNow);
      const theme = document.getElementById('theme-select');
      theme.value = 'dark'; theme.dispatchEvent(new Event('change'));
      document.getElementById('edit-profile').click();
      document.getElementById('profile-input').value = 'Тестовый профиль';`);
    await evaluate(`(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 12; canvas.height = 8;
      const context = canvas.getContext('2d'); context.fillStyle = '#7ca287'; context.fillRect(0,0,12,8);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const transfer = new DataTransfer(); transfer.items.add(new File([blob], 'synthetic-test.png', { type: 'image/png' }));
      const input = document.getElementById('photo-file'); input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`!document.getElementById('save-profile').disabled && !document.getElementById('photo-preview').hidden`)) break;
      await delay(30);
    }
    assert.equal(await evaluate(`document.getElementById('photo-preview').hidden`), false);
    await click('save-profile');
    await evaluate(`document.querySelector('[data-mood="3"]').click()`);
    await reload();
    assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'dark');
    assert.equal(await text('profile-name'), 'Тестовый профиль');
    assert.equal(await text('mood-label'), 'Хорошо');
    assert.equal(await evaluate(`document.getElementById('profile-photo').naturalWidth`), 256);
    assert.equal(await evaluate(`document.querySelector('[data-mood="3"]').getAttribute('aria-pressed')`), 'true');
    await evaluate(`document.getElementById('mood-history').open = true;
      const period = document.getElementById('mood-period'); period.value = 'month'; period.dispatchEvent(new Event('change'));`);
    assert.equal(await evaluate(`document.querySelectorAll('#mood-history-grid [data-date]').length`), 31);
    assert.match(await evaluate(`document.querySelector('#mood-history-grid [data-date="2027-01-04"]').getAttribute('aria-label')`), /Хорошо/);
    await evaluate(`document.getElementById('backup-panel').open = true;
      window.beforeImport = {
        main: localStorage.getItem('my-day.entries.v1'),
        settings: localStorage.getItem('my-day.appearance.v2')
      };
      const appearance = JSON.parse(beforeImport.settings); appearance.name = 'Тест после импорта';
      window.importText = JSON.stringify({ format: 'my-day-backup', version: 1, exportedAt: new Date().toISOString(),
        data: { entries: JSON.parse(beforeImport.main), appearance } });
      const transfer = new DataTransfer(); transfer.items.add(new File([importText], 'synthetic-backup.json', { type: 'application/json' }));
      const input = document.getElementById('import-backup'); input.files = transfer.files; input.dispatchEvent(new Event('change'));`);
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`document.getElementById('import-dialog').open`)) break;
      await delay(30);
    }
    assert.equal(await evaluate(`document.getElementById('import-dialog').open`), true);
    assert.equal(await evaluate(`localStorage.getItem('my-day.entries.v1') === beforeImport.main && localStorage.getItem('my-day.appearance.v2') === beforeImport.settings`), true);
    await click('confirm-import');
    await delay(150);
    await waitForPage();
    assert.equal(await text('profile-name'), 'Тест после импорта');
    assert.equal(await evaluate(`document.getElementById('profile-photo').naturalWidth`), 256);
    await click('restore-backup');
    assert.equal(await evaluate(`document.getElementById('import-dialog').open`), true);
    await click('confirm-import');
    await delay(150);
    await waitForPage();
    assert.equal(await text('profile-name'), 'Тестовый профиль');
    assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'dark');
    assert.equal(await text('mood-label'), 'Хорошо');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= 375'), true);
    assert.deepEqual(await evaluate('window.testErrors'), []);

    // Invalid storage must remain intact, and writing must be disabled.
    await evaluate(`localStorage.setItem('my-day.entries.v1', '{broken')`);
    await reload();
    assert.equal(await evaluate(`localStorage.getItem('my-day.entries.v1')`), '{broken');
    assert.equal(await evaluate(`document.getElementById('reflection-win').readOnly`), true);
    assert.equal(await evaluate(`document.getElementById('save-entry').disabled`), true);
    assert.deepEqual(await evaluate('window.testErrors'), []);
    assert.deepEqual(browserErrors, [], 'No uncaught exceptions or console.error across all reloads');
    console.log('PASS: real browser form/progress/F5/statistics/history/reflection/rollover/storage failure/375px; theme, generated photo decoding, profile and mood persistence; JSON file validation/confirmation/import/reload/restore; no uncaught exceptions or console.error across reloads');
    await send('Browser.close');
  } finally {
    browser.kill();
    await delay(500);
    if (path.dirname(profile) === os.tmpdir() && path.basename(profile).startsWith('my-day-statistics-')) {
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
