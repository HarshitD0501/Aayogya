"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import VoiceAuraShader from "@/components/voice/VoiceAuraShader";

const TILE_SPRING = {
  type: "spring",
  stiffness: 675,
  damping: 75,
  mass: 1,
};

/**
 * Clean Aanya 3-row spatial TileLayout:
 * - Default voice floating view (`transcriptOpen = false`): centers the full WebGL Aura.
 * - When chat/transcript is opened: docks the reactive WebGL Aura (`scale: 0.25`)
 *   into Row 1 top-center cleanly above the conversation stream.
 */
export default function VoiceVisualizer({
  callState,
  agentState,
  agentSpeaking,
  userSpeaking,
  transcriptOpen,
  analyserRef,
}) {
  const shouldReduceMotion = useReducedMotion();

  const effectiveAuraState =
    callState === "connecting"
      ? "connecting"
      : callState === "connected"
      ? agentSpeaking || agentState === "speaking"
        ? "speaking"
        : agentState === "thinking"
        ? "thinking"
        : userSpeaking || agentState === "listening"
        ? "listening"
        : "listening"
      : "idle";

  const animationDelay = transcriptOpen ? 0 : 0.12;

  return (
    <div className="sahayak-tile-layer" aria-hidden="true">
      <div className="sahayak-tile-container">
        <div className="sahayak-tile-grid">
          <div
            className={
              transcriptOpen ? "sahayak-tile-cell is-docked" : "sahayak-tile-cell is-centered"
            }
          >
            <AnimatePresence mode="popLayout">
              <motion.div
                key="sahayak-aura-tile"
                layoutId="sahayak-aura"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={
                  shouldReduceMotion ? { duration: 0 } : { ...TILE_SPRING, delay: animationDelay }
                }
                className="sahayak-tile-anchor"
              >
                <div className="sahayak-aura-centerer">
                  <motion.div
                    initial={{ scale: transcriptOpen ? 0.25 : 1 }}
                    animate={{ scale: transcriptOpen ? 0.25 : 1 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { ...TILE_SPRING, delay: animationDelay }
                    }
                    className={`sahayak-aura-dock-frame ${transcriptOpen ? "is-docked" : ""}`}
                  >
                    <VoiceAuraShader
                      state={effectiveAuraState}
                      analyserRef={analyserRef}
                      color="#2457A7"
                      colorShift={0.35}
                      themeMode="light"
                      className="sahayak-aura-canvas"
                    />
                  </motion.div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
