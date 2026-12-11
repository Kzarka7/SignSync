import { useLayoutEffect, useRef } from "react";
import { ConversationMessage } from "../../types/message";
import MessageBubble from "./MessageBubble";
import Card from "../shared/Card";
import { t } from '../../i18n'

export default function ConversationTimeline({
  messages,
  onCorrect,
  onReplay,
}: {
  messages: ConversationMessage[];
  onCorrect?: (message: ConversationMessage, correctedLabel: string) => void;
  onReplay?: (message: ConversationMessage) => void;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const threshold = 100;
    const distanceToBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const shouldScroll = distanceToBottom <= threshold + 150;

    if (shouldScroll) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages]);

  return (
    <Card>
      <div
        ref={scrollContainerRef}
        role="log"
        aria-live="polite"
        aria-label={t("Conversation")}
        tabIndex={0}
        className="max-h-[430px] overflow-y-auto flex flex-col divide-y divide-border pr-2 custom-scrollbar"
      >
        {messages.length === 0 && (
          <div className="text-base text-text-2 py-6 text-center">
            {t("Waiting for the first signed or spoken message...")}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className="py-3 first:pt-0 last:pb-0">
            <MessageBubble message={m} showConfidenceBreakdown onCorrect={onCorrect} onReplay={onReplay} />
          </div>
        ))}
      </div>
    </Card>
  );
}
