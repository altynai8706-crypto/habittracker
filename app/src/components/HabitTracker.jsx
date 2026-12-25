import { formatDate, shiftDate } from '../lib/dates.js'
import { habitCell, trackerHabits } from '../lib/history.js'

// Показывает 21 день привычек с независимыми прошлыми целями и удалёнными строками.
export default function HabitTracker({ state, today }) {
  const dates = Array.from({ length: 21 }, (_, index) => shiftDate(today, index - 20))
  const habits = trackerHabits(state, dates)
  return <section className="grid min-w-0 gap-4" aria-labelledby="tracker-title">
    <h3 id="tracker-title" className="text-lg font-semibold">Календарь привычек · 21 день</h3>
    <p className="text-sm">{formatDate(dates[0])} — {formatDate(today)}</p>
    {!habits.length ? <p className="text-sm text-muted-foreground">Пока нет привычек и сохранённой истории за этот период.</p> : <>
      <div tabIndex={0} role="region" aria-label="Трекер привычек с горизонтальной прокруткой" className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-outline focus-visible:outline-2 focus-visible:outline-ring">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <caption className="p-4 text-left">Ежедневные отметки привычек</caption>
          <thead><tr><th scope="col" className="sticky left-0 z-10 w-32 min-w-32 max-w-32 border-b border-outline bg-card p-2 text-left">Привычка</th>{dates.map(date => <th key={date} scope="col" className="min-w-16 border-b border-outline bg-secondary p-2" aria-label={formatDate(date)}>{date.slice(8)}.{date.slice(5, 7)}</th>)}</tr></thead>
          <tbody>{habits.map(habit => <tr key={habit.id}>
            <th scope="row" className="sticky left-0 z-10 w-32 min-w-32 max-w-32 break-words border-b border-outline bg-card p-2 text-left">{habit.name}{!state.entries.some(entry => entry.id === habit.id) && <span className="block text-xs font-normal">В архиве</span>}</th>
            {dates.map(date => {
              const cell = habitCell(state, date, habit.id)
              const description = `${formatDate(date)}, ${habit.name}: ${cell.label}`
              return <td key={date} title={description} aria-label={description} className={`border-b border-outline p-2 text-center ${cell.done ? 'bg-secondary' : ''}`}><span className="text-lg" aria-hidden="true">{cell.symbol}</span>{cell.quantity && <span className="block max-w-32 break-words text-xs">{cell.quantity}</span>}</td>
            })}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">✓ Выполнено · ○ Не отмечено · — Не запланировано · ? Нет данных. На телефоне прокрутите таблицу вбок. Цели и результаты взяты из снимков соответствующих дней; задачи сюда не входят.</p>
    </>}
  </section>
}
