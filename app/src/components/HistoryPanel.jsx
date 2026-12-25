import { useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import WeekChart from './WeekChart.jsx'
import HabitTracker from './HabitTracker.jsx'
import MonthCalendar from './MonthCalendar.jsx'
import WeeklyReflection from './WeeklyReflection.jsx'
import { weekStart } from '../lib/dates.js'
import { habitStreak } from '../lib/history.js'

// Объединяет историю и рефлексию, сохраняя черновики при сворачивании раздела.
export default function HistoryPanel({ state, today, onSaveReflection, disabled, expanded, onExpand }) {
  const [selectedWeek, setSelectedWeek] = useState(null)
  const first = selectedWeek ?? weekStart(today)
  const streak = habitStreak(state, today)
  return <Card id="history" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle className="text-xl">История и рефлексия</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <p>Серия привычек: <strong>{streak.count}</strong> · успешных дней</p>
      <p className="text-sm text-muted-foreground">{streak.unknown ? 'По сохранённым дням · дальше нет данных.' : 'В вашем собственном ритме.'} Дни без привычек не прерывают серию; сегодняшний день ещё можно завершить.</p>
      <Button variant="outline" className="min-h-12 justify-self-start" aria-expanded={expanded} aria-controls="history-content" onClick={() => onExpand(!expanded)}>{expanded ? 'Свернуть историю' : 'Открыть историю'}</Button>
      <div id="history-content" hidden={!expanded} className="min-w-0">
        <div className="grid min-w-0 gap-8">
          <WeekChart state={state} today={today} first={first} onWeek={week => setSelectedWeek(week === weekStart(today) ? null : week)} />
          <HabitTracker state={state} today={today} />
          <MonthCalendar state={state} today={today} />
          <WeeklyReflection state={state} first={first} onSave={onSaveReflection} disabled={disabled} onError={() => onExpand(true)} />
        </div>
      </div>
    </CardContent>
  </Card>
}
