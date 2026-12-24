import { useEffect, useState } from 'react'
import { Button } from './components/ui/button'
import { Card, CardContent } from './components/ui/card'
import ProfilePanel from './components/ProfilePanel.jsx'
import EntriesPanel from './components/EntriesPanel.jsx'
import SectionPlaceholder from './components/SectionPlaceholder.jsx'
import { formatDate, localDate } from './lib/dates.js'
import { greetingFor, quoteFor, tips } from './lib/content.js'

const sections = [
  { id: 'today', title: 'Мой день', text: 'Здесь будет план на сегодня, отметки и количества. Этот раздел появится на шаге 3.' },
  { id: 'goals', title: 'Цели и рост', text: 'Здесь появятся прогресс привычек и растение — на шаге 3.' },
  { id: 'entries', title: 'Все записи' },
  { id: 'notes', title: 'Заметки дня', text: 'Место для мыслей о сегодняшнем дне. Сохранение заметок появится на шаге 3.' },
  { id: 'history', title: 'История и рефлексия', text: 'Недели, календарь и итоги появятся на шаге 4. История пока не рассчитывается.' },
  { id: 'backup', title: 'Резервные копии', text: 'Экспорт, импорт JSON и восстановление появятся на шаге 5. Для переноса со старой страницы понадобится JSON-копия: хранилища разных адресов раздельные.' },
]

// Собирает оболочку My Day и связывает профиль с защищённым локальным хранилищем.
export default function App({ store }) {
  const [appearance, setAppearance] = useState(store.initial.appearance)
  const [entries, setEntries] = useState(store.initial.entries)
  const [entriesExpanded, setEntriesExpanded] = useState(false)
  const [error, setError] = useState(store.error)
  const [conflict, setConflict] = useState(false)
  const [clock, setClock] = useState(() => ({ date: localDate(), hour: new Date().getHours(), tip: Math.floor(Math.random() * tips.length) }))

  // Сохраняет записи до обновления списка и оставляет черновик при отказе.
  function saveEntries(next) {
    const result = store.save('entries', next)
    if (result.ok) { setEntries(next); setError(store.error) }
    else setError(result.error)
    return result
  }

  // Сохраняет настройки до изменения экрана, возвращая ошибку открытому диалогу.
  function saveAppearance(next) {
    const result = store.save('appearance', next)
    if (result.ok) {
      setAppearance(next)
      setError(store.error)
    } else setError(result.error)
    return result
  }

  useEffect(() => {
    // Проверяет смену местных суток, часа и изменение хранилища другой вкладкой.
    function refresh() {
      const date = localDate()
      const hour = new Date().getHours()
      setClock(previous => previous.date === date && previous.hour === hour ? previous : { date, hour, tip: previous.date === date ? previous.tip : Math.floor(Math.random() * tips.length) })
      const message = store.check()
      if (message) { setError(message); setConflict(true) }
    }
    // Реагирует только на ключи My Day и очистку хранилища.
    function storageChanged(event) {
      if (event.key === null || event.key.startsWith('my-day.')) refresh()
    }
    const timer = window.setInterval(refresh, 1000)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', storageChanged)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', storageChanged)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [store])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    // Применяет выбранную тему и реагирует на изменение системной темы.
    function applyTheme() {
      const dark = appearance.theme === 'dark' || (appearance.theme === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    }
    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [appearance.theme])

  useEffect(() => { document.title = 'My Day — мой день' }, [])

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <header className="border-b border-outline bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <a href="#main" className="inline-flex min-h-12 items-center gap-2 rounded-lg font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring"><span aria-hidden="true">☀</span> My Day</a>
          <nav aria-label="Разделы" className="flex flex-wrap gap-2">
            {[['today', 'Мой день'], ['entries', 'Записи'], ['notes', 'Заметки'], ['history', 'История']].map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => { if (id === 'entries') setEntriesExpanded(true) }} className="inline-flex min-h-12 items-center rounded-lg px-4 text-sm hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring">{label}</a>)}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-8">
        {error && <div role="alert" className="rounded-xl border border-destructive bg-card p-4 text-sm leading-relaxed text-destructive">{error}</div>}
        <div className="min-w-0">
          <p className="mb-2 text-sm text-muted-foreground">{formatDate(clock.date)}</p>
          <h1 className="break-words text-3xl font-semibold leading-tight">{greetingFor(clock.hour)}{appearance.name ? `, ${appearance.name}` : ''}!</h1>
          <p className="mt-4 text-muted-foreground">Немного внимания тому, что важно сегодня.</p>
        </div>
        <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid min-w-0 gap-8">
            <Card className="rounded-2xl bg-secondary text-secondary-foreground"><CardContent className="grid gap-4 pt-4">
              <p aria-live="polite">Совет дня: {tips[clock.tip]}</p>
              <Button variant="outline" className="min-h-12 justify-self-start px-4" onClick={() => setClock(previous => ({ ...previous, tip: (previous.tip + 1) % tips.length }))}>Ещё совет</Button>
            </CardContent></Card>
            <div className="grid min-w-0 gap-8 md:grid-cols-2">
              {sections.map(section => section.id === 'entries' ? <EntriesPanel key={section.id} state={entries} appearance={appearance} onSave={saveEntries} onSaveAppearance={saveAppearance} disabled={store.blocked.entries || conflict} appearanceDisabled={store.blocked.appearance || conflict} expanded={entriesExpanded} onExpand={setEntriesExpanded} /> : <SectionPlaceholder key={section.id} id={section.id} title={section.title}>
                <p>{section.text}</p>
              </SectionPlaceholder>)}
            </div>
          </div>
          <aside className="grid min-w-0 gap-8" aria-label="Профиль и настроение">
            <ProfilePanel appearance={appearance} today={clock.date} onSave={saveAppearance} disabled={store.blocked.appearance || conflict} />
            <blockquote className="rounded-2xl border border-outline p-4 text-sm leading-relaxed text-muted-foreground">{quoteFor(clock.date)}</blockquote>
          </aside>
        </div>
        <p className="text-sm text-muted-foreground">Всё сохраняется только в этом браузере.</p>
      </main>
    </div>
  )
}
