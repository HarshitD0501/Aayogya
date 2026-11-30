"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, MicOff, Volume2 } from "lucide-react";
import { getVoiceToken } from "@/lib/api";
import VoiceControlBar from "@/components/voice/VoiceControlBar";
import VoiceShimmer from "@/components/voice/VoiceShimmer";
import VoiceTranscript from "@/components/voice/VoiceTranscript";
import VoiceVisualizer from "@/components/voice/VoiceVisualizer";

function formatDuration(secs) {
  const m = Math.floor(secs / 60)
    .toString()
    .padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function resolveStatusMeta(callState, agentState, agentSpeaking, userSpeaking, wasConnected) {
  if (callState === "connecting") {
    return { label: "Connecting", dotClass: "connecting" };
  }
  if (callState === "error") {
    return { label: "Connection error", dotClass: "error" };
  }
  if (callState !== "connected") {
    return {
      label: wasConnected ? "Call ended" : "Ready",
      dotClass: wasConnected ? "ended" : "ready",
    };
  }
  if (agentState === "speaking" || agentSpeaking) {
    return { label: "Speaking", dotClass: "speaking" };
  }
  if (agentState === "thinking") {
    return { label: "Thinking", dotClass: "thinking" };
  }
  if (agentState === "initializing" || agentState === "idle") {
    return { label: "Connecting", dotClass: "connecting" };
  }
  if (agentState === "listening" || userSpeaking) {
    return { label: "Listening", dotClass: "listening" };
  }
  return { label: "Listening", dotClass: "listening" };
}

/**
 * Aanya-parity floating voice-first interface (`AgentSessionView_01`) rendered on
 * Aayogya's uniform `#F8F5EE` canvas: opens on the centered Aura voice view,
 * with toggleable editorial chat & composer drawer.
 */
export default function LiveVoiceAgent({ patient }) {
  const shouldReduceMotion = useReducedMotion();
  const [callState, setCallState] = useState("idle"); // 'idle' | 'connecting' | 'connected' | 'error'
  const [agentState, setAgentState] = useState("idle");
  const [isMuted, setIsMuted] = useState(true);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [micNotice, setMicNotice] = useState("");
  const [canPlaybackAudio, setCanPlaybackAudio] = useState(true);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [messages, setMessages] = useState([]);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [sendingText, setSendingText] = useState(false);
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [wasConnected, setWasConnected] = useState(false);

  const roomRef = useRef(null);
  const audioContainerRef = useRef(null);
  const timerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const localAnalyserRef = useRef(null);
  const remoteAnalyserRef = useRef(null);
  const connectGenRef = useRef(0);
  const micBusyRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const agentReadyRef = useRef(false);
  const pendingQueueRef = useRef([]);
  const pendingTimerRef = useRef(null);

  const upsertTranscriptMessage = useCallback((incoming) => {
    const cleanText = (incoming.text || "").trim();
    if (!cleanText) return;

    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === incoming.id);
      if (idx === -1) {
        return [...prev, { ...incoming, text: cleanText }];
      }
      const existing = prev[idx];
      const nextText =
        cleanText.length >= existing.text.length || incoming.final ? cleanText : existing.text;
      const next = [...prev];
      next[idx] = {
        ...existing,
        text: nextText,
        final: existing.final || Boolean(incoming.final),
      };
      return next;
    });
  }, []);

  const refreshAudioDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === "audioinput");
      setAudioDevices(mics);
      if (mics.length > 0) {
        setSelectedDeviceId((prev) => prev || mics[0].deviceId);
      }
    } catch {
      /* ignore device enumeration errors */
    }
  }, []);

  const cleanupCall = useCallback(() => {
    connectGenRef.current += 1;
    micBusyRef.current = false;
    agentReadyRef.current = false;
    pendingQueueRef.current = [];
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        /* ignore */
      }
      audioCtxRef.current = null;
    }
    localAnalyserRef.current = null;
    remoteAnalyserRef.current = null;

    if (roomRef.current) {
      const r = roomRef.current;
      roomRef.current = null;
      try {
        r.unregisterTextStreamHandler("lk.transcription");
      } catch {
        /* handler may not be registered */
      }
      try {
        r.disconnect();
      } catch {
        /* ignore */
      }
    }
    if (audioContainerRef.current) {
      audioContainerRef.current.innerHTML = "";
    }

    setAgentSpeaking(false);
    setUserSpeaking(false);
    setAgentState("idle");
    setSendingText(false);
    setIsMuted(true);
    setCanPlaybackAudio(true);
    setMicNotice("");
    setMessages((prev) => (prev.some((m) => !m.final) ? prev.map((m) => (m.final ? m : { ...m, final: true })) : prev));
  }, []);

  const flushPendingQueue = useCallback(async (room) => {
    const targetRoom = room || roomRef.current;
    if (!targetRoom || targetRoom.state !== "connected") return;
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    const items = pendingQueueRef.current.splice(0);
    if (items.length === 0) return;

    setSendingText(true);
    try {
      for (const item of items) {
        await targetRoom.localParticipant.sendText(item.text, { topic: "lk.chat" });
      }
    } catch (err) {
      console.error("Failed to flush lk.chat queue:", err);
      setMicNotice("Could not deliver message — please retry.");
    } finally {
      setSendingText(false);
    }
  }, []);

  const startCall = useCallback(
    async ({ initialPrompt = "", withMic = false, preserveMessages = false } = {}) => {
      cleanupCall();
      const currentGen = ++connectGenRef.current;

      const trimmedPrompt = (initialPrompt || "").trim();
      if (trimmedPrompt) {
        const queuedId = `typed-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        pendingQueueRef.current = [{ id: queuedId, text: trimmedPrompt }];
        const userEntry = {
          id: queuedId,
          role: "user",
          text: trimmedPrompt,
          timestamp: Date.now(),
          final: true,
          source: "typed",
        };
        setMessages((prev) => (preserveMessages ? [...prev, userEntry] : [userEntry]));
      } else if (!preserveMessages) {
        setMessages([]);
      }

      setErrorMsg("");
      setMicNotice("");
      setCallDuration(0);
      setCallState("connecting");

      try {
        const creds = await getVoiceToken();
        if (connectGenRef.current !== currentGen) return;

        if (!creds?.url || !creds?.token) {
          throw new Error("Invalid LiveKit voice credentials returned by server.");
        }
        if (creds.url.includes("your-project.livekit.cloud")) {
          throw new Error(
            "LiveKit Cloud URL is not configured. Set a valid LIVEKIT_URL in backend/.env and agent/.env."
          );
        }

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });
        roomRef.current = room;

        let audioCtx = null;
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            audioCtx = new AudioCtx();
            const remoteAnalyser = audioCtx.createAnalyser();
            remoteAnalyser.fftSize = 512;
            remoteAnalyser.smoothingTimeConstant = 0.55;

            const localAnalyser = audioCtx.createAnalyser();
            localAnalyser.fftSize = 256;
            localAnalyser.smoothingTimeConstant = 0.65;

            audioCtxRef.current = audioCtx;
            remoteAnalyserRef.current = remoteAnalyser;
            localAnalyserRef.current = localAnalyser;
          }
        } catch (err) {
          console.warn("AudioContext init error:", err);
        }

        const syncAgentState = (participant) => {
          if (!participant || participant.isLocal) return;
          const nextState = participant.attributes?.["lk.agent.state"];
          if (nextState) {
            setAgentState(nextState);
          }
          if (nextState && nextState !== "initializing") {
            agentReadyRef.current = true;
            flushPendingQueue(room);
            return;
          }
          if (nextState === "initializing") {
            return;
          }
          if (participant.isAgent && !agentReadyRef.current && !pendingTimerRef.current) {
            pendingTimerRef.current = setTimeout(() => {
              pendingTimerRef.current = null;
              if (connectGenRef.current === currentGen && !agentReadyRef.current) {
                agentReadyRef.current = true;
                flushPendingQueue(room);
              }
            }, 8000);
          }
        };

        room.on(RoomEvent.ParticipantConnected, (participant) => {
          syncAgentState(participant);
        });

        room.on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => {
          syncAgentState(participant);
        });

        room.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio || track.kind === "audio") {
            const el = track.attach();
            el.autoplay = true;
            el.muted = speakerMutedRef.current;
            if (audioContainerRef.current) {
              audioContainerRef.current.appendChild(el);
            }
            if (audioCtx && remoteAnalyserRef.current && track.mediaStreamTrack) {
              try {
                if (audioCtx.state === "suspended") {
                  audioCtx.resume();
                }
                const stream = new MediaStream([track.mediaStreamTrack]);
                const source = audioCtx.createMediaStreamSource(stream);
                source.connect(remoteAnalyserRef.current);
              } catch (err) {
                console.warn("Failed to attach remote audio analyser:", err);
              }
            }
          }
        });

        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((el) => el.remove());
        });

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setAgentSpeaking(speakers.some((s) => !s.isLocal));
          setUserSpeaking(speakers.some((s) => s.isLocal));
        });

        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          setCanPlaybackAudio(room.canPlaybackAudio);
        });

        room.on(RoomEvent.Disconnected, () => {
          if (connectGenRef.current !== currentGen) return;
          cleanupCall();
          setCallState("idle");
        });

        room.registerTextStreamHandler("lk.transcription", async (reader, participantInfo) => {
          if (connectGenRef.current !== currentGen) return;
          const initialAttrs = reader.info?.attributes || {};
          const segmentId = initialAttrs["lk.segment_id"] || reader.info?.id || `seg-${Date.now()}`;
          const isLocal = participantInfo?.identity === room.localParticipant.identity;
          const role = isLocal ? "user" : "assistant";
          const createdTs = reader.info?.timestamp || Date.now();

          let accumulated = "";
          let streamCompleted = false;
          try {
            for await (const chunk of reader) {
              if (connectGenRef.current !== currentGen) return;
              accumulated += chunk;
              upsertTranscriptMessage({
                id: segmentId,
                role,
                text: accumulated,
                timestamp: createdTs,
                final: false,
                source: "voice",
              });
            }
            streamCompleted = true;
          } catch (streamErr) {
            console.warn("Transcription stream read error:", streamErr);
          }

          // Re-read reader.info.attributes after iteration: LiveKit merges trailer attributes
          // (including lk.transcription_final: "true") into a new attributes object on stream close.
          const finalAttrs = reader.info?.attributes || {};
          const isFinal =
            finalAttrs["lk.transcription_final"] === "true" ||
            (streamCompleted && finalAttrs["lk.transcription_final"] !== "false");

          if (accumulated.trim()) {
            upsertTranscriptMessage({
              id: segmentId,
              role,
              text: accumulated,
              timestamp: createdTs,
              final: isFinal,
              source: "voice",
            });
          }
        });

        await room.connect(creds.url, creds.token);
        if (connectGenRef.current !== currentGen) return;

        try {
          await room.startAudio();
        } catch {
          /* autoplay may still require explicit click */
        }
        setCanPlaybackAudio(room.canPlaybackAudio);
        setWasConnected(true);

        for (const p of room.remoteParticipants.values()) {
          syncAgentState(p);
        }

        if (withMic) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            if (connectGenRef.current !== currentGen) return;
            setIsMuted(false);

            const localPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
            if (localPub?.track?.mediaStreamTrack && audioCtx && localAnalyserRef.current) {
              if (audioCtx.state === "suspended") {
                audioCtx.resume();
              }
              const localStream = new MediaStream([localPub.track.mediaStreamTrack]);
              const localSource = audioCtx.createMediaStreamSource(localStream);
              localSource.connect(localAnalyserRef.current);
            }
            refreshAudioDevices();
          } catch (micErr) {
            console.warn("Microphone unavailable; continuing in chat mode:", micErr);
            setIsMuted(true);
            setMicNotice("Microphone unavailable — type below to chat with Sahayak.");
          }
        } else {
          setIsMuted(true);
        }

        setCallState("connected");
        timerRef.current = setInterval(() => {
          setCallDuration((prev) => prev + 1);
        }, 1000);
      } catch (err) {
        if (connectGenRef.current !== currentGen) return;
        console.error("LiveKit connection error:", err);
        cleanupCall();
        setCallState("error");
        setErrorMsg(
          err?.message ||
            "Could not establish live connection. Please verify LiveKit configuration and try again."
        );
      }
    },
    [cleanupCall, flushPendingQueue, refreshAudioDevices, upsertTranscriptMessage]
  );

  const sendTextMessage = useCallback(
    async (text) => {
      const clean = (text || "").trim();
      if (!clean) return;

      const room = roomRef.current;
      if (!room || room.state !== "connected") {
        await startCall({
          initialPrompt: clean,
          withMic: false,
          preserveMessages: messages.length > 0,
        });
        return;
      }

      const localId = `typed-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      upsertTranscriptMessage({
        id: localId,
        role: "user",
        text: clean,
        timestamp: Date.now(),
        final: true,
        source: "typed",
      });

      if (!agentReadyRef.current) {
        pendingQueueRef.current.push({ id: localId, text: clean });
        return;
      }

      setSendingText(true);
      try {
        await room.localParticipant.sendText(clean, { topic: "lk.chat" });
      } catch (err) {
        console.error("Failed to send lk.chat message:", err);
        setMicNotice("Could not deliver message — please retry.");
      } finally {
        setSendingText(false);
      }
    },
    [messages.length, startCall, upsertTranscriptMessage]
  );

  const toggleMute = async () => {
    const room = roomRef.current;
    if (!room || room.state !== "connected" || callState !== "connected" || micBusyRef.current) return;
    micBusyRef.current = true;
    const toggleGen = connectGenRef.current;
    try {
      const nextMute = !isMuted;
      await room.localParticipant.setMicrophoneEnabled(!nextMute);
      if (connectGenRef.current !== toggleGen || roomRef.current !== room || room.state !== "connected") {
        return;
      }
      setIsMuted(nextMute);
      if (!nextMute) {
        setMicNotice("");
        const localPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
        if (localPub?.track?.mediaStreamTrack && audioCtxRef.current && localAnalyserRef.current) {
          if (audioCtxRef.current.state === "suspended") {
            audioCtxRef.current.resume();
          }
          const localStream = new MediaStream([localPub.track.mediaStreamTrack]);
          const localSource = audioCtxRef.current.createMediaStreamSource(localStream);
          localSource.connect(localAnalyserRef.current);
        }
        refreshAudioDevices();
      }
    } catch (err) {
      const msg = String(err?.message || err || "");
      const abortedByCleanup =
        connectGenRef.current !== toggleGen ||
        roomRef.current !== room ||
        msg.includes("Cancelled publication");
      if (!abortedByCleanup) {
        console.error("Failed to toggle microphone:", err);
        setMicNotice("Unable to enable microphone. Check browser audio permissions.");
      }
    } finally {
      micBusyRef.current = false;
    }
  };

  const toggleSpeaker = () => {
    const next = !speakerMuted;
    speakerMutedRef.current = next;
    setSpeakerMuted(next);
    if (audioContainerRef.current) {
      audioContainerRef.current.querySelectorAll("audio").forEach((el) => {
        el.muted = next;
      });
    }
  };

  const handleToggleTranscript = () => {
    setTranscriptOpen((open) => !open);
  };

  const handleSelectDevice = async (deviceId) => {
    const room = roomRef.current;
    setSelectedDeviceId(deviceId);
    if (room && callState === "connected") {
      try {
        await room.switchActiveDevice("audioinput", deviceId);
      } catch (err) {
        console.warn("Could not switch microphone device:", err);
      }
    }
  };

  const handleEnableAudio = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      setCanPlaybackAudio(room.canPlaybackAudio);
    } catch (err) {
      console.warn("startAudio failed:", err);
    }
  };

  const endCall = () => {
    cleanupCall();
    setCallState("idle");
  };

  useEffect(() => {
    const handler = () => refreshAudioDevices();
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", handler);
      return () => navigator.mediaDevices.removeEventListener("devicechange", handler);
    }
    return undefined;
  }, [refreshAudioDevices]);

  useEffect(() => {
    return () => cleanupCall();
  }, [cleanupCall]);

  const statusMeta = resolveStatusMeta(
    callState,
    agentState,
    agentSpeaking,
    userSpeaking,
    wasConnected
  );

  const isSessionActive = callState === "connecting" || callState === "connected";
  const firstName = patient?.name ? patient.name.split(" ")[0] : "";
  const preConnectMessage = firstName
    ? `Ask Sahayak about ${firstName}'s medicines, timings, or safety checks`
    : "Ask Sahayak about medicines, timings, or drug interactions";

  return (
    <div className="voice-agent-container">
      <div ref={audioContainerRef} style={{ display: "none" }} />

      <section
        aria-label="Sahayak Assistant"
        className={`sahayak-stage ${transcriptOpen ? "is-chat-open" : ""}`}
      >
        {isSessionActive && (
          <div className="sahayak-session-utilities">
            {callState === "connected" && !canPlaybackAudio && (
              <button
                type="button"
                onClick={handleEnableAudio}
                className="voice-enable-audio-btn"
              >
                <Volume2 size={14} aria-hidden="true" />
                <span>Enable Audio</span>
              </button>
            )}
            {callState === "connected" && (
              <span className="voice-timer" aria-label="Session duration">
                {formatDuration(callDuration)}
              </span>
            )}
          </div>
        )}

        <div className="sahayak-transcript-layer">
          <AnimatePresence>
            {transcriptOpen && (
              <motion.div
                key="sahayak-transcript"
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={
                  shouldReduceMotion ? { duration: 0 } : { duration: 0.24, ease: "easeOut" }
                }
                className="sahayak-transcript-motion"
              >
                <VoiceTranscript messages={messages} agentState={agentState} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <VoiceVisualizer
          callState={callState}
          agentState={agentState}
          agentSpeaking={agentSpeaking}
          userSpeaking={userSpeaking}
          transcriptOpen={transcriptOpen}
          analyserRef={remoteAnalyserRef}
        />

        <div className="sahayak-bottom-dock">
          {callState === "error" && (
            <div className="voice-error-box sahayak-dock-error" role="alert">
              <div className="voice-error-row">
                <AlertCircle size={17} color="#B42318" className="shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="voice-error-title">Connection Unavailable</div>
                  <div className="voice-error-msg">{errorMsg}</div>
                </div>
              </div>
            </div>
          )}

          <div className="sahayak-status-center">
            <AnimatePresence mode="wait">
              <motion.div
                key={statusMeta.label}
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2 }}
                className="voice-status-pill"
                aria-live="polite"
              >
                <span className={`voice-indicator ${statusMeta.dotClass}`} aria-hidden="true" />
                <span className="voice-status-label">{statusMeta.label}</span>
              </motion.div>
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {!isSessionActive && messages.length === 0 && (
              <VoiceShimmer className="sahayak-preconnect-shimmer">
                {preConnectMessage}
              </VoiceShimmer>
            )}
          </AnimatePresence>

          {micNotice && (
            <div className="voice-inline-notice sahayak-dock-notice" role="status">
              <MicOff size={14} aria-hidden="true" />
              <span>{micNotice}</span>
            </div>
          )}

          <div className="sahayak-dock-inner">
            <VoiceControlBar
              callState={callState}
              isMuted={isMuted}
              speakerMuted={speakerMuted}
              transcriptOpen={transcriptOpen}
              messageCount={messages.length}
              audioDevices={audioDevices}
              selectedDeviceId={selectedDeviceId}
              localAnalyserRef={localAnalyserRef}
              userSpeaking={userSpeaking}
              sendingText={sendingText}
              onSendText={sendTextMessage}
              onStartVoice={() =>
                startCall({
                  initialPrompt: "",
                  withMic: true,
                  preserveMessages: messages.length > 0,
                })
              }
              onToggleMute={toggleMute}
              onToggleSpeaker={toggleSpeaker}
              onToggleTranscript={handleToggleTranscript}
              onSelectDevice={handleSelectDevice}
              onEndCall={endCall}
            />
          </div>
        </div>
      </section>

      <p className="voice-disclaimer">
        Clinical decisions stay with your doctor. Sahayak provides dosage schedules, medication
        info, and safety reminders.
      </p>
    </div>
  );
}
