import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ConfirmDialog from '../components/shared/ConfirmDialog'
import { deleteSessionSynced } from "../services/historySync";
import { useSessionHistory } from "../hooks/useSyncedList";
import PageHeader from "../components/layout/PageHeader";
import Page from '../components/layout/Page'
import FilterBar, {
  SettingFilter,
  RangeFilter,
} from "../components/history/FilterBar";
import Button from "../components/shared/Button";
import { Download, Trash2 } from "lucide-react";
import SessionHistoryCard from "../components/history/SessionHistoryCard";
import Card from "../components/shared/Card";
import { ConversationSession, SavedSession } from "../types/session";
import { CONVERSATION_TYPE_LABELS } from "../types/conversation";
import { t } from '../i18n'

const RANGE_DAYS: Record<RangeFilter, number | null> = {
  "7d": 7,
  "30d": 30,
  all: null,
};

function toConversationSession(saved: SavedSession): ConversationSession {
  return {
    id: saved.id,
    title: saved.sessionName,
    location: t(CONVERSATION_TYPE_LABELS[saved.conversationType] ?? "Other"),
    type: saved.conversationType ?? "other",
    startedAt: saved.startedAt,
    durationMinutes: Math.max(0, Math.round(saved.durationSeconds / 60)),
    messageCount: saved.messages.length,
    avgConfidence: saved.avgConfidence ?? undefined,
  };
}

export default function HistoryPage() {
  const navigate = useNavigate();

  // Local copy, kept in sync with the backend (History survives a cleared
  // browser as long as the server has it). Real recorded sessions only.
  const storedSessions = useSessionHistory();

  const [search, setSearch] = useState("");
  const [setting, setSetting] = useState<SettingFilter>("all");
  const [range, setRange] = useState<RangeFilter>("all");
  const [sessionPendingDeletion, setSessionPendingDeletion] = useState<ConversationSession | null>(null)

  const allSessions = useMemo(() => {
    return storedSessions
      .map(toConversationSession)
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
      );
  }, [storedSessions]);

  const filteredSessions = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    const rangeDays = RANGE_DAYS[range];
    const cutoff =
      rangeDays !== null ? Date.now() - rangeDays * 24 * 60 * 60 * 1000 : null;

    return allSessions.filter((session) => {
      const matchesSearch =
        searchLower === "" ||
        session.title.toLowerCase().includes(searchLower) ||
        session.location.toLowerCase().includes(searchLower);

      const matchesSetting = setting === "all" || session.type === setting;

      const matchesRange =
        cutoff === null || new Date(session.startedAt).getTime() >= cutoff;

      return matchesSearch && matchesSetting && matchesRange;
    });
  }, [allSessions, search, setting, range]);

  const filtersApplied = search.trim() !== "" || setting !== "all" || range !== "all";
  function clearFilters() {
    setSearch("");
    setSetting("all");
    setRange("all");
  }

  function handleOpen(session: ConversationSession) {
    navigate(`/summary/${session.id}`);
  }

  function handleDelete(session: ConversationSession) {
    deleteSessionSynced(session.id); // local copy now, server too (retried if offline)
    setSessionPendingDeletion(null)
  }

  // Multi-select: ids of the ticked sessions (only those still shown count).
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false)
  // Selecting is off until one of the two buttons starts it, for that action only.
  const [selectMode, setSelectMode] = useState<'export' | 'delete' | null>(null)
  function stopSelecting() {
    setSelectMode(null)
    setSelectedIds(new Set())
  }
  const selectedShown = filteredSessions.filter(s => selectedIds.has(s.id))
  const allShownSelected = filteredSessions.length > 0 && selectedShown.length === filteredSessions.length
  function toggleSelected(session: ConversationSession, on: boolean) {
    setSelectedIds(prev => { const next = new Set(prev); if (on) next.add(session.id); else next.delete(session.id); return next })
  }
  function toggleAllShown() {
    setSelectedIds(allShownSelected ? new Set() : new Set(filteredSessions.map(s => s.id)))
  }
  function downloadSelected() {
    const payload = selectedShown.map(s => storedSessions.find(x => x.id === s.id) ?? s)
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `signsync-sessions-${new Date().toISOString().slice(0, 10)}-${payload.length}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
  function deleteSelected() {
    selectedShown.forEach(s => deleteSessionSynced(s.id))
    setConfirmingBulkDelete(false)
    stopSelecting()
  }

  function handleDownload(session: ConversationSession) {
    const stored = storedSessions.find((s) => s.id === session.id);
    const payload = stored ?? session;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${session.title.trim().replace(/\s+/g, "-").toLowerCase() || "session"}-${session.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Page className="flex h-full flex-col">
      <div className="shrink-0">
        <PageHeader
          title={t("History")}
          description={t("Find a past conversation to read or export it.")}
        />
      </div>
      <Card className="tint-card flex min-h-0 flex-1 flex-col p-4 sm:p-5">
        <div className="shrink-0 border-b border-border pb-4">
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            setting={setting}
            onSettingChange={setSetting}
            range={range}
            onRangeChange={setRange}
          />
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-3 pr-1 custom-scrollbar">
          {/* One row above the list. Normally: the count, Clear filters, and two small
              buttons that start selecting (to export or to delete). While selecting:
              tick all, the count, Cancel and the one action. Checkboxes show only then. */}
          <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-2 pl-1 pr-[17px] sm:pr-[21px]">
            {selectMode ? (
              <p className="text-sm font-semibold text-text-2" aria-live="polite">
                {t('{n} selected', { n: selectedShown.length })}
              </p>
            ) : (
              <p className="text-sm font-semibold text-text-2" aria-live="polite">
                {filteredSessions.length === 1 ? t('1 session shown') : t('{n} sessions shown', { n: filteredSessions.length })}
              </p>
            )}
            <div className="flex items-center gap-2">
              {selectMode ? (
                <>
                  <Button size="md" onClick={stopSelecting}>{t("Cancel")}</Button>
                  {selectMode === 'export' ? (
                    <Button size="md" variant="primary" disabled={selectedShown.length === 0} onClick={() => { downloadSelected(); stopSelecting() }}>
                      <Download size={18} aria-hidden="true" />{t('Export ({n})', { n: selectedShown.length })}
                    </Button>
                  ) : (
                    <Button size="md" variant="danger-solid" disabled={selectedShown.length === 0} onClick={() => setConfirmingBulkDelete(true)}>
                      <Trash2 size={18} aria-hidden="true" />{t('Delete ({n})', { n: selectedShown.length })}
                    </Button>
                  )}
                  {/* Select all: a bare checkbox in the same column as each card's checkbox. */}
                  <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center" title={t("Select all shown")}>
                    <input type="checkbox" checked={allShownSelected} onChange={toggleAllShown} className="h-5 w-5 cursor-pointer accent-signal"
                      aria-label={t("Select all shown")} />
                  </label>
                </>
              ) : (
                <>
                  {filtersApplied && filteredSessions.length > 0 && <Button size="sm" onClick={clearFilters}>{t("Clear filters")}</Button>}
                  {filteredSessions.length > 0 && (
                    <>
                      <Button size="md" title={t("Select sessions to export")} onClick={() => setSelectMode('export')}
                        className="min-h-11 justify-center !border-signal/30 !bg-signal-light !text-signal enabled:hover:!border-signal enabled:hover:!bg-signal enabled:hover:!text-white">
                        <Download size={18} aria-hidden="true" />{t("Select to export")}
                      </Button>
                      <Button size="md" variant="danger" title={t("Select sessions to delete")} onClick={() => setSelectMode('delete')}
                        className="min-h-11 justify-center enabled:hover:!border-danger enabled:hover:!bg-danger enabled:hover:!text-white">
                        <Trash2 size={18} aria-hidden="true" />{t("Select to delete")}
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          {filteredSessions.length === 0 && (
            <div className="flex flex-col items-center gap-4 rounded-xl2 bg-sky px-5 py-10 text-center text-base leading-relaxed text-text-2">
              {storedSessions.length === 0 ? (
                <>
                  <p>{t("No sessions yet. Each conversation you finish is saved here.")}</p>
                  <Link to="/setup" className="inline-flex min-h-11 items-center rounded-lg bg-signal px-4 font-semibold text-white hover:bg-signal-hover">{t("Start a conversation")}</Link>
                </>
              ) : (
                <>
                  <p>{t("No sessions match your filters.")}</p>
                  <Button onClick={clearFilters}>{t("Clear filters")}</Button>
                </>
              )}
            </div>
          )}
          {filteredSessions.map((s) => (
            <SessionHistoryCard
              key={s.id}
              session={s}
              onOpen={handleOpen}
              onDownload={handleDownload}
              onDelete={setSessionPendingDeletion}
              selected={selectedIds.has(s.id)}
              onSelectChange={selectMode ? toggleSelected : undefined}
            />
          ))}
        </div>
      </Card>

      {confirmingBulkDelete && (
        <ConfirmDialog title={t("Delete the selected sessions?")} confirmLabel={t("Delete sessions")} cancelLabel={t("Keep sessions")}
          onConfirm={deleteSelected} onCancel={() => setConfirmingBulkDelete(false)}>
          {selectedShown.length === 1
            ? t("1 session and its transcript will be permanently removed from this device and the SignSync server. This cannot be undone.")
            : t("{n} sessions and their transcripts will be permanently removed from this device and the SignSync server. This cannot be undone.", { n: selectedShown.length })}
        </ConfirmDialog>
      )}
      {sessionPendingDeletion && (
        <ConfirmDialog title={t("Delete this session?")} confirmLabel={t("Delete session")} cancelLabel={t("Keep session")}
          onConfirm={() => handleDelete(sessionPendingDeletion)} onCancel={() => setSessionPendingDeletion(null)}>
          <span className="font-semibold text-ink">{sessionPendingDeletion.title}</span>{" "}{t("and its transcript will be permanently removed from this device and the SignSync server.")}
        </ConfirmDialog>
      )}
    </Page>
  );
}
