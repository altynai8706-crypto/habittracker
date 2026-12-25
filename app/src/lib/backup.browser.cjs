// Запуск: node app/src/lib/backup.browser.cjs при работающем Vite на 127.0.0.1:5173.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')

// Даёт React завершить обновление интерфейса перед наблюдением результата.
function delay(milliseconds = 120) { return new Promise(resolve => setTimeout(resolve, milliseconds)) }

// Вычисляет контраст двух цветов sRGB из токенов темы по формуле WCAG.
function contrast(foreground, background) {
  // Переводит три канала цвета в относительную яркость.
  function luminance(color) {
    const channels = color.trim().replace('#', '').match(/../g).map(channel => Number.parseInt(channel, 16) / 255).map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
  }
  const values = [luminance(foreground), luminance(background)].sort((first, second) => second - first)
  return (values[0] + .05) / (values[1] + .05)
}

// Проверяет настоящий React в отдельном временном профиле без пользовательских данных.
async function main() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'my-day-react-backup-'))
  const downloads = path.join(profile, 'downloads')
  await fs.mkdir(downloads)
  const browserPath = process.env.MY_DAY_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  try {
    let sequence = 0
    let sessionId
    let buffer = ''
    const pending = new Map()
    const errors = []
    browser.stdio[4].on('data', chunk => {
      buffer += chunk.toString()
      let end
      while ((end = buffer.indexOf('\0')) >= 0) {
        const message = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (message.method === 'Runtime.exceptionThrown' || (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')) errors.push(message.params)
        const job = pending.get(message.id)
        if (job) {
          pending.delete(message.id)
          if (message.error) job.reject(Error(JSON.stringify(message.error)))
          else job.resolve(message.result)
        }
      }
    })
    // Посылает команду только отдельному тестовому браузеру.
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence
        const timer = setTimeout(() => { pending.delete(id); reject(Error(`Timed out: ${method}`)) }, 10000)
        pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
        browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
      })
    }
    // Выполняет наблюдение или действие в тестовой странице.
    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })
      if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails))
      return result.result.value
    }
    // Дожидается проверяемого состояния после загрузки или события React.
    async function waitFor(expression) {
      for (let attempt = 0; attempt < 80; attempt += 1) {
        if (await evaluate(expression)) return
        await delay(50)
      }
      throw Error(`Не дождались: ${expression}`)
    }
    // Нажимает видимую кнопку по точному русскому тексту.
    async function click(label) {
      assert(await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(label)} && button.getClientRects().length); if (!button || button.disabled) return false; button.click(); return true })()`), `Кнопка ${label}`)
      await delay()
    }
    // Меняет управляемое поле через настоящий input/change React.
    async function field(id, value) {
      await evaluate(`(() => { const input = document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`)
      await delay()
    }
    // Перезагружает приложение, сохраняя только тестовое localStorage.
    async function reload() {
      await send('Page.reload')
      await delay(250)
      await waitFor(`!!document.querySelector('#backup button')`)
    }
    // Передаёт настоящий File в обработчик выбора копии.
    async function choose(text, size = null) {
      await evaluate(`(() => { const transfer = new DataTransfer(); const file = new File([${JSON.stringify(text)}], 'test.json', {type:'application/json'}); ${size ? `Object.defineProperty(file, 'size', {value:${size}});` : ''} transfer.items.add(file); const input = document.getElementById('backup-file'); input.files = transfer.files; input.dispatchEvent(new Event('change', {bubbles:true})); })()`)
      await delay(250)
    }
    // Читает две группы, не включая служебные ключи.
    async function read() { return evaluate(`({entries:JSON.parse(localStorage.getItem('my-day.entries.v1')),appearance:JSON.parse(localStorage.getItem('my-day.appearance.v2'))})`) }

    const targets = await send('Target.getTargets')
    const target = targets.targetInfos.find(item => item.type === 'page')
    sessionId = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Qyzylorda' })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const NativeDate = Date;
      window.testNow = '2026-12-25T12:00:00+05:00';
      window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [window.testNow])); } static now() { return new NativeDate(window.testNow).getTime(); } };
      window.failWrites = false;
      const nativeSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key,value) { if (window.failWrites && key.startsWith('my-day.')) throw Error('Injected quota'); return nativeSet.call(this,key,value); };
    ` })
    await send('Page.navigate', { url: 'http://127.0.0.1:5173' })
    await waitFor(`!!document.querySelector('#backup button')`)
    assert.equal(await evaluate(`document.querySelectorAll('#today li').length`), 0)
    const original = await evaluate(`(() => {
      const habits = Array.from({length:5}, (_,index)=>({id:'h'+index,name:'Привычка '+index,type:'habit',description:'Описание',category:'Другое',frequency:'daily',days:[],date:''}));
      const data = {entries:{categories:[],entries:habits},appearance:{version:2,name:'Профиль А',theme:'light'}};
      localStorage.setItem('my-day.entries.v1',JSON.stringify(data.entries)); localStorage.setItem('my-day.appearance.v2',JSON.stringify(data.appearance)); return data;
    })()`)
    await reload()
    await click('Добавить запись')
    await evaluate(`document.querySelector('[role="dialog"] form').requestSubmit()`)
    await delay()
    assert.equal(await evaluate(`document.activeElement.id`), 'entry-name')
    await field('entry-name', 'Тестовая вода')
    await field('entry-tracking', 'quantity')
    await field('entry-target', '0')
    await field('entry-unit', ' ')
    await evaluate(`document.querySelector('[role="dialog"] form').requestSubmit()`)
    await delay()
    assert.equal(await evaluate(`document.activeElement.id`), 'entry-target')
    assert.equal(await evaluate(`document.getElementById('entry-name').value`), 'Тестовая вода')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await delay(250)
    assert.equal((await read()).entries.entries.length, 5)
    await click('Выполнить')
    await click('Выполнить')
    assert.match(await evaluate(`document.querySelector('#today').textContent`), /40%/)
    await click('Снять отметку')
    assert.match(await evaluate(`document.querySelector('#today').textContent`), /20%/)
    await reload()
    assert.match(await evaluate(`document.querySelector('#today').textContent`), /20%/)
    await click('Открыть копии')
    await click('Экспорт JSON')
    await delay(300)
    const filenames = await fs.readdir(downloads)
    assert(filenames.some(name => name.endsWith('.json')))
    const exported = JSON.parse(await fs.readFile(path.join(downloads, filenames.find(name => name.endsWith('.json'))), 'utf8'))
    assert.equal(exported.format, 'my-day-backup')
    assert.deepEqual(exported.data, await read())
    assert.deepEqual(Object.keys(exported.data).sort(), ['appearance', 'entries'])

    const imported = await evaluate(`(() => {
      const water = {id:'water',name:'Вода',type:'habit',description:'Пить воду',category:'Своя',frequency:'daily',days:[],date:'',quantityGoal:{target:1.5,step:0.25,unit:'л'}};
      const task = {id:'task',name:'Прошлая задача',type:'task',description:'',category:'Другое',frequency:'once',days:[],date:'2026-12-24'};
      const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
      return {entries:{categories:['Своя'],entries:[water],extra:'keep',days:{'2026-12-24':{entries:[water,task],completed:['water','task'],priorities:['task'],quantities:{water:1.75},notes:'Прошлая заметка'}},reflections:{'2026-12-21':{win:'Победа',worked:'Получилось',improve:'Попробовать'}}},appearance:{version:2,name:'Профиль Б',photo:canvas.toDataURL('image/jpeg'),theme:'dark',moods:{'2026-12-24':4},started:{'2026-12-24':['water']},categoryStyles:{'Своя':{color:'mint',icon:'drop'}}}};
    })()`)
    const text = JSON.stringify({ format: 'my-day-backup', version: 1, exportedAt: new Date().toISOString(), data: imported })
    const before = await read()
    await choose(text)
    await waitFor(`!!document.querySelector('[role="dialog"]')`)
    assert.match(await evaluate(`document.querySelector('[role="dialog"]').textContent`), /Записей: 1. Дней истории: 1/)
    await click('Отменить')
    await delay(200)
    assert.deepEqual(await read(), before)
    assert.equal(await evaluate(`document.activeElement.textContent`), 'Импорт JSON')
    await choose(text)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await delay(200)
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false)
    assert.deepEqual(await read(), before)
    await choose(text)
    await click('Заменить данные')
    await waitFor(`document.querySelector('h1')?.textContent.includes('Профиль Б')`)
    let after = await read()
    assert.deepEqual(after.appearance, imported.appearance)
    assert.deepEqual(after.entries.days['2026-12-24'], imported.entries.days['2026-12-24'])
    assert.deepEqual(after.entries.reflections, imported.entries.reflections)
    assert.deepEqual(after.entries.entries, imported.entries.entries)
    assert.deepEqual(after.entries.categories, imported.entries.categories)
    assert.equal(after.entries.extra, 'keep')
    assert(await evaluate(`document.querySelector('img[alt="Ваше фото"]').complete && document.querySelector('img[alt="Ваше фото"]').naturalWidth === 256`))
    await reload()
    assert.deepEqual(await read(), after)
    for (let step = 0; step < 6; step += 1) await click('+')
    assert.equal((await read()).entries.days['2026-12-25'].quantities.water, 1.5)
    assert.deepEqual((await read()).entries.days['2026-12-25'].completed, ['water'])
    await click('+')
    assert.equal((await read()).entries.days['2026-12-25'].quantities.water, 1.75)
    await click('−')
    await click('−')
    assert.deepEqual((await read()).entries.days['2026-12-25'].completed, [])
    await field('quantity-water', 'abc')
    await click('Сохранить')
    assert.equal(await evaluate(`document.getElementById('quantity-water').value`), 'abc')
    assert.equal((await read()).entries.days['2026-12-25'].quantities.water, 1.25)
    await field('quantity-water', '1,75')
    await evaluate(`document.getElementById('quantity-water').closest('form').requestSubmit()`)
    await delay()
    after = await read()
    assert.equal(after.entries.days['2026-12-25'].quantities.water, 1.75)
    assert.deepEqual(after.entries.days['2026-12-24'], imported.entries.days['2026-12-24'])
    const reactFullText = await evaluate(`(async () => (await import('/src/lib/backup.js')).stringifyBackup({entries:JSON.parse(localStorage.getItem('my-day.entries.v1')),appearance:JSON.parse(localStorage.getItem('my-day.appearance.v2'))}))()`)
    await field('quantity-water', '0,75')
    await evaluate(`window.testNow='2026-12-26T00:01:00+05:00'; window.dispatchEvent(new Event('focus'))`)
    await delay()
    await waitFor(`document.body.textContent.includes('2026-12-25') && document.getElementById('quantity-water').value==='0'`)
    assert.equal((await read()).entries.days['2026-12-26'].quantities?.water ?? 0, 0)
    assert.deepEqual((await read()).entries.days['2026-12-25'], after.entries.days['2026-12-25'])
    assert(await evaluate(`[...document.querySelectorAll('#today input, #today textarea')].some(input=>input.readOnly && input.value==='0,75')`))
    await evaluate(`window.testNow='2026-12-25T12:00:00+05:00'; window.dispatchEvent(new Event('focus'))`)
    await delay()
    await click('Открыть копии')
    await click('Восстановить прежние данные')
    await click('Отменить')
    await delay(200)
    assert.equal(await evaluate(`document.activeElement.textContent`), 'Восстановить прежние данные')
    await click('Восстановить прежние данные')
    await click('Восстановить данные')
    await waitFor(`document.querySelector('h1')?.textContent.includes('Профиль А')`)
    assert.deepEqual(await read(), before)
    assert.deepEqual(await evaluate(`JSON.parse(JSON.parse(localStorage.getItem('my-day.backup.previous.v1')).data.appearance)`), imported.appearance)
    await click('Открыть копии')
    for (const bad of ['{broken', text.replace('"version":1', '"version":99'), text.replace('"water","task"', '"task"')]) {
      await choose(bad)
      assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false)
      assert.deepEqual(await read(), before)
    }
    await choose('{}', 10 * 1024 * 1024 + 1)
    assert.match(await evaluate(`document.querySelector('#backup').textContent`), /не более 10 МиБ/)
    assert.deepEqual(await read(), before)
    await choose(text)
    await evaluate(`window.failWrites=true`)
    await click('Заменить данные')
    assert.match(await evaluate(`document.querySelector('[role="dialog"]').textContent`), /не изменены/)
    assert.deepEqual(await read(), before)
    await evaluate(`window.failWrites=false`)
    await click('Отменить')
    await delay(200)

    await click('Открыть историю')
    await evaluate(`window.failWrites=true`)
    await field('reflection-win', 'Несохранённая победа')
    await click('Экспорт JSON')
    assert.match(await evaluate(`document.querySelector('#backup').textContent`), /Рефлексия не сохранена/)
    await choose(text)
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false)
    assert.equal(await evaluate(`document.getElementById('reflection-win').value`), 'Несохранённая победа')
    await evaluate(`window.failWrites=false`)
    await click('Экспорт JSON')
    assert.equal((await read()).entries.reflections['2026-12-21'].win, 'Несохранённая победа')
    assert.equal(await evaluate(`document.querySelectorAll('[id^="reflection-draft-"]').length`), 0)
    await click('Открыть заметки')
    await evaluate(`window.failWrites=true`)
    await field('day-notes', 'Несохранённая заметка')
    await choose(text)
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false)
    assert.match(await evaluate(`document.querySelector('#backup').textContent`), /Заметка не сохранена/)
    await evaluate(`window.failWrites=false`)
    await click('Экспорт JSON')
    assert.equal((await read()).entries.days['2026-12-25'].notes, 'Несохранённая заметка')
    assert.equal(await evaluate(`document.querySelectorAll('[id^="note-draft-"]').length`), 0)

    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    for (const theme of ['light', 'dark']) {
      await field('theme-select', theme)
      const colors = await evaluate(`Object.fromEntries(['surface','container','on-surface','primary','on-primary','secondary','muted-text','error'].map(name=>[name,getComputedStyle(document.documentElement).getPropertyValue('--'+name)]))`)
      for (const [foreground, background] of [['on-surface', 'surface'], ['on-surface', 'container'], ['on-surface', 'secondary'], ['muted-text', 'surface'], ['muted-text', 'container'], ['primary', 'surface'], ['primary', 'container'], ['on-primary', 'primary'], ['error', 'container']]) assert(contrast(colors[foreground], colors[background]) >= 4.5, `${theme}: ${foreground}/${background}`)
      assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`))
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('button,input:not([type=file]),select,textarea,a[href]')).filter(element=>element.getClientRects().length && !element.closest('[hidden]')).filter(element=>{const rect=element.getBoundingClientRect(); return rect.width<44 || rect.height<44}).map(element=>element.textContent||element.id)`), [])
      await choose(text)
      assert(await evaluate(`(() => {const rect=document.querySelector('[role="dialog"]').getBoundingClientRect();return rect.left>=0 && rect.right<=innerWidth})()`))
      assert(await evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(document.querySelector('[role="dialog"]')).animationName==='none' && getComputedStyle(document.querySelector('[role="dialog"]')).transitionDuration==='0s'`))
      assert.equal(await evaluate(`document.activeElement.textContent`), 'Отменить')
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab' })
      assert(await evaluate(`!!document.activeElement.closest('[role="dialog"]')`))
      await click('Отменить')
      await delay(200)
      const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await fs.writeFile(path.join(profile, `375-${theme}.png`), Buffer.from(screenshot.data, 'base64'))
    }
    await choose(text)
    // Изменяет настройки настоящая вторая вкладка того же тестового профиля.
    const second = await send('Target.createTarget', { url: 'http://127.0.0.1:5173' })
    const firstSession = sessionId
    sessionId = (await send('Target.attachToTarget', { targetId: second.targetId, flatten: true })).sessionId
    await waitFor(`!!document.querySelector('#backup button')`)
    await field('theme-select', 'system')
    sessionId = firstSession
    await delay(1100)
    assert.match(await evaluate(`document.body.textContent`), /другой вкладке/)
    assert(await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent==='Заменить данные').disabled`))
    assert.equal((await read()).appearance.theme, 'system')

    // Проверяет обратный импорт настоящим интерфейсом корневой страницы в том же изолированном профиле.
    const legacy = await send('Target.createTarget', { url: 'about:blank' })
    sessionId = (await send('Target.attachToTarget', { targetId: legacy.targetId, flatten: true })).sessionId
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Network.enable')
    await send('Network.setBlockedURLs', { urls: ['https://*'] })
    await send('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../../../index.html')).href })
    await waitFor(`!!document.getElementById('import-backup') && !!window.MyDayBackup`)
    await evaluate(`(() => {const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(reactFullText)}],'react.json',{type:'application/json'})); const input=document.getElementById('import-backup');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`)
    await waitFor(`document.getElementById('import-dialog').open`)
    await evaluate(`document.getElementById('confirm-import').click()`)
    await delay(350)
    await waitFor(`JSON.parse(localStorage.getItem('my-day.appearance.v2'))?.name==='Профиль Б' && !document.getElementById('import-dialog').open && document.getElementById('theme-select').value==='dark'`)
    assert.deepEqual(await read(), JSON.parse(reactFullText).data)
    await evaluate(`(() => {const nativeCreate=URL.createObjectURL;URL.createObjectURL=blob=>{window.testExportBlob=blob;return nativeCreate.call(URL,blob)}})()`)
    await evaluate(`document.getElementById('export-backup').click()`)
    await waitFor(`!!window.testExportBlob`)
    const legacyText = await evaluate(`window.testExportBlob.text()`)
    assert.deepEqual(JSON.parse(legacyText).data, JSON.parse(reactFullText).data)
    sessionId = firstSession
    await reload()
    await click('Открыть копии')
    await choose(legacyText)
    await click('Заменить данные')
    await waitFor(`document.querySelector('h1')?.textContent.includes('Профиль Б')`)
    assert.deepEqual(await read(), JSON.parse(reactFullText).data)
    assert.deepEqual(errors, [])
    assert.equal(original.entries.entries.length, 5)
    console.log(`PASS: React 40% → 20%/F5, forms/errors, quantities/steps/invalid draft/local midnight, real JSON download, File import/preview/cancel/Escape/focus, full groups/photo/history, restore checkpoint/F5, invalid/version/quantity/size, quota/retry, unsaved notes/reflection guards, two tabs, 375 px light/dark/44px, Dialog keyboard and reduced motion, actual legacy UI import/export → React. Screenshots: ${profile}`)
  } finally { browser.kill() }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
