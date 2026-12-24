import { useState } from 'react'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog'

// Подтверждает удаление одной записи, не затрагивая прошлые снимки.
export default function DeleteEntryDialog({ entry, onDelete, disabled, onDeleted }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  // Закрывает подтверждение только после успешного сохранения списка.
  function confirm() {
    const result = onDelete(entry.id)
    if (result.ok) { setOpen(false); onDeleted() }
    else setError(result.error)
  }
  return <Dialog open={open} onOpenChange={next => { setError(''); setOpen(next) }}>
    <DialogTrigger asChild><Button variant="outline" className="min-h-12" disabled={disabled}>Удалить</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle className="pr-12">Удалить запись?</DialogTitle><DialogDescription className="break-words">«{entry.name}» будет удалено из списка. Прошлые сохранённые дни останутся.</DialogDescription></DialogHeader>
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" className="min-h-12" onClick={() => setOpen(false)}>Отмена</Button><Button className="min-h-12" disabled={disabled} onClick={confirm}>Удалить запись</Button></div>
    </DialogContent>
  </Dialog>
}
