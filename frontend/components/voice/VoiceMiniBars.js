"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * Compact 3-bar audio level visualizer embedded inside Aanya's Mic toggle pill
 * (`AgentTrackControl` + `AgentAudioVisualizerBar`).
 */
export default function VoiceMiniBars({
  enabled = true,
  isSpeaking = false,
  analyserRef,
  barCount = 3,
}) {
  const shouldReduceMotion = useReducedMotion();
  const [heights, setHeights] = useState(() => new Array(barCount).fill(0.28));
  const dataRef = useRef(null);

  useEffect(() => {
    if (!enabled || shouldReduceMotion) {
      setHeights(new Array(barCount).fill(0.22));
      return undefined;
    }

    let rafId = null;
    let lastUpdate = 0;

    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastUpdate < 55) return;
      lastUpdate = now;

      const analyser = analyserRef?.current;
      if (analyser) {
        const len = analyser.frequencyBinCount;
        if (!dataRef.current || dataRef.current.length !== len) {
          dataRef.current = new Uint8Array(len);
        }
        analyser.getByteFrequencyData(dataRef.current);

        const next = [];
        const usable = Math.min(len, 24);
        const step = Math.max(1, Math.floor(usable / barCount));
        for (let i = 0; i < barCount; i += 1) {
          let sum = 0;
          for (let j = 0; j < step; j += 1) {
            sum += dataRef.current[i * step + j] || 0;
          }
          const raw = sum / (step * 180);
          next.push(Math.max(0.24, Math.min(1, raw)));
        }
        setHeights(next);
      } else if (isSpeaking) {
        const phase = now * 0.008;
        setHeights(
          Array.from({ length: barCount }, (_, idx) =>
            0.35 + 0.55 * Math.abs(Math.sin(phase + idx * 1.1))
          )
        );
      } else {
        setHeights(new Array(barCount).fill(0.28));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId ?? 0);
  }, [enabled, isSpeaking, analyserRef, barCount, shouldReduceMotion]);

  return (
    <span className="sahayak-mini-bars" aria-hidden="true">
      {heights.map((h, idx) => (
        <span
          key={idx}
          className={`sahayak-mini-bar ${enabled ? "is-on" : "is-muted"}`}
          style={{
            height: `${Math.round(h * 100)}%`,
            opacity: enabled ? (h > 0.36 ? 1 : 0.65) : 0.75,
          }}
        />
      ))}
    </span>
  );
}
