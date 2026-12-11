import { ReactNode, useLayoutEffect, useRef } from "react";
import { ConversationMessage } from "../../types/message";
import MessageBubble from "./MessageBubble";
import Card from "../shared/Card";
import { t } from '../../i18n'

// The conversation is the Live page's main area (Clear Window Rule, finding
// L1): its own tall column, newest message at the bottom next to the reply
// box and set larger, older ones scrolling above.
export default function ConversationTimeline({
  messages,
  onCorrect,
  onReplay,
  headerActions,
  footer,
  className = '',
}: {
  messages: ConversationMessage[];
  onCorrect?: (message: ConversationMessage, correctedLabel: string) => void;
  onReplay?: (message: ConversationMessage) => void;
  headerActions?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Follow new messages, unless someone has scrolled up to read back.
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceToBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceToBottom <= 250) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      container.scrollTo({ top: container.scrollHeight, behavior: reduce ? "auto" : "smooth" });
    }
  }, [messages]);

  return (
    <Card className={`flex min-h-0 flex-col gap-3 p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-ink">
          {t("Conversation")}{" "}
          <span className="text-base font-semibold text-text-2">
            {messages.length === 1 ? t("1 message") : t("{n} messages", { n: messages.length })}
          </span>
        </h2>
        {headerActions}
      </div>
      <div
        ref={scrollContainerRef}
        role="log"
        aria-live="polite"
        aria-label={t("Conversation")}
        tabIndex={0}
        className="custom-scrollbar flex min-h-[12rem] flex-1 flex-col divide-y divide-border overflow-y-auto pr-2"
      >
        {messages.length === 0 && (
          <div className="m-auto max-w-sm py-6 text-center text-base text-text-2">
            {t("Signed and spoken messages appear here. Press Start recognition when the signer is ready, or reply below.")}
          </div>
        )}
        {messages.map((m, index) => (
          <div key={m.id} data-message-id={m.id} tabIndex={-1} className="rounded-md py-3 outline-none transition-colors duration-300 first:pt-0 last:pb-0 data-[flash]:bg-amber-light">
            <MessageBubble message={m} showConfidenceBreakdown onCorrect={onCorrect} onReplay={onReplay}
              emphasis={index === messages.length - 1} />
          </div>
        ))}
      </div>
      {footer}
    </Card>
  );
}
