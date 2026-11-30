"use client";

import dynamic from "next/dynamic";
import { useReveal } from "@/lib/gsap";

const LiveVoiceAgent = dynamic(() => import("@/components/LiveVoiceAgent"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center bg-ui-surface border border-ui-border-decorative rounded-2xl shadow-ui-card max-w-lg mx-auto my-8">
      <div className="w-8 h-8 border-2 border-ui-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
      <p className="font-serif font-semibold text-ui-text">Initializing Live Voice System…</p>
    </div>
  ),
});

// Aayogya Voice Assistant: unified real-time WebRTC Live Voice Agent
// (LiveKit + Deepgram Nova-3 + Gemini + Murf Falcon) supporting speech and in-room typed input.
export default function Assistant({ patient }) {
  const scope = useReveal([]);

  return (
    <div ref={scope} className="w-full">
      <LiveVoiceAgent patient={patient} />
    </div>
  );
}
