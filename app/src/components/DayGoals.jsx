import { useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog'
import ProgressPlant from './ProgressPlant.jsx'
import CategoryGoal from './CategoryGoal.jsx'
import { dayMetrics } from '../lib/day.js'

// Показывает счётчики привычек, цели категорий и растение независимо от поиска и задач.
export default function DayGoals({ day, appearance }) {
  const [expanded, setExpanded] = useState(false)
  const metrics = dayMetrics(day, appearance.started?.[day.date] ?? [])
  const habits = day.entries.filter(entry => entry.type === 'habit')
  const categories = [...new Set(habits.map(entry => entry.category))]
  const caption = `Привычки: ${metrics.done} из ${metrics.total} · ${metrics.habitPercent}%`
  const message = !metrics.total ? 'Добавьте привычку — начнём расти' : metrics.done === metrics.total ? 'Сегодня всё расцвело. Спасибо за заботу!' : 'Каждый шаг даёт рост'
  return <Card id="goals" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle className="text-xl">Цели и рост</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <div className="hidden sm:block"><ProgressPlant percent={metrics.habitPercent} full={metrics.total > 0 && metrics.done === metrics.total} /></div>
      <Dialog><DialogTrigger asChild><Button variant="outline" className="h-auto min-h-12 min-w-12 flex-wrap justify-self-start whitespace-normal text-left"><span className="sm:hidden"><ProgressPlant percent={metrics.habitPercent} full={metrics.total > 0 && metrics.done === metrics.total} miniature /></span>Открыть растение</Button></DialogTrigger><DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogHeader><DialogTitle className="pr-12">Ваше растение</DialogTitle><DialogDescription>{caption}</DialogDescription></DialogHeader><ProgressPlant percent={metrics.habitPercent} full={metrics.total > 0 && metrics.done === metrics.total} /><p>{message}</p></DialogContent></Dialog>
      <p role="status">{caption}</p><p className="text-sm text-muted-foreground">{message}</p>
      <h3 className="font-semibold">Цели по категориям</h3>
      {categories.length === 0 && <p className="text-sm text-muted-foreground">Здесь появятся категории привычек из сегодняшнего плана.</p>}
      <ul className="grid min-w-0 gap-4 sm:grid-cols-2">{categories.slice(0, expanded ? categories.length : 3).map(category => <CategoryGoal key={category} category={category} habits={habits.filter(entry => entry.category === category)} completed={day.completed} appearance={appearance} />)}</ul>
      {categories.length > 3 && <Button variant="outline" className="min-h-12 justify-self-start" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Скрыть остальные' : `Все категории (${categories.length})`}</Button>}
    </CardContent>
  </Card>
}
