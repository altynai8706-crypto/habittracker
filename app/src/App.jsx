import HabitCard from './components/HabitCard.jsx'
import { useState } from 'react'
import HabitForm from './components/HabitForm.jsx'
import './App.css'

// Хранит привычки и показывает форму добавления и список карточек.
function App() {
  const [areHabitsVisible, setAreHabitsVisible] = useState(true)
  const [habits, setHabits] = useState([
    { id: 'reading', name: 'Чтение', target: 20, unit: 'страниц' },
    { id: 'water', name: 'Вода', target: 8, unit: 'стаканов' },
    { id: 'english', name: 'Английский язык', target: 30, unit: 'минут' },
    { id: 'walking', name: 'Ходьба', target: 5000, unit: 'шагов' },
  ])

  // Добавляет привычку в новый массив, сохраняя существующие записи.
  function handleAddHabit(habit) {
    const newHabit = { ...habit, id: crypto.randomUUID() }
    setHabits((currentHabits) => [...currentHabits, newHabit])
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="mb-8 text-3xl font-semibold text-primary">
        My Day на React
      </h1>
      <HabitForm onAdd={handleAddHabit} />
      <p className="mb-4 text-on-surface">Всего привычек: {habits.length}</p>
      <button
        type="button"
        className="mb-4 min-h-12 rounded-lg bg-primary px-4 py-2 text-on-primary"
        aria-expanded={areHabitsVisible}
        aria-controls="habits-list"
        // Переключает видимость списка привычек.
        onClick={() => setAreHabitsVisible((isVisible) => !isVisible)}
      >
        {areHabitsVisible ? 'Скрыть привычки' : 'Показать привычки'}
      </button>
      <ul id="habits-list" className={areHabitsVisible ? 'grid gap-4' : 'hidden'}>
        {habits.map((habit) => (
          <li key={habit.id}>
            <HabitCard
              name={habit.name}
              target={habit.target}
              unit={habit.unit}
            />
          </li>
        ))}
      </ul>
    </main>
  )
}

export default App
