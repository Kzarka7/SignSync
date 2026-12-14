import { Link, NavLink, useLocation } from "react-router-dom";
import { LIVE_CONVERSATION_LABEL, LIVE_FINGERSPELLING_LABEL, LIVE_JOINT_LABEL, LIVE_SINGLE_MODEL } from '../../services/landmarks/liveRecognitionPolicy'

// Developer mode: the model(s) Live runs (one in the joint v3 profile, see liveRecognitionPolicy.ts).
const LIVE_MODELS_TEXT = LIVE_SINGLE_MODEL ? LIVE_JOINT_LABEL : `${LIVE_CONVERSATION_LABEL} · ${LIVE_FINGERSPELLING_LABEL}`
import { useAppSettings } from '../../store/appSettingsStore'
import {
  House,
  LayoutDashboard,
  Video,
  History,
  BookOpen,
  Settings,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Database,
  FlaskConical,
  GraduationCap,
  ClipboardCheck,
  LucideIcon,
} from "lucide-react";
import { t } from '../../i18n'

const APP_VERSION = __APP_VERSION__

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  activePaths?: string[];
}

// The user's pages, in the order of a visit: start, talk, look back, learn, help, set up.
const userItems: NavItem[] = [
  { to: "/home", label: "Home", icon: House },
  { to: "/live", label: "Live conversation", icon: Video, activePaths: ["/live", "/setup"] },
  { to: "/history", label: "History", icon: History, activePaths: ["/history", "/summary"] },
  { to: "/learn", label: "Learn signs", icon: GraduationCap },
  { to: "/faq", label: "FAQ", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings, activePaths: ["/settings", "/privacy"] },
];

// Developer tools (the statistics Dashboard among them): their own group under a divider, listed only when
// Settings → Developer mode is on (or while one of them is open).
const developerItems: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/dataset-collector", label: "Dataset Collector", icon: Database },
  { to: "/recognition-lab", label: "Recognition lab", icon: FlaskConical },
  { to: "/live-test", label: "Live test run", icon: ClipboardCheck },
];

export default function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
  const { pathname } = useLocation();
  const developerMode = useAppSettings((s) => s.developerMode);
  const visibleDeveloperItems = developerItems.filter(
    (item) => developerMode || pathname === item.to,
  );

  function navLink({ to, label, icon: Icon, activePaths }: NavItem) {
    // activePaths entries are matched as exact-or-prefix, so "/summary"
    // also covers "/summary/:id".
    const isActive = activePaths
      ? activePaths.some((p) => pathname === p || pathname.startsWith(`${p}/`))
      : pathname === to;
    return (
      <Link
        key={to}
        to={to}
        aria-current={isActive ? "page" : undefined}
        aria-label={isCollapsed ? t(label) : undefined}
        title={isCollapsed ? t(label) : undefined}
        className={`shell-item flex min-h-11 items-center rounded-[10px] text-base font-medium ${
          isCollapsed ? "justify-center px-0" : "gap-3 px-3"
        } ${
          isActive
            ? "bg-signal-light font-semibold text-trust"
            : "text-on-trust-nav hover:bg-white/10 hover:text-white"
        }`}
      >
        <Icon size={20} aria-hidden="true" className="shrink-0" />
        {!isCollapsed && <span className="truncate">{t(label)}</span>}
      </Link>
    );
  }

  return (
    <aside className="flex flex-col gap-1.5 bg-trust px-2 py-4 text-on-trust">
      {/* Logo & Toggle Button */}
      <div
        className={`flex items-center ${
          isCollapsed ? "justify-start" : "justify-between pl-1.5"
        } gap-2.5 mb-6`}
      >
        {!isCollapsed && (
          <NavLink
            to="/home"
            className="flex items-center gap-2 overflow-hidden"
          >
            <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-signal to-trust flex-shrink-0" />
            <div className="font-display font-bold text-lg leading-none whitespace-nowrap">
              {t("SignSync")}
            </div>
          </NavLink>
        )}

        <button
          onClick={onToggle}
          className="group rounded-[10px] hover:bg-white/10 text-on-trust-nav hover:text-white transition-colors"
          aria-label={isCollapsed ? t("Open sidebar") : t("Close sidebar")}
        >
          {isCollapsed ? (
            <div className="m-1.5">
              <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-signal to-trust flex-shrink-0 group-hover:hidden" />
              <div className="hidden group-hover:flex items-center justify-center p-1.5">
                <PanelLeftOpen size={20} />
              </div>
            </div>
          ) : (
            <div className="p-3">
              <PanelLeft size={20} className="group-hover:hidden" />
              <PanelLeftClose size={20} className="hidden group-hover:block" />
            </div>
          )}
        </button>
      </div>

      <nav aria-label={t("Main")} className="flex flex-col gap-1">
        {userItems.map(navLink)}
      </nav>

      {visibleDeveloperItems.length > 0 && (
        <nav aria-label={t("Developer tools")} className="mt-4 flex flex-col gap-1 border-t border-white/15 pt-4">
          {!isCollapsed && (
            <p className="px-3 pb-1 text-sm font-semibold text-on-trust-muted">{t("Developer tools")}</p>
          )}
          {visibleDeveloperItems.map(navLink)}
        </nav>
      )}

      {isCollapsed ? (
        <div
          className="mt-auto flex flex-col items-center rounded-xl bg-white/5 px-1 py-1.5 text-xs leading-relaxed text-on-trust-muted"
          title={developerMode ? (LIVE_SINGLE_MODEL ? t('Live model: {model}', { model: LIVE_JOINT_LABEL })
            : t('Live models: {signs}, {letters}', { signs: LIVE_CONVERSATION_LABEL, letters: LIVE_FINGERSPELLING_LABEL })) : undefined}
        >
          v{APP_VERSION}
        </div>
      ) : (
        <div className="mt-auto rounded-xl bg-white/5 p-3.5 text-sm leading-relaxed text-on-trust-muted">
          {developerMode && (
            <>
              <b className="mb-0.5 block font-display text-sm text-on-trust">{LIVE_SINGLE_MODEL ? t("Live model") : t("Live models")}</b>
              <span className="block">{LIVE_MODELS_TEXT}</span>
            </>
          )}
          <span className="block text-xs">{t("App v{version}", { version: APP_VERSION })}</span>
        </div>
      )}
    </aside>
  );
}
