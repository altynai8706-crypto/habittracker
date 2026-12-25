import { useState } from 'react'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog'
import EntryForm from './EntryForm.jsx'

// Открывает независимый черновик записи с отменой и возвратом фокуса.
export default function EntryDialog({ entry, categories, appearance, onSave, onAddCategory, onSaveAppearance, disabled, appearanceDisabled }) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) setSession(value => value + 1) }}>
    <DialogTrigger asChild><Button variant={entry ? 'outline' : 'default'} size={entry ? 'default' : 'xl'} className={entry ? 'min-h-12 px-4' : undefined} disabled={disabled}>{entry ? 'Изменить' : 'Добавить запись'}</Button></DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle className="pr-12">{entry ? 'Изменить запись' : 'Новая запись'}</DialogTitle><DialogDescription>Привычка или задача с удобным расписанием.</DialogDescription></DialogHeader>
      <EntryForm key={session} entry={entry} categories={categories} appearance={appearance} onSave={onSave} onAddCategory={onAddCategory} onSaveAppearance={onSaveAppearance} disabled={disabled} appearanceDisabled={appearanceDisabled} onClose={() => setOpen(false)} />
    </DialogContent>
  </Dialog>
}
