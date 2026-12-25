import { useRef, useState } from 'react'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'
import { backupLimit, parseBackup, stringifyBackup } from '../lib/backup.js'
import { localDate } from '../lib/dates.js'

// Управляет локальными копиями, оставляя замену за отдельным подтверждением.
export default function BackupPanel({ store, onFlush, disabled }) {
  const [expanded, setExpanded] = useState(false)
  const [candidate, setCandidate] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  const restoreRef = useRef(null)
  const inputRef = useRef(null)
  const returnFocus = useRef(null)

  // Сохраняет текстовые черновики перед экспортом и любой заменой.
  function flush() {
    const result = onFlush()
    if (!result.ok) throw Error(result.error)
  }

  // Скачивает проверенную копию через локальный Blob без сетевых запросов.
  function download() {
    try {
      flush()
      const text = stringifyBackup(store.readBackup())
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `my-day-${localDate()}.json`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Файл подготовлен. Проверьте загрузки браузера.')
    } catch (error) { setMessage(error.message) }
  }

  // Читает выбранный файл и показывает состав до любых изменений данных.
  async function selectFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setMessage('')
    try {
      if (file.size > backupLimit) throw Error('Выберите JSON размером не более 10 МиБ (UTF-8).')
      const data = parseBackup(await file.text())
      flush()
      returnFocus.current = fileRef.current
      setCandidate({ data, expected: store.snapshot(), restore: false })
    } catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }

  // Готовит прежнюю копию с тем же подтверждением, что и импорт.
  function restore() {
    try {
      flush()
      returnFocus.current = restoreRef.current
      setCandidate({ data: store.previousBackup(), expected: store.snapshot(), restore: true })
      setMessage('')
    } catch (error) { setMessage(error.message) }
  }

  // Повторно проверяет черновики и контрольные строки непосредственно перед заменой.
  function confirm() {
    try {
      flush()
      const result = store.replaceBackup(candidate.data, candidate.expected)
      if (!result.ok) throw Error(result.error)
      window.location.reload()
    } catch (error) { setMessage(error.message) }
  }

  return <Card id="backup" className="min-w-0 rounded-2xl md:col-span-2">
    <CardHeader><CardTitle className="text-xl">Резервные копии</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 gap-4">
      <Button variant="outline" className="min-h-12 justify-self-start" aria-expanded={expanded} aria-controls="backup-content" onClick={() => setExpanded(!expanded)}>{expanded ? 'Свернуть копии' : 'Открыть копии'}</Button>
      {expanded && <div id="backup-content" className="grid min-w-0 gap-4">
        <p className="text-sm text-muted-foreground">Сохраните JSON на устройстве. Для переноса со старой страницы экспортируйте там копию и выберите её здесь: хранилища разных адресов раздельные.</p>
        <div className="flex flex-wrap gap-4">
          <Button variant="outline" className="min-h-12" disabled={disabled || busy} onClick={download}>Экспорт JSON</Button>
          <Button ref={fileRef} variant="outline" className="min-h-12" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>{busy ? 'Чтение файла…' : 'Импорт JSON'}</Button>
          <Button ref={restoreRef} variant="outline" className="min-h-12 whitespace-normal" disabled={disabled || busy} onClick={restore}>Восстановить прежние данные</Button>
        </div>
        <label htmlFor="backup-file" className="sr-only">Копия My Day до 10 МиБ</label>
        <input ref={inputRef} id="backup-file" type="file" accept=".json,application/json" className="hidden" onChange={selectFile} />
        <p className="text-sm text-muted-foreground">Перед заменой сохраняется одна локальная точка восстановления. Очистка хранилища браузера удаляет её; скачанный файл храните отдельно.</p>
      </div>}
      {message && !candidate && <p role="status" className="break-words text-sm">{message}</p>}
      <Dialog open={candidate !== null} onOpenChange={open => { if (!open) { setCandidate(null); setMessage('') } }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto" onCloseAutoFocus={event => { event.preventDefault(); returnFocus.current?.focus() }}>
          <DialogHeader>
            <DialogTitle className="pr-12">{candidate?.restore ? 'Восстановить прежние данные?' : 'Заменить данные?'}</DialogTitle>
            <DialogDescription>Текущие записи и настройки будут заменены полностью. Перед заменой сохраняется точка восстановления.</DialogDescription>
          </DialogHeader>
          <p>Записей: {candidate?.data.entries?.entries.length ?? 0}. Дней истории: {Object.keys(candidate?.data.entries?.days ?? {}).length}.</p>
          <p className="text-sm text-muted-foreground">Также переносятся категории, количества, заметки, рефлексия, профиль, тема и настроение. После замены страница перезагрузится.</p>
          {message && <p role="alert" className="break-words text-sm text-destructive">{message}</p>}
          <div className="flex flex-wrap gap-4">
            <DialogClose asChild><Button autoFocus variant="outline" className="min-h-12">Отменить</Button></DialogClose>
            <Button className="min-h-12" disabled={disabled} onClick={confirm}>{candidate?.restore ? 'Восстановить данные' : 'Заменить данные'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>
}
