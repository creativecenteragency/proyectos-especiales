import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

// Nombre de una persona con edición en el lugar. Si todavía no tiene nombre se muestra `fallback` (su email).
export default function EditableName({
  value,
  fallback,
  onSave,
  className = '',
}: {
  value: string | null | undefined
  fallback: string
  onSave: (name: string) => Promise<string | null>
  className?: string
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function open() {
    setName(value ?? '')
    setError(null)
    setEditing(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const message = await onSave(name.trim())
    setSaving(false)
    if (message) setError(message)
    else setEditing(false)
  }

  if (!editing) {
    return (
      <span className={`inline-flex items-center gap-1.5 ${className}`}>
        <span>{value || fallback}</span>
        <button type="button" onClick={open} className="text-xs text-brand-orange hover:underline">
          {value ? t('common.editName') : t('common.addName')}
        </button>
      </span>
    )
  }

  return (
    <form onSubmit={handleSubmit} className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <input
        autoFocus
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        placeholder={t('common.fullName')}
        aria-label={t('common.fullName')}
        className="text-sm px-2 py-1 rounded-md border border-brand-line text-brand-carbon bg-white"
      />
      <button type="submit" disabled={saving || !name.trim()} className="text-xs font-semibold px-2 py-1 rounded-md bg-brand-orange text-white disabled:opacity-50">
        {saving ? t('common.saving') : t('common.saveChanges')}
      </button>
      <button type="button" onClick={() => setEditing(false)} className="text-xs text-brand-gray hover:underline">
        {t('common.cancel')}
      </button>
      {error && <span className="text-xs text-brand-red">{error}</span>}
    </form>
  )
}
