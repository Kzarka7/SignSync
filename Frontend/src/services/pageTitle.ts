import { t } from '../i18n'

// Browser tab title per page, so screen readers and the tab list say where you are.
const PAGE_TITLES: [prefix: string, label: string][] = [
  ['/home', 'Home'],
  ['/dashboard', 'Dashboard'],
  ['/setup', 'Session setup'],
  ['/live', 'Live conversation'],
  ['/summary', 'Session summary'],
  ['/history', 'History'],
  ['/learn', 'Learn signs'],
  ['/faq', 'FAQ'],
  ['/settings', 'Settings'],
  ['/privacy', 'Privacy and your data'],
  ['/dataset-collector', 'Dataset Collector'],
  ['/recognition-lab', 'Recognition lab'],
  ['/live-test', 'Live test run'],
]

export function pageTitle(pathname: string) {
  const match = PAGE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? `${t(match[1])} · SignSync` : 'SignSync'
}
