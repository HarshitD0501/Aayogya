"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ChevronDown,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneCall,
  SendHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import VoiceMiniBars from "@/components/voice/VoiceMiniBars";

const DRAWER_MOTION = {
  variants: {
    hidden: { height: 0, opacity: 0, marginBottom: 0 },
    visible: { height: "auto", opacity: 1, marginBottom: 12 },
  },
  transition: { duration: 0.24, ease: "easeOut" },
};

/**
 * Floating Aanya `variant="livekit"` pill bar (`rounded-[31px]`):
 * - Top expandable `lk.chat` composer ready immediately from mount (also works pre-call).
 * - Mic pill with live 3-bar mini visualizer + split device picker.
 * - Transcript/Chat toggle pill, Speaker mute toggle pill, and Voice/END CALL action pill.
 */
export default function VoiceControlBar({
  callState,
  isMuted,
  speakerMuted,
  transcriptOpen,
  messageCount,
  audioDevices,
  selectedDeviceId,
  localAnalyserRef,
  userSpeaking,
  sendingText,
  onSendText,
  onStartVoice,
  onToggleMute,
  onToggleSpeaker,
  onToggleTranscript,
  onSelectDevice,
  onEndCall,
}) {
  const shouldReduceMotion = useReducedMotion();
  const [draft, setDraft] = useState("");
  const [deviceMenuOpen, setDeviceMenuOpen] = useState(false);
  const textareaRef = useRef(null);
  const menuRef = useRef(null);
  const prevTranscriptOpenRef = useRef(transcriptOpen);

  useEffect(() => {
    if (!prevTranscriptOpenRef.current && transcriptOpen) {
      const id = setTimeout(() => {
        textareaRef.current?.focus({ preventScroll: true });
      }, 120);
      prevTranscriptOpenRef.current = transcriptOpen;
      return () => clearTimeout(id);
    }
    prevTranscriptOpenRef.current = transcriptOpen;
    return undefined;
  }, [transcriptOpen]);

  const isConnected = callState === "connected";
  const isConnecting = callState === "connecting";
  const isActive = isConnected || isConnecting;

  useEffect(() => {
    if (!deviceMenuOpen) return undefined;
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setDeviceMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [deviceMenuOpen]);

  const canSend = transcriptOpen && !sendingText && draft.trim().length > 0;

  const submitMessage = async () => {
    const clean = draft.trim();
    if (!clean || !transcriptOpen || sendingText) return;
    setDraft("");
    await onSendText(clean);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleMicPress = () => {
    if (isConnected) {
      onToggleMute();
    } else if (!isConnecting) {
      onStartVoice();
    }
  };

  const micOffVisual = isConnected ? isMuted : true;

  return (
    <div className="sahayak-control-bar" role="region" aria-label="Sahayak chat and voice controls">
      <motion.div
        variants={DRAWER_MOTION.variants}
        initial={transcriptOpen ? "visible" : "hidden"}
        animate={transcriptOpen ? "visible" : "hidden"}
        transition={shouldReduceMotion ? { duration: 0 } : DRAWER_MOTION.transition}
        aria-hidden={!transcriptOpen}
        className="sahayak-chat-drawer"
      >
        <div className="sahayak-chat-input-row">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            tabIndex={transcriptOpen ? 0 : -1}
            disabled={!transcriptOpen || sendingText}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message Sahayak…"
            aria-label="Message Sahayak"
            className="sahayak-chat-textarea"
          />
          <button
            type="button"
            tabIndex={transcriptOpen ? 0 : -1}
            onClick={submitMessage}
            disabled={!canSend}
            title={sendingText ? "Sending…" : "Send"}
            aria-label="Send message to Sahayak"
            className="sahayak-chat-send"
          >
            {sendingText ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <SendHorizontal size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </motion.div>

      <div className="sahayak-bar-row">
        <div className="sahayak-bar-left">
          <div className="sahayak-mic-group" ref={menuRef}>
            <button
              type="button"
              onClick={handleMicPress}
              disabled={isConnecting}
              aria-pressed={isConnected && !isMuted}
              aria-label={
                isConnected
                  ? isMuted
                    ? "Unmute microphone"
                    : "Mute microphone"
                  : "Start voice with microphone"
              }
              title={
                isConnected
                  ? isMuted
                    ? "Unmute microphone"
                    : "Mute microphone"
                  : "Start talking"
              }
              data-state={micOffVisual ? "off" : "on"}
              className={`sahayak-bar-pill sahayak-mic-toggle ${
                micOffVisual ? "is-off" : "is-on"
              }`}
            >
              {micOffVisual ? (
                <MicOff size={16} aria-hidden="true" />
              ) : (
                <Mic size={16} aria-hidden="true" />
              )}
              <VoiceMiniBars
                enabled={isConnected && !isMuted}
                isSpeaking={userSpeaking}
                analyserRef={localAnalyserRef}
                barCount={3}
              />
            </button>

            {isConnected && audioDevices.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setDeviceMenuOpen((open) => !open)}
                  aria-expanded={deviceMenuOpen}
                  aria-label="Choose microphone device"
                  title="Choose microphone"
                  data-state={micOffVisual ? "off" : "on"}
                  className={`sahayak-mic-caret ${micOffVisual ? "is-off" : "is-on"}`}
                >
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
                {deviceMenuOpen && (
                  <div className="voice-device-menu" role="menu">
                    {audioDevices.map((dev, idx) => (
                      <button
                        key={dev.deviceId || idx}
                        type="button"
                        role="menuitemradio"
                        aria-checked={dev.deviceId === selectedDeviceId}
                        onClick={() => {
                          onSelectDevice(dev.deviceId);
                          setDeviceMenuOpen(false);
                        }}
                        className={`voice-device-item ${
                          dev.deviceId === selectedDeviceId ? "active" : ""
                        }`}
                      >
                        {dev.label || `Microphone ${idx + 1}`}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTranscript}
            aria-pressed={transcriptOpen}
            aria-label={transcriptOpen ? "Hide chat transcript" : "Show chat transcript"}
            title={transcriptOpen ? "Hide chat" : "Open chat"}
            data-state={transcriptOpen ? "on" : "off"}
            className={`sahayak-bar-pill sahayak-chat-toggle ${transcriptOpen ? "is-active" : ""}`}
          >
            <MessageSquareText size={16} aria-hidden="true" />
            {messageCount > 0 && <span className="sahayak-msg-count">{messageCount}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleSpeaker}
            aria-pressed={!speakerMuted}
            aria-label={speakerMuted ? "Unmute agent audio" : "Mute agent audio"}
            title={speakerMuted ? "Unmute agent voice" : "Mute agent voice"}
            className={`sahayak-bar-pill sahayak-speaker-toggle ${speakerMuted ? "is-off" : ""}`}
          >
            {speakerMuted ? (
              <VolumeX size={16} aria-hidden="true" />
            ) : (
              <Volume2 size={16} aria-hidden="true" />
            )}
          </button>
        </div>

        {isActive ? (
          <button
            type="button"
            onClick={onEndCall}
            aria-label="End live voice session"
            className="sahayak-end-pill"
          >
            <span className="hidden md:inline">END CALL</span>
            <span className="inline md:hidden">END</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartVoice}
            aria-label="Start live voice session"
            className="sahayak-voice-start-pill"
          >
            <PhoneCall size={14} aria-hidden="true" />
            <span>Talk</span>
          </button>
        )}
      </div>
    </div>
  );
}
