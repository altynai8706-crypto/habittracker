import HabitCard from './components/HabitCard.jsx'
import './App.css'

// Показывает примеры привычек в виде списка карточек.
function App() {
  const habits = [
    { id: 'reading', name: 'Чтение', target: 20, unit: 'страниц' },
    { id: 'water', name: 'Вода', target: 8, unit: 'стаканов' },
    { id: 'english', name: 'Английский язык', target: 30, unit: 'минут' },
    { id: 'walking', name: 'Ходьба', target: 5000, unit: 'шагов' },
  ]

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="mb-8 text-3xl font-semibold text-primary">
        My Day на React
      </h1>
      <ul className="grid gap-4">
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
