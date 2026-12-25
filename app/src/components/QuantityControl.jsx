import { useRef, useState } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { parseDecimal } from '../lib/entry-form.js'
import { formatQuantity, quantityDelta } from '../lib/day.js'

// Редактирует количество как черновик до успешной записи результата.
export default function QuantityControl({ entry, amount, draft, onDraft, onSave, disabled }) {
  const [error, setError] = useState('')
  const input = useRef(null)
  const goal = entry.quantityGoal
  const value = draft?.value ?? formatQuantity(amount)
  const percent = Math.min(100, Math.round(100 * amount / goal.target))

  // Проверяет прямой ввод перед применением шага и сохраняет ввод при отказе.
  function apply(direction) {
    onDraft(value)
    const number = parseDecimal(value)
    if (Number.isNaN(number) || number < 0 || number > 1000000) {
      setError('Введите число от 0 до 1 000 000. Можно использовать запятую или точку.')
      input.current?.focus()
    } else {
      const result = onSave(direction ? quantityDelta(number, goal.step ?? 1, direction) : number)
      setError(result.ok ? '' : result.error)
    }
  }

  return <form className="grid min-w-0 gap-2" onSubmit={event => { event.preventDefault(); apply(0) }}>
    <Label htmlFor={`quantity-${entry.id}`}>Количество · {goal.unit}</Label>
    <Input ref={input} id={`quantity-${entry.id}`} className="min-h-12" inputMode="decimal" value={value} disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={`quantity-status-${entry.id}`} onChange={event => { onDraft(event.target.value); setError('') }} />
    <div className="flex flex-wrap gap-2">
      {[-1, 1].map(direction => <Button key={direction} type="button" variant="outline" className="min-h-12 min-w-12" disabled={disabled} aria-label={`${direction === 1 ? 'Добавить' : 'Убавить'} ${formatQuantity(goal.step ?? 1)} ${goal.unit}: ${entry.name}`} onClick={() => apply(direction)}>{direction === 1 ? '+' : '−'}</Button>)}
      <Button type="submit" className="min-h-12" disabled={disabled}>Сохранить</Button>
    </div>
    <p className="break-words text-sm text-muted-foreground">Шаг: {formatQuantity(goal.step ?? 1)} {goal.unit}</p>
    <p className="break-words text-sm">{formatQuantity(amount)} из {formatQuantity(goal.target)} {goal.unit} · {percent}%</p>
    <progress className="h-4 w-full accent-primary" value={percent} max="100" aria-label={`Прогресс: ${entry.name}`} />
    <p id={`quantity-status-${entry.id}`} role={error ? 'alert' : 'status'} className={error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{error || (draft ? 'Есть несохранённый ввод.' : 'Количество сохранено.')}</p>
  </form>
}
