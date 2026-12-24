import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Button } from './ui/button'
import ProfileDialog from './ProfileDialog.jsx'
import MoodHistory from './MoodHistory.jsx'
import { moods } from '../lib/content.js'

// Показывает профиль, выбор темы, настроение дня и сохранённую историю.
export default function ProfilePanel({ appearance, today, onSave, disabled }) {
  const mood = appearance.moods[today]

  // Сохраняет выбор или очистку настроения за текущую местную дату.
  function selectMood(index) {
    const nextMoods = { ...appearance.moods }
    if (index === undefined) delete nextMoods[today]
    else nextMoods[today] = index
    onSave({ ...appearance, moods: nextMoods })
  }

  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader><CardTitle><h2>Ваш день</h2></CardTitle></CardHeader>
      <CardContent className="grid min-w-0 gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {appearance.photo ? <img src={appearance.photo} className="size-16 shrink-0 rounded-2xl object-cover" alt="Ваше фото" /> : <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-secondary text-3xl" aria-hidden="true">☀</span>}
          <p className="min-w-0 break-words font-medium">{appearance.name || 'В вашем ритме'}</p>
        </div>
        <ProfileDialog appearance={appearance} onSave={onSave} disabled={disabled} />
        <label htmlFor="theme-select" className="grid gap-2 text-sm">Тема
          <select id="theme-select" value={appearance.theme} onChange={event => onSave({ ...appearance, theme: event.target.value })} disabled={disabled} className="min-h-12 w-full rounded-lg border border-input bg-background px-4 focus-visible:outline-2 focus-visible:outline-ring">
            <option value="system">Как на устройстве</option><option value="light">Светлая</option><option value="dark">Тёмная</option>
          </select>
        </label>
        <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
          <legend className="mb-2 text-sm font-medium">Как вы сегодня?</legend>
          <div className="flex flex-wrap gap-2">
            {moods.map((item, index) => <Button key={item.label} variant={mood === index ? 'default' : 'outline'} className="min-h-12 min-w-12" title={item.label} aria-label={item.label} aria-pressed={mood === index} onClick={() => selectMood(index)}><span className="text-xl" aria-hidden="true">{item.icon}</span></Button>)}
          </div>
          <p className="text-sm text-muted-foreground" aria-live="polite">{mood === undefined ? 'Настроение пока не выбрано' : moods[mood].label}</p>
          {mood !== undefined && <Button variant="ghost" className="min-h-12 justify-start px-4" onClick={() => selectMood(undefined)}>Очистить настроение</Button>}
        </fieldset>
        <MoodHistory savedMoods={appearance.moods} today={today} />
      </CardContent>
    </Card>
  )
}
