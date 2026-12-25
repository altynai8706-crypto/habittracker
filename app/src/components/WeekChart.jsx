import { Button } from './ui/button'
import { formatDate, shiftDate, weekStart } from '../lib/dates.js'
import { weekMetrics } from '../lib/history.js'

// Показывает недельный график общего плана и навигацию для графика и рефлексии.
export default function WeekChart({ state, today, first, onWeek }) {
  const metrics = weekMetrics(state, first, today)
  const current = weekStart(today)
  return <section aria-labelledby="week-title" className="grid min-w-0 gap-4">
    <h3 id="week-title" className="text-lg font-semibold">Итоги недели</h3>
    <p aria-live="polite">{formatDate(first)} — {formatDate(shiftDate(first, 6))}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="min-h-12 min-w-12" aria-label="Предыдущая неделя" disabled={first <= '0001-01-08'} onClick={() => onWeek(shiftDate(first, -7))}>←</Button>
      <Button variant="outline" className="min-h-12" disabled={first === current} onClick={() => onWeek(current)}>Текущая неделя</Button>
      <Button variant="outline" className="min-h-12 min-w-12" aria-label="Следующая неделя" disabled={first >= current} onClick={() => onWeek(shiftDate(first, 7))}>→</Button>
    </div>
    <ul className="grid grid-cols-7 gap-2" aria-label="Выполнение привычек и задач за неделю">
      {metrics.days.map((day, index) => <li key={day.date} className="grid min-w-0 gap-2 text-center" title={`${formatDate(day.date)}: ${day.label}`} aria-label={`${formatDate(day.date)}: ${day.label}`}>
        <div className="relative flex h-32 items-end justify-center overflow-hidden rounded-lg bg-secondary">
          <div className="w-full rounded-lg bg-primary transition-[height] duration-500 motion-reduce:transition-none" style={{ height: `${day.percent}%` }} />
          {day.status !== 'planned' && <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">{day.status === 'unknown' ? '?' : day.status === 'future' ? '·' : '—'}</span>}
        </div>
        <span className="text-xs">{['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][index]}</span>
        <span className="text-xs">{day.date.slice(8)}.{day.date.slice(5, 7)}</span>
        <span className="text-xs">{day.status === 'planned' ? `${day.percent}%` : day.status === 'unknown' ? '?' : day.status === 'future' ? '·' : '—'}</span>
      </li>)}
    </ul>
    <p className="font-medium" aria-live="polite">Итог недели · {metrics.percent}% · Выполнено {metrics.done} из {metrics.total}</p>
    {metrics.unknown && <p className="text-sm text-muted-foreground">По сохранённым дням</p>}
    {!metrics.total && <p className="text-sm text-muted-foreground">Нет сохранённого плана за прошедшие дни и сегодня.</p>}
    <p className="text-sm text-muted-foreground">? Нет данных · — Нет плана · · Ещё впереди. График учитывает привычки и задачи; подробности дня доступны при наведении и программе чтения с экрана.</p>
  </section>
}
