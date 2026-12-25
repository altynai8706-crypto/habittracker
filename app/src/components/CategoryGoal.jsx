import CategoryBadge from './CategoryBadge.jsx'
import { categoryStyle } from '../lib/categories.js'

// Показывает выполнение привычек одной категории без частичного зачёта количества.
export default function CategoryGoal({ category, habits, completed, appearance }) {
  const done = habits.filter(entry => completed.includes(entry.id)).length
  return <li className="grid min-w-0 gap-2 rounded-xl border border-outline p-4">
    <CategoryBadge category={category} style={categoryStyle(category, appearance)} />
    <p className="text-sm">{done} из {habits.length} · {Math.round(100 * done / habits.length)}%</p>
    <progress className="h-4 w-full accent-primary" value={done} max={habits.length} aria-label={`Привычки: ${category}`} />
  </li>
}
