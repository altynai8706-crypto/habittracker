import { useState } from 'react'

// Показывает управляемую форму и передаёт проверенную привычку родителю.
function HabitForm({ onAdd }) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [unit, setUnit] = useState('')
  const [errors, setErrors] = useState({})
  const inputClassName = 'min-h-12 w-full min-w-0 rounded-lg border border-outline bg-surface px-4 py-2 text-on-surface'

  // Проверяет поля, добавляет привычку и очищает форму после успеха.
  function handleSubmit(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    const trimmedUnit = unit.trim()
    const numericTarget = Number(target)
    const nextErrors = {}

    if (trimmedName === '') {
      nextErrors.name = 'Введите название привычки.'
    }
    if (Number.isNaN(numericTarget) || !Number.isFinite(numericTarget) || numericTarget <= 0) {
      nextErrors.target = 'Введите цель больше нуля.'
    }
    if (trimmedUnit === '') {
      nextErrors.unit = 'Введите единицу измерения.'
    }
    setErrors(nextErrors)

    if (nextErrors.name) {
      event.currentTarget.elements.namedItem('name').focus()
    } else if (nextErrors.target) {
      event.currentTarget.elements.namedItem('target').focus()
    } else if (nextErrors.unit) {
      event.currentTarget.elements.namedItem('unit').focus()
    } else {
      onAdd({ name: trimmedName, target: numericTarget, unit: trimmedUnit })
      setName('')
      setTarget('')
      setUnit('')
    }
  }

  return (
    <form
      className="mb-8 grid gap-4 rounded-card border border-outline-variant bg-surface-container p-6 shadow-card"
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby="habit-form-title"
    >
      <h2 id="habit-form-title" className="text-xl font-semibold text-on-surface">
        Добавить привычку
      </h2>
      <div className="grid gap-2">
        <label htmlFor="habit-name">Название привычки</label>
        <input
          id="habit-name"
          name="name"
          type="text"
          className={inputClassName}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'habit-name-error' : undefined}
        />
        {errors.name && <p id="habit-name-error" role="alert">{errors.name}</p>}
      </div>
      <div className="grid gap-2">
        <label htmlFor="habit-target">Цель</label>
        <input
          id="habit-target"
          name="target"
          type="number"
          step="any"
          className={inputClassName}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          aria-invalid={Boolean(errors.target)}
          aria-describedby={errors.target ? 'habit-target-error' : undefined}
        />
        {errors.target && <p id="habit-target-error" role="alert">{errors.target}</p>}
      </div>
      <div className="grid gap-2">
        <label htmlFor="habit-unit">Единица измерения</label>
        <input
          id="habit-unit"
          name="unit"
          type="text"
          className={inputClassName}
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
          aria-invalid={Boolean(errors.unit)}
          aria-describedby={errors.unit ? 'habit-unit-error' : undefined}
        />
        {errors.unit && <p id="habit-unit-error" role="alert">{errors.unit}</p>}
      </div>
      <button type="submit" className="min-h-12 rounded-lg bg-primary px-4 py-2 text-on-primary">
        Добавить привычку
      </button>
    </form>
  )
}

export default HabitForm
