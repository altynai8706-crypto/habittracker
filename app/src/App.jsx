import { useEffect, useRef, useState } from 'react'
import { Button } from './components/ui/button'
import { Card, CardContent } from './components/ui/card'
import ProfilePanel from './components/ProfilePanel.jsx'
import EntriesPanel from './components/EntriesPanel.jsx'
import TodayPanel from './components/TodayPanel.jsx'
import DayGoals from './components/DayGoals.jsx'
import DayNotes from './components/DayNotes.jsx'
import DaySummary from './components/DaySummary.jsx'
import HistoryPanel from './components/HistoryPanel.jsx'
import BackupPanel from './components/BackupPanel.jsx'
import { formatDate, localDate } from './lib/dates.js'
import { greetingFor, quoteFor, tips } from './lib/content.js'
import { dayState, withToday } from './lib/day.js'

// Собирает оболочку My Day и связывает профиль с защищённым локальным хранилищем.
export default function App({ store }) {
  const [appearance, setAppearance] = useState(store.initial.appearance)
  const [entries, setEntries] = useState(store.initial.entries)
  const [entriesExpanded, setEntriesExpanded] = useState(false)
  const [notesExpanded, setNotesExpanded] = useState(false)
  const [historyExpanded, setHistoryExpanded] = useState(false)
  const entriesRef = useRef(entries)
  const unsavedNotes = useRef(new Map())
  const unsavedReflections = useRef(new Map())
  const [error, setError] = useState(store.error)
  const [conflict, setConflict] = useState(false)
  const [clock, setClock] = useState(() => ({ date: localDate(), hour: new Date().getHours(), tip: Math.floor(Math.random() * tips.length) }))

  // Сохраняет записи до обновления списка и оставляет черновик при отказе.
  function saveEntries(next) {
    const prepared = withToday(next, localDate())
    const result = store.save('entries', prepared)
    if (result.ok) { entriesRef.current = prepared; setEntries(prepared); setError(store.error) }
    else setError(result.error)
    return result
  }

  // Не позволяет действию со вчерашней строки изменить новый день.
  function saveDay(date, nextDay) {
    if (date !== localDate()) return { ok: false, error: 'Начался новый день. Черновик оставлен с исходной датой; повторите действие в новом плане.' }
    const current = entriesRef.current
    return saveEntries({ ...current, days: { ...current.days, [date]: nextDay } })
  }

  // Повторяет сохранение заметки за её исходную дату без пересчёта прошлого плана.
  function saveNote(date, text) {
    const current = entriesRef.current
    unsavedNotes.current.set(date, text)
    const result = saveEntries({ ...current, days: { ...current.days, [date]: { ...dayState(current, date), notes: text } } })
    if (result.ok) unsavedNotes.current.delete(date)
    return result
  }

  // Записывает рефлексию за исходную неделю, сохраняя независимые снимки дней.
  function saveReflection(week, fields) {
    const current = entriesRef.current
    unsavedReflections.current.set(week, fields)
    const result = saveEntries({ ...current, reflections: { ...current.reflections, [week]: { ...fields } } })
    if (result.ok) unsavedReflections.current.delete(week)
    return result
  }

  // Повторяет сохранение всех текстовых черновиков перед резервным копированием.
  function flushTexts() {
    for (const [date, text] of unsavedNotes.current) {
      const result = saveNote(date, text)
      if (!result.ok) { setNotesExpanded(true); return { ok: false, error: 'Заметка не сохранена. Экспорт и замена остановлены. ' + result.error } }
    }
    for (const [week, fields] of unsavedReflections.current) {
      const result = saveReflection(week, fields)
      if (!result.ok) { setHistoryExpanded(true); return { ok: false, error: 'Рефлексия не сохранена. Экспорт и замена остановлены. ' + result.error } }
    }
    return { ok: true }
  }

  useEffect(() => {
    // Создаёт реальный снимок при открытии и смене суток, сохраняя старые даты.
    function captureToday() {
      const current = entriesRef.current
      const next = withToday(current, localDate())
      if (JSON.stringify(next) === JSON.stringify(current)) return
      const result = store.save('entries', next)
      if (result.ok) { entriesRef.current = next; setEntries(next) }
      else setError(result.error)
    }
    captureToday()
  }, [clock.date, store])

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

  const currentDay = { ...dayState(withToday(entries, clock.date), clock.date), date: clock.date }
  const entriesDisabled = store.blocked.entries || conflict
  const appearanceDisabled = store.blocked.appearance || conflict

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <header className="border-b border-outline bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <a href="#main" className="inline-flex min-h-12 items-center gap-2 rounded-lg font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring"><span aria-hidden="true">☀</span> My Day</a>
          <nav aria-label="Разделы" className="flex flex-wrap gap-2">
            {[['today', 'Мой день'], ['entries', 'Записи'], ['notes', 'Заметки'], ['history', 'История']].map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => { if (id === 'entries') setEntriesExpanded(true); if (id === 'notes') setNotesExpanded(true); if (id === 'history') setHistoryExpanded(true) }} className="inline-flex min-h-12 items-center rounded-lg px-4 text-sm hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring">{label}</a>)}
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
        <DaySummary day={currentDay} appearance={appearance} />
        <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="grid min-w-0 gap-8">
            <Card className="rounded-2xl bg-secondary text-secondary-foreground"><CardContent className="grid gap-4 pt-4">
              <p aria-live="polite">Совет дня: {tips[clock.tip]}</p>
              <Button variant="outline" className="min-h-12 justify-self-start px-4" onClick={() => setClock(previous => ({ ...previous, tip: (previous.tip + 1) % tips.length }))}>Ещё совет</Button>
            </CardContent></Card>
            <div className="grid min-w-0 gap-8 md:grid-cols-2">
              <TodayPanel day={currentDay} appearance={appearance} onDay={saveDay} onSaveAppearance={saveAppearance} disabled={entriesDisabled} appearanceDisabled={appearanceDisabled} />
              <DayGoals day={currentDay} appearance={appearance} />
              <EntriesPanel state={entries} appearance={appearance} onSave={saveEntries} onSaveAppearance={saveAppearance} disabled={entriesDisabled} appearanceDisabled={appearanceDisabled} expanded={entriesExpanded} onExpand={setEntriesExpanded} />
              <DayNotes state={entries} date={clock.date} onSave={saveNote} disabled={entriesDisabled} expanded={notesExpanded} onExpand={setNotesExpanded} />
              <HistoryPanel state={entries} today={clock.date} onSaveReflection={saveReflection} disabled={entriesDisabled} expanded={historyExpanded} onExpand={setHistoryExpanded} />
              <BackupPanel store={store} onFlush={flushTexts} disabled={entriesDisabled || appearanceDisabled} />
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
