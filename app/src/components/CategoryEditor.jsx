import { useRef, useState } from 'react'
import { Button } from './ui/button'
import EntryField from './EntryField.jsx'
import CategoryBadge from './CategoryBadge.jsx'
import { categoryStyle, colors, icons } from '../lib/categories.js'

// Создаёт категории и отдельно применяет оформление, сохраняя черновик при отказе записи.
export default function CategoryEditor({ category, categories, appearance, onSelect, onAdd, onSaveAppearance, disabled, appearanceDisabled }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [styleError, setStyleError] = useState('')
  const [draft, setDraft] = useState(() => categoryStyle(category, appearance))
  const [styleOpen, setStyleOpen] = useState(false)
  const editor = useRef(null)

  // При смене категории отменяет предпросмотр оформления прежней категории.
  function selectCategory(value) {
    setStyleOpen(false)
    setStyleError('')
    onSelect(value)
  }

  // Проверяет название и выбирает имеющуюся категорию без создания дубля.
  function addCategory() {
    const label = name.trim()
    if (!label) {
      setError('Введите название категории.')
      editor.current.querySelector('input').focus()
    } else {
      const existing = categories.find(item => item.trim().toLocaleLowerCase('ru') === label.toLocaleLowerCase('ru'))
      if (existing) {
        selectCategory(existing)
        setError('Такая категория уже есть — она выбрана в списке.')
      } else {
        const result = onAdd(label)
        if (result.ok) { selectCategory(label); setName(''); setError('') }
        else setError(result.error)
      }
    }
  }

  // Применяет оформление независимо от черновика записи.
  function applyStyle() {
    const result = onSaveAppearance({ ...appearance, categoryStyles: { ...appearance.categoryStyles, [category]: draft } })
    if (result.ok) { setStyleOpen(false); setStyleError('') }
    else setStyleError(result.error)
  }

  return <div ref={editor} className="grid min-w-0 gap-4 rounded-xl border border-outline p-4">
    <EntryField name="category" label="Категория" as="select" value={category} onChange={event => selectCategory(event.target.value)}>{categories.map(label => <option key={label}>{label}</option>)}</EntryField>
    <details><summary className="flex min-h-12 cursor-pointer items-center rounded-lg text-primary focus-visible:outline-2">Своя категория</summary><div className="grid gap-2">
      <EntryField name="category-name" label="Название категории" value={name} onChange={event => { setName(event.target.value); setError('') }} error={error} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCategory() } }} />
      <Button type="button" variant="outline" className="min-h-12" disabled={disabled} onClick={addCategory}>Добавить категорию</Button>
    </div></details>
    <CategoryBadge category={category} style={categoryStyle(category, appearance)} />
    <Button type="button" variant="outline" className="min-h-12 whitespace-normal" disabled={appearanceDisabled} onClick={() => { setDraft(categoryStyle(category, appearance)); setStyleError(''); setStyleOpen(!styleOpen) }} aria-expanded={styleOpen}>Оформление категории</Button>
    {styleOpen && <div className="grid gap-4">
      <EntryField name="category-color" label="Цвет" as="select" value={draft.color} onChange={event => setDraft({ ...draft, color: event.target.value })}>{Object.entries(colors).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</EntryField>
      <EntryField name="category-icon" label="Иконка" as="select" value={draft.icon} onChange={event => setDraft({ ...draft, icon: event.target.value })}>{Object.entries(icons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</EntryField>
      <p className="text-sm text-muted-foreground">Предпросмотр</p><CategoryBadge category={category} style={draft} />
      <p role="alert" className="text-sm text-destructive">{styleError}</p>
      <div className="flex flex-wrap gap-2"><Button type="button" className="min-h-12" disabled={appearanceDisabled} onClick={applyStyle}>Применить</Button><Button type="button" variant="outline" className="min-h-12" onClick={() => setStyleOpen(false)}>Отменить оформление</Button></div>
    </div>}
  </div>
}
