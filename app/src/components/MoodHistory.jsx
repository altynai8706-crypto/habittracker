import { useState } from 'react'
import { Button } from './ui/button'
import { dateObject, formatDate, localDate, shiftDate, weekStart } from '../lib/dates.js'
import { moods } from '../lib/content.js'

// Показывает только сохранённые настроения с навигацией по неделям и месяцам.
export default function MoodHistory({ savedMoods, today }) {
  const [period, setPeriod] = useState('week')
  const [anchor, setAnchor] = useState(today)
  const first = period === 'week' ? weekStart(anchor) : `${anchor.slice(0, 7)}-01`
  const currentFirst = period === 'week' ? weekStart(today) : `${today.slice(0, 7)}-01`
  const next = dateObject(first)
  if (period === 'week') next.setDate(next.getDate() + 7)
  else next.setMonth(next.getMonth() + 1)
  const end = localDate(next)
  const dates = []
  for (let date = first; date < end; date = shiftDate(date, 1)) dates.push(date)

  // Переключает неделю или месяц от начала текущего видимого периода.
  function movePeriod(direction) {
    const date = dateObject(first)
    if (period === 'week') date.setDate(date.getDate() + direction * 7)
    else date.setMonth(date.getMonth() + direction)
    setAnchor(localDate(date))
  }

  return (
    <details className="min-w-0 rounded-xl border border-outline p-4">
      <summary className="flex min-h-12 cursor-pointer items-center rounded-lg font-medium focus-visible:outline-2 focus-visible:outline-ring">История настроения</summary>
      <div className="mt-4 grid gap-4">
        <label className="grid gap-2 text-sm" htmlFor="mood-period">Период
          <select id="mood-period" className="min-h-12 rounded-lg border border-input bg-background px-4 focus-visible:outline-2 focus-visible:outline-ring" value={period} onChange={event => { setPeriod(event.target.value); setAnchor(today) }}>
            <option value="week">Неделя</option><option value="month">Месяц</option>
          </select>
        </label>
        <p className="text-sm" aria-live="polite">{formatDate(first)} — {formatDate(dates.at(-1))}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-12 min-w-12 px-4" aria-label="Предыдущий период" disabled={first <= '0001-02-01'} onClick={() => movePeriod(-1)}>←</Button>
          <Button variant="outline" className="min-h-12 px-4" disabled={first === currentFirst} onClick={() => setAnchor(today)}>Сейчас</Button>
          <Button variant="outline" className="min-h-12 min-w-12 px-4" aria-label="Следующий период" disabled={first >= currentFirst} onClick={() => movePeriod(1)}>→</Button>
        </div>
        <ul className="grid grid-cols-7 gap-2">
          {period === 'month' && Array.from({ length: (dateObject(first).getDay() + 6) % 7 }, (_, index) => <li key={`blank-${index}`} aria-hidden="true" />)}
          {dates.map(date => {
            const mood = date > today ? undefined : savedMoods[date]
            const status = date > today ? 'Ещё впереди' : mood === undefined ? 'Нет записи' : moods[mood].label
            return <li key={date} title={`${formatDate(date)}: ${status}`} aria-label={`${formatDate(date)}: ${status}`} className={`flex min-h-16 min-w-0 flex-col items-center gap-2 rounded-lg p-2 ${date === today ? 'bg-secondary' : ''}`}>
              <span className="text-xs text-muted-foreground">{date.slice(8)}</span>
              <span aria-hidden="true">{mood === undefined ? (date > today ? '·' : '—') : moods[mood].icon}</span>
            </li>
          })}
        </ul>
        <p className="text-sm text-muted-foreground">— Нет записи · Ещё впереди. Описание каждого дня доступно при наведении и программе чтения с экрана.</p>
      </div>
    </details>
  )
}
