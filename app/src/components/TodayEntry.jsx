import { Button } from './ui/button'
import CategoryBadge from './CategoryBadge.jsx'
import QuantityControl from './QuantityControl.jsx'
import { categoryStyle } from '../lib/categories.js'

// Показывает одну запись плана и доступные действия её способа учёта.
export default function TodayEntry({ entry, day, appearance, disabled, appearanceDisabled, onToggle, onStart, onPriority, draft, onDraft, onQuantity }) {
  const done = day.completed.includes(entry.id)
  const started = entry.quantityGoal ? (day.quantities?.[entry.id] ?? 0) > 0 : (appearance.started?.[day.date] ?? []).includes(entry.id)
  const priority = day.priorities.includes(entry.id)
  return <li className={`grid min-w-0 gap-4 rounded-xl border border-outline p-4 ${priority ? 'border-l-4 border-l-primary' : ''}`}>
    <div className="min-w-0"><h4 className={`break-words font-semibold ${done ? 'line-through' : ''}`}>{entry.name}</h4>{entry.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{entry.description}</p>}</div>
    <CategoryBadge category={entry.category} style={categoryStyle(entry.category, appearance)} />
    <p className="text-sm text-muted-foreground">{done ? 'Выполнена' : started ? 'В процессе' : 'Ожидает'}{priority ? ' · Приоритет дня' : ''}</p>
    {entry.quantityGoal ? <QuantityControl entry={entry} amount={day.quantities?.[entry.id] ?? 0} draft={draft} onDraft={onDraft} onSave={onQuantity} disabled={disabled} /> : <div className="flex flex-wrap gap-2">
      <Button className="min-h-12" variant={done ? 'outline' : 'default'} disabled={disabled} aria-pressed={done} onClick={onToggle}>{done ? 'Снять отметку' : 'Выполнить'}</Button>
      {entry.type === 'habit' && !done && <Button variant="outline" className="min-h-12" disabled={appearanceDisabled} aria-pressed={started} onClick={onStart}>{started ? 'Отложить' : 'Начать'}</Button>}
    </div>}
    {entry.type === 'task' && <Button variant="outline" className="min-h-12 justify-self-start" aria-pressed={priority} disabled={disabled} onClick={onPriority}>{priority ? 'Снять приоритет' : 'В приоритет'}</Button>}
  </li>
}
