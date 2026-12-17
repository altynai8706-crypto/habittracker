// Показывает название привычки и её цель из props.
function HabitCard({ name, target, unit }) {
  return (
    <article className="rounded-card border border-outline-variant bg-surface-container p-6 shadow-card">
      <h2 className="mb-2 break-words text-xl font-semibold text-on-surface">
        {name}
      </h2>
      <p className="text-on-surface-variant">
        Цель: {target} {unit}
      </p>
    </article>
  )
}

export default HabitCard
