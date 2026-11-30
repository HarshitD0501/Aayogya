"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown } from "lucide-react";

/**
 * Aanya-parity editorial conversation transcript (`AgentChatTranscript` +
 * `Conversation` + `Message` + pulsing `AgentChatIndicator`).
 *
 * - User messages render as right-aligned warm-sand pills (`rounded-[22px]`).
 * - Assistant messages render as open, borderless prose directly on canvas.
 * - Thinking state renders Aanya's pulsing indicator dot.
 */
export default function VoiceTranscript({ messages, agentState }) {
  const scrollRef = useRef(null);
  const [pinnedBottom, setPinnedBottom] = useState(true);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedBottom(distanceFromBottom < 48);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinnedBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, agentState, pinnedBottom]);

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setPinnedBottom(true);
  };

  const formatTimeTitle = (ts) => {
    try {
      return new Date(ts).toLocaleTimeString([], { timeStyle: "short" });
    } catch {
      return "";
    }
  };

  return (
    <div className="sahayak-transcript-shell">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="sahayak-transcript-scroll"
        role="log"
        aria-live="polite"
        aria-label="Conversation transcript"
      >
        {messages.map((item) => {
          const isUser = item.role === "user";
          const timeTitle = formatTimeTitle(item.timestamp);

          return (
            <div
              key={item.id}
              title={timeTitle}
              className={`sahayak-msg-group ${isUser ? "is-user" : "is-assistant"}`}
            >
              <div className={`sahayak-msg-content ${isUser ? "is-user" : "is-assistant"}`}>
                <p className="sahayak-msg-text">
                  {item.text}
                  {!item.final && <span className="sahayak-stream-cursor" aria-hidden="true" />}
                </p>
              </div>
            </div>
          );
        })}

        <AnimatePresence>
          {agentState === "thinking" && (
            <motion.div
              key="sahayak-thinking-indicator"
              initial={{ opacity: 0, scale: 0.2 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.2 }}
              transition={{ duration: 0.15 }}
              className="sahayak-msg-group is-assistant"
              aria-label="Sahayak is thinking"
            >
              <span className="sahayak-chat-dot-pulse" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!pinnedBottom && messages.length > 0 && (
        <button
          type="button"
          onClick={jumpToLatest}
          aria-label="Scroll to latest message"
          className="sahayak-scroll-btn"
        >
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
