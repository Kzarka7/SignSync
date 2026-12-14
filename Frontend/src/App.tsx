import { useEffect, useRef, useState } from 'react'
import { Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom'
import Sidebar from './components/layout/Sidebar'
import { useStageFullscreen } from './hooks/useStageFullscreen'
import DashboardPage from './pages/DashboardPage'
import HomePage from './pages/HomePage'
import SessionSetupPage from './pages/SessionSetupPage'
import LiveConversationPage from './pages/LiveConversationPage'
import SessionSummaryPage from './pages/SessionSummaryPage'
import HistoryPage from './pages/HistoryPage'
import FAQPage from './pages/FAQPage'
import SettingsPage from './pages/SettingsPage'
import DatasetCollectorPage from './pages/DatasetCollectorPage'
import RecognitionLabPage from './pages/RecognitionLabPage'
import LearnPage from './pages/LearnPage'
import PrivacyPage from './pages/PrivacyPage'
import LiveTestPage from './pages/LiveTestPage'
import TouchKeyboard from './components/shared/TouchKeyboard'
import { useAppSettings } from './store/appSettingsStore'
import { setLanguage } from './i18n'
import { t } from './i18n'
import { pageTitle } from './services/pageTitle'

function LegacySummaryRedirect() {
  const { sessionId } = useParams()
  return <Navigate to={`/summary/${encodeURIComponent(sessionId ?? '')}`} replace />
}

export default function App() {
  const pathname = useLocation().pathname
  const highContrast = useAppSettings(s => s.highContrast)
  const largeText = useAppSettings(s => s.largeText)
  const language = useAppSettings(s => s.language)
  const developerMode = useAppSettings(s => s.developerMode)
  const touchKeyboard = useAppSettings(s => s.touchKeyboard)
  // Height the on-screen keyboard covers; the page grows by as much so nothing hides under it.
  const [keyboardInset, setKeyboardInset] = useState(0)
  // Set before children render; the routes below remount when it changes.
  setLanguage(language)
  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast)
    document.documentElement.classList.toggle('large-text', largeText)
    document.documentElement.lang = language === 'fil' ? 'fil' : 'en'
  }, [highContrast, largeText, language])
  // New page: update the tab title and move keyboard focus to the content,
  // as a full page load would. Skipped on first load so focus starts at the top.
  const mainRef = useRef<HTMLElement>(null)
  const firstRoute = useRef(true)
  useEffect(() => {
    document.title = pageTitle(pathname)
    if (firstRoute.current) { firstRoute.current = false; return }
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname, language])
  const collectorPage = pathname === '/dataset-collector'
  const captureWorkspace = collectorPage || pathname === '/recognition-lab'
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 639px)').matches)
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false)
  const mobileNavigation = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)')
    const update = () => { setNarrow(media.matches); setMobileNavigationOpen(false) }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => setMobileNavigationOpen(false), [pathname])
  useEffect(() => {
    if (!captureWorkspace || !narrow || !mobileNavigationOpen) return
    const previous = document.activeElement as HTMLElement | null
    const controls = mobileNavigation.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
    controls?.[0]?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileNavigationOpen(false) }
      if (event.key !== 'Tab' || !controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keyboard)
    return () => { document.removeEventListener('keydown', keyboard); previous?.focus() }
  }, [captureWorkspace, narrow, mobileNavigationOpen])
  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem('daloy:sidebar-collapsed') === 'true'
  )
  // Below 1100 px (projectors, small laptops, Windows scaling at 125-150%)
  // the sidebar collapses to icons; the toggle opens it until the next page.
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1099px)').matches)
  const [compactExpanded, setCompactExpanded] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1099px)')
    const update = () => { setCompact(media.matches); setCompactExpanded(false) }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => setCompactExpanded(false), [pathname])
  // Live is a full-width stage (avatar, camera, panels over it), so the sidebar
  // starts as the icon rail there too; the toggle opens it until the next page.
  const railByDefault = compact || pathname === '/live'
  // Full screen on Live (topbar button): the stage takes the whole screen, no sidebar.
  const fullscreen = useStageFullscreen()
  const stageOnly = fullscreen && pathname === '/live'
  const sidebarCollapsed = railByDefault ? !compactExpanded : isCollapsed

  function toggleSidebar() {
    if (captureWorkspace && narrow) { setMobileNavigationOpen(previous => !previous); return }
    if (railByDefault) { setCompactExpanded(previous => !previous); return }
    setIsCollapsed((prev) => {
      const next = !prev
      localStorage.setItem('daloy:sidebar-collapsed', String(next))
      return next
    })
  }

  return (
    <div className={`grid ${stageOnly ? 'grid-cols-[minmax(0,1fr)]' : captureWorkspace && narrow || sidebarCollapsed ? 'grid-cols-[60px_minmax(0,1fr)]' : 'grid-cols-[256px_minmax(0,1fr)]'} min-h-screen ${captureWorkspace ? 'min-h-[100dvh]' : 'h-screen transition-[grid-template-columns] duration-200 ease-out motion-reduce:transition-none'}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-ink focus:shadow-lg"
        onClick={event => { event.preventDefault(); mainRef.current?.focus() }}>
        {t("Skip to main content")}
      </a>
      {captureWorkspace && narrow && mobileNavigationOpen && <button aria-label={t("Close navigation")} className="fixed inset-0 z-40 bg-ink/30" onClick={() => setMobileNavigationOpen(false)} />}
      <div ref={mobileNavigation} role={captureWorkspace && narrow && mobileNavigationOpen ? 'dialog' : undefined}
        aria-modal={captureWorkspace && narrow && mobileNavigationOpen || undefined} aria-label={captureWorkspace && narrow && mobileNavigationOpen ? t("Navigation") : undefined}
        className={captureWorkspace && narrow && mobileNavigationOpen ? 'fixed inset-y-0 left-0 z-50 w-64 overflow-y-auto bg-trust [&>aside]:min-h-full' : captureWorkspace ? 'contents [&>aside]:sticky [&>aside]:top-0 [&>aside]:h-[100dvh] [&>aside]:overflow-y-auto' : 'contents'}>
        {!stageOnly && <Sidebar key={language} isCollapsed={captureWorkspace && narrow ? !mobileNavigationOpen : sidebarCollapsed} onToggle={toggleSidebar} />}
      </div>
      <main id="main-content" ref={mainRef} tabIndex={-1} data-collector-page={collectorPage || undefined}
        style={keyboardInset ? { scrollPaddingBottom: keyboardInset + 16 } : undefined} className={`outline-none ${pathname === '/live' ? '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden ' : ''}${stageOnly ? 'min-w-0 p-0 overflow-x-hidden [--main-pad:0px]' : captureWorkspace ? 'col-start-2 min-w-0 px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 overflow-x-hidden' : pathname === '/live' ? 'min-w-0 p-6 overflow-x-hidden [--main-pad:1.5rem]' : 'min-w-0 px-4 py-5 lg:px-8 lg:py-8 overflow-x-hidden [--main-pad:1.25rem] lg:[--main-pad:2rem]'}`}>
        <Routes key={language}>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/home" element={<HomePage />} />
          {/* Statistics: a Developer mode page. Without it, Home. */}
          <Route path="/dashboard" element={developerMode ? <DashboardPage /> : <Navigate to="/home" replace />} />
          <Route path="/setup" element={<SessionSetupPage />} />
          <Route path="/session-setup" element={<Navigate to="/setup" replace />} />
          <Route path="/session-summary/:sessionId" element={<LegacySummaryRedirect />} />
          <Route path="/live" element={<LiveConversationPage />} />
          <Route path="/summary/:sessionId" element={<SessionSummaryPage />} />
          <Route path="/dataset-collector" element={<DatasetCollectorPage />} />
          <Route path="/recognition-lab" element={<RecognitionLabPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/faq" element={<FAQPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/live-test" element={<LiveTestPage />} />
        </Routes>
        {keyboardInset > 0 && <div aria-hidden="true" style={{ height: keyboardInset }} />}
      </main>
      {/* Live keeps its own input for now (owner's hold on Live changes). */}
      <TouchKeyboard mode={touchKeyboard} disabled={pathname === '/live'} onInsetChange={setKeyboardInset} />
    </div>
  )
}
