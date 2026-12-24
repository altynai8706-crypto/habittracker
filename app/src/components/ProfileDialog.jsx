import { useRef, useState } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog'
import { normalizePhoto } from '../lib/photo.js'

// Редактирует независимый черновик профиля с отменой и локальной обработкой фотографии.
export default function ProfileDialog({ appearance, onSave, disabled }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [photo, setPhoto] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const photoRequest = useRef(0)
  const nameInput = useRef(null)
  const photoInput = useRef(null)

  // Открывает свежий черновик или отменяет все несохранённые изменения.
  function changeOpen(nextOpen) {
    photoRequest.current += 1
    setLoading(false)
    setError('')
    setName(appearance.name)
    setPhoto(appearance.photo)
    setOpen(nextOpen)
  }

  // Подготавливает фото и игнорирует результат отменённого запроса.
  async function changePhoto(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const request = ++photoRequest.current
    setLoading(true)
    setError('')
    try {
      const nextPhoto = await normalizePhoto(file)
      if (request === photoRequest.current) setPhoto(nextPhoto)
    } catch (failure) {
      if (request === photoRequest.current) {
        setError(failure.message || 'Не удалось подготовить фотографию.')
        photoInput.current?.focus()
      }
    } finally {
      if (request === photoRequest.current) {
        setLoading(false)
        if (photoInput.current) photoInput.current.value = ''
      }
    }
  }

  // Удаляет фотографию только из черновика до нажатия «Сохранить».
  function removePhoto() {
    photoRequest.current += 1
    setPhoto('')
    setLoading(false)
    setError('')
    if (photoInput.current) photoInput.current.value = ''
  }

  // Сохраняет профиль и оставляет ввод при ошибке хранилища.
  function submitProfile(event) {
    event.preventDefault()
    if (loading) return
    const result = onSave({ ...appearance, name: name.trim(), photo })
    if (result.ok) changeOpen(false)
    else {
      setError(result.error)
      nameInput.current?.focus()
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-12 px-4" disabled={disabled}>Изменить профиль</Button></DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-12">Ваш профиль</DialogTitle>
          <DialogDescription>Имя и фото хранятся только в этом браузере.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitProfile} className="grid min-w-0 gap-4">
          <div className="grid gap-2">
            <Label htmlFor="profile-name">Как к вам обращаться?</Label>
            <Input id="profile-name" ref={nameInput} className="min-h-12" value={name} onChange={event => setName(event.target.value)} autoComplete="off" />
          </div>
          <div className="flex items-center gap-4">
            {photo ? <img src={photo} alt="Предпросмотр фото" className="size-24 shrink-0 rounded-2xl object-cover" /> : <div className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-secondary text-3xl" aria-label="Без фотографии">☀</div>}
            <Button type="button" variant="outline" className="min-h-12 whitespace-normal px-4" onClick={removePhoto} disabled={!photo && !loading}>Удалить фото</Button>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="profile-photo">Фото JPEG, PNG или WebP</Label>
            <input ref={photoInput} id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={changePhoto} aria-describedby="photo-hint profile-error" className="min-h-12 w-full min-w-0 rounded-lg border border-input p-2 text-sm file:mr-2 file:min-h-12 file:rounded-lg file:bg-secondary file:px-4 file:text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring" />
            <p id="photo-hint" className="text-sm text-muted-foreground">До 5 МиБ. Фото обрезается по центру до 256 × 256.</p>
          </div>
          {loading && <p role="status">Готовим фотографию…</p>}
          <p id="profile-error" role="alert" className="break-words text-sm text-destructive">{error}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-12 px-4" onClick={() => changeOpen(false)}>Отмена</Button>
            <Button type="submit" className="min-h-12 px-4" disabled={loading || disabled}>Сохранить</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
