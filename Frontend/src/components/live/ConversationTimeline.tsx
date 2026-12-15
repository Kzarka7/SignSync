import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  onChooseMeaning,
  onReplay,
  headerActions,
  footer,
  className = '',
}: {
  messages: ConversationMessage[];
  onCorrect?: (message: ConversationMessage, correctedLabel: string, glossIndex?: number) => void;
  onChooseMeaning?: (message: ConversationMessage, meaning: { en: string; spoken?: string }) => void;
  onReplay?: (message: ConversationMessage) => void;
  headerActions?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Right padding matches the left; while a scrollbar shows, the
  // padding shrinks by its 8 px track so the gap to the card edge stays the same.
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const update = () => setScrolling(container.scrollHeight > container.clientHeight + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [messages.length]);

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
    <Card className={`live-card flex min-h-0 flex-col gap-4 p-4 sm:gap-5 sm:p-5 ${className}`}>
      <div className="live-card-head -mx-4 -mt-4 flex min-h-[4.25rem] flex-wrap items-center justify-between gap-2 px-4 sm:-mx-5 sm:-mt-5 sm:px-5">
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
        data-scrolling={scrolling || undefined}
        className="custom-scrollbar -mr-4 flex min-h-[12rem] flex-1 flex-col gap-2 overflow-y-auto pr-4 data-[scrolling]:pr-2 sm:-mr-5 sm:pr-5 sm:data-[scrolling]:pr-3"
      >
        {messages.length === 0 && (
          <div className="m-auto max-w-sm py-6 text-center text-base text-text-2">
            {t("Signed and spoken messages appear here. Press Start recognition when the signer is ready, or reply below.")}
          </div>
        )}
        {messages.map((m, index) => (
          <div key={m.id} data-message-id={m.id} tabIndex={-1} className="rounded-xl outline-none ring-amber transition-shadow duration-300 data-[flash]:ring-4">
            <MessageBubble message={m} showConfidenceBreakdown onCorrect={onCorrect} onChooseMeaning={onChooseMeaning} onReplay={onReplay}
              emphasis={index === messages.length - 1} />
          </div>
        ))}
      </div>
      {footer}
    </Card>
  );
}
