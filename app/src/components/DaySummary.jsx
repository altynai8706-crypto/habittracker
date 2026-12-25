import { dayMetrics } from '../lib/day.js'

// Показывает верхние счётчики только для привычек сегодняшнего плана.
export default function DaySummary({ day, appearance }) {
  const metrics = dayMetrics(day, appearance.started?.[day.date] ?? [])
  return <dl aria-label="Привычки сегодня" className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[['Привычек сегодня', metrics.total], ['Выполнено', metrics.done], ['В процессе', metrics.active], ['Ожидает', metrics.waiting]].map(([label, value]) => <div key={label} className="rounded-xl bg-secondary p-4"><dt className="text-sm">{label}</dt><dd className="mt-2 text-2xl font-semibold">{value}</dd></div>)}</dl>
}
