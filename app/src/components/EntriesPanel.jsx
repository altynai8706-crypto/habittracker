import { useRef, useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'
import EntryDialog from './EntryDialog.jsx'
import DeleteEntryDialog from './DeleteEntryDialog.jsx'
import CategoryBadge from './CategoryBadge.jsx'
import { builtInCategories } from '../lib/validation.js'
import { categoryStyle } from '../lib/categories.js'
import { scheduleText } from '../lib/entry-form.js'

// Показывает сворачиваемый список и поиск, не меняя данные дневного плана.
export default function EntriesPanel({ state, appearance, onSave, onSaveAppearance, disabled, appearanceDisabled, expanded, onExpand }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const heading = useRef(null)
  const categories = [...builtInCategories, ...state.categories]
  const needle = query.trim().toLocaleLowerCase('ru')
  const filtered = state.entries.filter(entry => [entry.name, entry.description, entry.category].some(value => value.toLocaleLowerCase('ru').includes(needle)))

  // Сохраняет одну запись, оставляя остальные группы и прошлые дни прежними.
  function saveEntry(entry) {
    const exists = state.entries.some(item => item.id === entry.id)
    const result = onSave({ ...state, entries: exists ? state.entries.map(item => item.id === entry.id ? entry : item) : [...state.entries, entry] })
    if (result.ok) { setStatus(exists ? 'Изменения сохранены.' : 'Запись добавлена.'); onExpand(true) }
    return result
  }

  // Сохраняет новую категорию отдельно от черновика записи.
  function addCategory(category) {
    return onSave({ ...state, categories: [...state.categories, category] })
  }

  // Удаляет только выбранную запись из действующего списка.
  function deleteEntry(id) {
    const result = onSave({ ...state, entries: state.entries.filter(entry => entry.id !== id) })
    if (result.ok) setStatus('Запись удалена.')
    return result
  }

  const dialogProps = { categories, appearance, onSave: saveEntry, onAddCategory: addCategory, onSaveAppearance, disabled, appearanceDisabled }
  return <Card id="entries" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle ref={heading} tabIndex={-1} className="text-xl">Все записи</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <div className="flex flex-wrap gap-2"><EntryDialog {...dialogProps} /><Button variant="outline" className="min-h-12" aria-expanded={expanded} aria-controls="entries-list" onClick={() => onExpand(!expanded)}>{expanded ? 'Свернуть список' : `Показать список (${state.entries.length})`}</Button></div>
      <p role="status" className="text-sm text-muted-foreground">{status}</p>
      {expanded && <div id="entries-list" className="grid min-w-0 gap-4">
        <div className="grid gap-2"><Label htmlFor="entries-search">Поиск по записям</Label><Input id="entries-search" type="search" className="min-h-12" value={query} onChange={event => setQuery(event.target.value)} placeholder="Название, описание, категория" /></div>
        {filtered.length === 0 && <p className="text-muted-foreground">{state.entries.length === 0 ? 'Записей пока нет. Добавьте первую привычку или задачу.' : 'Ничего не найдено. Попробуйте другой запрос.'}</p>}
        <ul className="grid min-w-0 gap-4">{filtered.map(entry => <li key={entry.id} className="grid min-w-0 gap-4 rounded-xl border border-outline p-4">
          <div className="min-w-0"><p className="text-sm text-muted-foreground">{entry.type === 'habit' ? 'Привычка' : 'Задача'} · {scheduleText(entry)}</p><h3 className="mt-2 break-words font-semibold">{entry.name}</h3>{entry.description && <p className="mt-2 whitespace-pre-wrap break-words">{entry.description}</p>}</div>
          <CategoryBadge category={entry.category} style={categoryStyle(entry.category, appearance)} />
          {entry.quantityGoal && <p className="break-words text-sm text-muted-foreground">Цель: {entry.quantityGoal.target} {entry.quantityGoal.unit} · шаг {entry.quantityGoal.step ?? 1}</p>}
          <div className="flex flex-wrap gap-2"><EntryDialog {...dialogProps} entry={entry} /><DeleteEntryDialog entry={entry} onDelete={deleteEntry} disabled={disabled} onDeleted={() => heading.current?.focus()} /></div>
        </li>)}</ul>
      </div>}
    </CardContent>
  </Card>
}
