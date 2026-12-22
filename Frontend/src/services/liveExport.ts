import type { ConversationMessage } from '../types/message'

export const CONVERSATION_ONLY_NOTICE = 'Only the conversation was exported. To include hand and body movement, sign with recognition on, then export again.'

// Developer mode's one Live export. After a recognition run it is the Recognition Lab's camera export with this
// conversation's messages (scripts/replayCameraDiagnostics.cjs replays it). With no recorded frames it is the messages
// alone, under another file name, so a file without movement is never mistaken for a recording.
export function liveExport(report: { summary: { frameCount: number } } | null, messages: ConversationMessage[], now = new Date()) {
  const time = now.toISOString().replace(/[:.]/g, '-')
  if (!report || report.summary.frameCount === 0) {
    return { name: `signsync-conversation-only-${time}.json`, json: JSON.stringify(messages, null, 2), hasMovement: false }
  }
  return { name: `signsync-camera-diagnostics-live-${time}.json`, json: JSON.stringify({ ...report, liveMessages: messages }), hasMovement: true }
}
