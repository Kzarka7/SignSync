import { Search } from 'lucide-react'
import Dropdown from '../shared/Dropdown'
import { ConversationType, CONVERSATION_TYPE_LABELS } from '../../types/conversation'
import { t } from '../../i18n'

// The same four settings Session setup offers, so a session is found under
// the name it was started with.
export type SettingFilter = 'all' | ConversationType
export type RangeFilter = 'all' | '7d' | '30d'

interface FilterBarProps {
  search: string
  onSearchChange: (value: string) => void
  setting: SettingFilter
  onSettingChange: (value: SettingFilter) => void
  range: RangeFilter
  onRangeChange: (value: RangeFilter) => void
}

// Fully controlled - HistoryPage owns the filter state and the filtered list.
export default function FilterBar({
  search,
  onSearchChange,
  setting,
  onSettingChange,
  range,
  onRangeChange,
}: FilterBarProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <label className="relative min-w-0 flex-1 sm:min-w-[16rem]">
        <span className="sr-only">{t("Search sessions")}</span>
        <Search size={19} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t("Search by session name or setting")}
          className="min-h-11 w-full rounded-lg border border-border bg-white py-2.5 pl-10 pr-3 text-base font-medium text-ink placeholder:text-text-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-signal"
        />
      </label>
      <Dropdown
        value={setting}
        onChange={(v) => onSettingChange(v as SettingFilter)}
        ariaLabel={t("Setting")}
        options={[
          { label: t('All settings'), value: 'all' },
          ...(Object.keys(CONVERSATION_TYPE_LABELS) as ConversationType[]).map(type => ({ label: t(CONVERSATION_TYPE_LABELS[type]), value: type })),
        ]}
        className="min-w-[180px]"
      />
      <Dropdown
        value={range}
        onChange={(v) => onRangeChange(v as RangeFilter)}
        ariaLabel={t("Date range")}
        options={[
          { label: t('All time'), value: 'all' },
          { label: t('Last 30 days'), value: '30d' },
          { label: t('Last 7 days'), value: '7d' },
        ]}
        className="min-w-[150px]"
      />
    </div>
  )
}
