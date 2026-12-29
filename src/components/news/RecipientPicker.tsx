import { useTranslation } from 'react-i18next'
import type { Member, NotifyChoice } from '../../lib/news'

interface Props {
  members: Member[]
  value: NotifyChoice
  onChange: (value: NotifyChoice) => void
}

// Una casilla por persona del proyecto, más el idioma en el que sale el correo.
export default function RecipientPicker({ members, value, onChange }: Props) {
  const { t } = useTranslation()
  const all = members.length > 0 && value.userIds.length === members.length
  const toggle = (id: string) => onChange({ ...value, userIds: value.userIds.includes(id) ? value.userIds.filter((x) => x !== id) : [...value.userIds, id] })

  if (members.length === 0) return <p className="text-sm text-brand-gray">{t('news.notify.noMembers')}</p>

  return (
    <div className="space-y-2 rounded-lg border border-brand-line p-3">
      <label className="flex items-center gap-2 text-sm font-semibold text-brand-carbon">
        <input type="checkbox" checked={all} onChange={() => onChange({ ...value, userIds: all ? [] : members.map((m) => m.id) })} />
        {t('news.notify.everyone')}
      </label>
      <ul className="grid gap-1 sm:grid-cols-2">
        {members.map((m) => (
          <li key={m.id}>
            <label className="flex items-start gap-2 text-sm text-brand-carbon">
              <input type="checkbox" className="mt-1" checked={value.userIds.includes(m.id)} onChange={() => toggle(m.id)} />
              <span className="min-w-0">
                <span className="block truncate">{m.name || m.email}</span>
                <span className="block truncate text-xs text-brand-gray">
                  {m.name ? `${m.email} · ` : ''}
                  {t(m.role === 'team' ? 'news.notify.team' : 'news.notify.client')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-2 text-sm text-brand-gray">
        {t('news.notify.language')}
        <select value={value.lang} onChange={(e) => onChange({ ...value, lang: e.target.value as NotifyChoice['lang'] })} className="rounded-md border border-brand-line bg-white px-2 py-1 text-sm">
          <option value="es">Español</option>
          <option value="pt">Português</option>
        </select>
      </label>
    </div>
  )
}
