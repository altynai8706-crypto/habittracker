import { Label } from './ui/label'

// Связывает управляемое поле с подписью, подсказкой и сообщением ошибки.
export default function EntryField({ name, label, error, hint, as: Control = 'input', children, ...props }) {
  const id = `entry-${name}`
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor={id}>{label}</Label>
    <Control id={id} aria-invalid={Boolean(error)} aria-describedby={`${id}-error${hint ? ` ${id}-hint` : ''}`} className="min-h-12 w-full min-w-0 rounded-lg border border-input bg-card px-4 py-2 text-base text-on-surface focus-visible:outline-2 focus-visible:outline-ring" {...props}>{children}</Control>
    {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
    <p id={`${id}-error`} aria-live="polite" className="text-sm text-destructive">{error}</p>
  </div>
}
