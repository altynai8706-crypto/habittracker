import { useState } from 'react'
import { Button } from './ui/button'
import { dateObject, formatDate, localDate } from '../lib/dates.js'
import { monthDates, progressFor } from '../lib/history.js'

// Показывает месячный календарь фактического общего прогресса без восстановления неизвестных дней.
export default function MonthCalendar({ state, today }) {
  const [selected, setSelected] = useState(null)
  const first = selected ?? `${today.slice(0, 7)}-01`
  const dates = monthDates(first)

  // Сдвигает календарь на целое число месяцев от первого дня.
  function moveMonth(direction) {
    const date = dateObject(first)
    date.setMonth(date.getMonth() + direction)
    setSelected(localDate(date))
  }

  return <section className="grid min-w-0 gap-4" aria-labelledby="month-title">
    <h3 id="month-title" className="text-lg font-semibold">Месячный календарь</h3>
    <p aria-live="polite">{dateObject(first).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="min-h-12 min-w-12" aria-label="Предыдущий месяц" disabled={first <= '0001-01-01'} onClick={() => moveMonth(-1)}>←</Button>
      <Button variant="outline" className="min-h-12" disabled={first === `${today.slice(0, 7)}-01`} onClick={() => setSelected(null)}>Этот месяц</Button>
      <Button variant="outline" className="min-h-12 min-w-12" aria-label="Следующий месяц" disabled={first >= '9999-12-01'} onClick={() => moveMonth(1)}>→</Button>
    </div>
    <div className="grid grid-cols-7 gap-2 text-center">
      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => <span key={day} className="text-xs text-muted-foreground">{day}</span>)}
      {Array.from({ length: (dateObject(first).getDay() + 6) % 7 }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
      {dates.map(date => {
        const progress = progressFor(state, date, today)
        return <div key={date} title={`${formatDate(date)}: ${progress.label}`} aria-label={`${formatDate(date)}: ${progress.label}`} className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-2 rounded-lg border p-2 ${date === today ? 'border-primary' : 'border-transparent'} ${progress.status === 'planned' ? 'bg-secondary' : ''}`}>
          <span className="text-xs">{date.slice(8)}</span><span className="text-xs">{progress.status === 'planned' ? `${progress.percent}%` : progress.status === 'unknown' ? '?' : progress.status === 'future' ? '·' : '—'}</span>
        </div>
      })}
    </div>
    <p className="text-sm text-muted-foreground">По сохранённым дням · Привычки и задачи. ? Нет данных · — Нет плана · · Ещё впереди.</p>
  </section>
}
