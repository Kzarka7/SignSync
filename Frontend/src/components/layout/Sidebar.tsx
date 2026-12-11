import { Link, NavLink, useLocation } from "react-router-dom";
import { LIVE_CONVERSATION_LABEL, LIVE_FINGERSPELLING_LABEL } from '../../services/landmarks/liveRecognitionPolicy'
import { useAppSettings } from '../../store/appSettingsStore'
import {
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

// 1. Define the props interface
interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  live?: boolean;
  activePaths?: string[];
  // Developer tools: listed only when Settings → Developer mode is on.
  developer?: boolean;
}

const navItems: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live", label: "Live conversation", icon: Video, activePaths: ["/live", "/setup"] },
  { to: "/dataset-collector", label: "Dataset Collector", icon: Database, developer: true },
  { to: "/recognition-lab", label: "Recognition lab", icon: FlaskConical, developer: true },
  { to: "/live-test", label: "Live test run", icon: ClipboardCheck, developer: true },
  { to: "/history", label: "History", icon: History, activePaths: ["/history", "/summary"] },
  { to: "/learn", label: "Learn signs", icon: GraduationCap },
  { to: "/faq", label: "FAQ", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings },
];

// 2. Type the props parameter
export default function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
  const { pathname } = useLocation();
  const developerMode = useAppSettings((s) => s.developerMode);
  // A developer page that is open stays listed, so the user can see where they are.
  const visibleItems = navItems.filter(
    (item) => !item.developer || developerMode || pathname === item.to,
  );

  return (
    <aside className="bg-sky text-ink border-r border-border px-2 py-4 flex flex-col gap-1.5 transition-all duration-300">
      {/* Logo & Toggle Button */}
      <div
        className={`flex items-center ${
          isCollapsed ? "justify-start" : "justify-between pl-1.5"
        } gap-2.5 mb-6`}
      >
        {!isCollapsed && (
          <NavLink
            to="/dashboard"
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
          className="group rounded-[10px] hover:bg-surface text-text-2 hover:text-ink transition-colors"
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

      {/* Navigation */}
      <nav aria-label={t("Main")} className="flex flex-col gap-1.5">
      {visibleItems.map(({ to, label, icon: Icon, live, activePaths }) => {
        // activePaths entries are matched as exact-or-prefix, so a static
        // entry like "/setup" also covers dynamic children the route table
        // doesn't spell out here, e.g. "/summary" covers "/summary/:id".
        const isActive = activePaths
          ? activePaths.some((p) => pathname === p || pathname.startsWith(`${p}/`))
          : pathname === to;

        return (
          <Link
            key={to}
            to={to}
            aria-current={isActive ? "page" : undefined}
            title={isCollapsed ? t(label) : undefined}
            className={`flex items-center ${
              isCollapsed ? "py-3 px-3" : "gap-3 px-3"
            } py-2.5 rounded-[10px] text-base font-medium transition-colors ${
              isActive
                ? "border border-border bg-surface font-semibold text-signal shadow-sm"
                : "border border-transparent text-text-2 hover:bg-surface hover:text-ink"
            }`}
          >
            <Icon size={20} className="flex-shrink-0" />

            {!isCollapsed && <span className="truncate">{t(label)}</span>}

            {live && (
              <span
                className={`w-1.5 h-1.5 rounded-full bg-success shadow-[0_0_0_3px_rgba(31,170,89,0.25)] ${
                  isCollapsed ? "absolute top-2 right-2" : "ml-auto"
                }`}
              />
            )}
          </Link>
        );
      })}
      </nav>

      {isCollapsed ? (
        <div className="mt-auto flex flex-col items-center px-1 py-1.5 rounded-xl border border-border bg-surface text-xs text-text-2 leading-relaxed"
          title={t('Live models: {signs}, {letters}', { signs: LIVE_CONVERSATION_LABEL, letters: LIVE_FINGERSPELLING_LABEL })}>
          v{APP_VERSION}
        </div>
      ) : (
        <div className="mt-auto p-3.5 rounded-xl border border-border bg-surface text-sm text-text-2 leading-relaxed">
          <b className="block text-sm text-ink font-display mb-0.5">{t("Live models")}</b>
          {LIVE_CONVERSATION_LABEL} · {LIVE_FINGERSPELLING_LABEL}
          <span className="block text-xs">{t("App v{version}", { version: APP_VERSION })}</span>
        </div>
      )}
    </aside>
  );
}
