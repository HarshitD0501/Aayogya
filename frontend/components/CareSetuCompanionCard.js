'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Phone,
  Users,
  Pill,
  ShieldCheck,
  Sparkles,
  Check,
  Clock,
  AlertTriangle,
  Mail,
  MessageCircle,
  PhoneCall,
  Volume2,
  VolumeX,
} from 'lucide-react';

export default function CareSetuCompanionCard({
  className = '',
  onStatusChange,
}) {
  const [activeTab, setActiveTab] = useState('voice');
  const [doseStatus, setDoseStatus] = useState('scheduled');
  const [isPlaying, setIsPlaying] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const toastTimeoutRef = useRef(null);
  const [waveSeed, setWaveSeed] = useState(0);

  // Native speech synthesis trigger
  const handleToggleAudio = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsPlaying((prev) => !prev);
      return;
    }

    if (isPlaying) {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
    } else {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        'नमस्ते रमेश जी! सुबह का नाश्ता हो गया? बीपी वाली गोली एमलॉन्ग 5एमजी लेने का समय हो गया है। क्या आपने ले ली?'
      );
      utterance.lang = 'hi-IN';
      utterance.rate = 0.94;
      utterance.pitch = 1.05;

      const voices = window.speechSynthesis.getVoices();
      const hindiVoice = voices.find(
        (v) => v.lang.includes('hi') || v.lang.includes('IN')
      );
      if (hindiVoice) {
        utterance.voice = hindiVoice;
      }

      utterance.onend = () => setIsPlaying(false);
      utterance.onerror = () => setIsPlaying(false);

      window.speechSynthesis.speak(utterance);
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    let interval;
    if (isPlaying) {
      interval = setInterval(() => {
        setWaveSeed((s) => (s + 1) % 100);
      }, 130);
    }
    return () => clearInterval(interval);
  }, [isPlaying]);

  const showToast = (message) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(message);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const handleAction = (status) => {
    setDoseStatus(status);
    onStatusChange?.(status);

    if (status === 'taken') {
      showToast('Dose Confirmed ✓ WhatsApp notification dispatched to Meera');
    } else if (status === 'snoozed') {
      showToast('Snoozed ⏰ Reminder updated to 08:30 AM');
    } else if (status === 'skipped') {
      showToast('Skipped ⚠️ Care circle escalation triggered');
    }
  };

  // Exact waveform structure from screenshot: alternating navy/amber bars and separator dots
  const waveformItems = [
    { type: 'bar', base: 12, color: '#1b3a6b' },
    { type: 'bar', base: 16, color: '#1b3a6b' },
    { type: 'bar', base: 20, color: '#1b3a6b' },
    { type: 'bar', base: 14, color: '#c9892c' },
    { type: 'bar', base: 24, color: '#1b3a6b' },
    { type: 'dot', base: 3.5, color: '#94a3b8' },
    { type: 'bar', base: 14, color: '#c9892c' },
    { type: 'dot', base: 3.5, color: '#94a3b8' },
    { type: 'bar', base: 22, color: '#1b3a6b' },
    { type: 'bar', base: 26, color: '#1b3a6b' },
    { type: 'bar', base: 24, color: '#c9892c' },
    { type: 'bar', base: 13, color: '#1b3a6b' },
    { type: 'dot', base: 3.5, color: '#94a3b8' },
    { type: 'bar', base: 18, color: '#1b3a6b' },
    { type: 'bar', base: 24, color: '#1b3a6b' },
    { type: 'dot', base: 3.5, color: '#94a3b8' },
    { type: 'bar', base: 14, color: '#c9892c' },
    { type: 'bar', base: 22, color: '#1b3a6b' },
    { type: 'dot', base: 3.5, color: '#94a3b8' },
    { type: 'bar', base: 18, color: '#1b3a6b' },
    { type: 'bar', base: 24, color: '#c9892c' },
  ];

  return (
    <section
      role="region"
      aria-label="Catalyst Senior Companion Adherence Dashboard"
      className={`relative w-full max-w-[480px] mx-auto bg-white rounded-2xl border border-[#DFE1E6] shadow-[0_4px_24px_rgba(27,43,65,0.08)] overflow-hidden flex flex-col justify-between max-h-[min(94vh,580px)] p-3 sm:p-3.5 text-slate-800 transition-all font-sans select-none ${className}`}
    >
      {/* Sleek Top Border Gradient (Navy to Amber Gold) */}
      <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#173a6e] via-[#245296] to-[#cca048]" />

      <div className="space-y-2 pt-0.5">
        {/* ========================================================= */}
        {/* TOP STATUS BAR & VIEW SWITCHER */}
        {/* ========================================================= */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="flex items-center gap-1 text-[10.5px] font-mono font-bold tracking-wider text-slate-800 uppercase">
              <span className="inline-block w-2 h-2 rounded-full bg-[#228653]" />
              <Radio className="w-3 h-3 text-[#228653]" />
              <span>LIVE ADHERENCE STREAM</span>
            </span>

            <span className="inline-flex items-center px-2 py-0.2 rounded-full bg-[#e9f7ef] text-[#228653] border border-[#c3ebcb] text-[10px] font-semibold">
              Senior Mode Active
            </span>
          </div>
        </div>

        {/* View Switcher Toggle Pill */}
        <div className="inline-flex items-center p-0.5 bg-[#f5f2ea] border border-[#e8e4da] rounded-xl text-xs gap-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('voice')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
              activeTab === 'voice'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Phone className="w-3 h-3 text-[#1b3a6b]" />
            <span>Senior Voice</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('circle')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
              activeTab === 'circle'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3 h-3 text-slate-500" />
            <span>Care Circle</span>
          </button>
        </div>

        {/* Care Circle View Panel */}
        {activeTab === 'circle' ? (
          <div className="bg-[#f7f4ed] border border-[#e8e4da] rounded-xl p-2.5 space-y-1.5 animate-fadeIn">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-[#1b3a6b] text-white font-bold text-xs flex items-center justify-center">
                  MK
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">
                    Meera Kulkarni (Daughter)
                  </h4>
                  <p className="text-[9.5px] text-slate-500">
                    Primary Care Manager • +91 98450 ••••
                  </p>
                </div>
              </div>
              <span className="text-[9.5px] font-bold bg-[#e9f7ef] text-[#228653] border border-[#c3ebcb] px-2 py-0.2 rounded-full">
                Active
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
              <div className="bg-white p-1.5 rounded-lg border border-[#e8e4da]">
                <span className="text-[8.5px] uppercase font-mono text-slate-400 block font-semibold">
                  Adherence
                </span>
                <span className="text-xs font-bold text-[#228653]">98.2%</span>
              </div>
              <div className="bg-white p-1.5 rounded-lg border border-[#e8e4da]">
                <span className="text-[8.5px] uppercase font-mono text-slate-400 block font-semibold">
                  Vitals
                </span>
                <span className="text-xs font-bold text-slate-800">128/82</span>
              </div>
              <div className="bg-white p-1.5 rounded-lg border border-[#e8e4da]">
                <span className="text-[8.5px] uppercase font-mono text-slate-400 block font-semibold">
                  Escalation
                </span>
                <span className="text-xs font-bold text-[#1b3a6b]">
                  Auto-112
                </span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* 1. PATIENT DOSSIER STRIP */}
            <div className="bg-[#f7f4ed] border border-[#e8e4da] rounded-xl p-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-full bg-[#1b3a6b] text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0">
                  RK
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-[#1b2b41] leading-none">
                      Ramesh Kumar
                    </h3>
                    <span className="bg-white border border-[#e8e4da] text-slate-600 text-[10px] px-1.5 py-0.2 rounded-full font-medium">
                      71 yrs
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-medium leading-tight mt-1">
                    Hypertension & Heart Care • Care Manager:{' '}
                    <span className="text-slate-700">Meera (Daughter)</span>
                  </p>
                </div>
              </div>

              {/* Right: Dynamic Dose Status */}
              <div className="text-right shrink-0">
                <span className="text-[8.5px] font-mono uppercase font-bold text-[#1b3a6b] tracking-wider block">
                  MORNING DOSE
                </span>
                {doseStatus === 'taken' && (
                  <span className="text-xs font-bold text-[#228653]">
                    Taken ✓
                  </span>
                )}
                {doseStatus === 'snoozed' && (
                  <span className="text-xs font-bold text-[#c9892c]">
                    08:30 AM ⏰
                  </span>
                )}
                {doseStatus === 'skipped' && (
                  <span className="text-xs font-bold text-rose-600">
                    Skipped ⚠️
                  </span>
                )}
                {doseStatus === 'scheduled' && (
                  <div className="text-xs font-bold text-slate-800 leading-tight">
                    08:00 AM •{' '}
                    <span className="text-slate-700 font-bold block sm:inline">
                      Scheduled
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 2. ACTIVE MEDICATION SNAPSHOT */}
            <div className="bg-white border border-[#e8e4da] border-l-[4px] border-l-[#1b3a6b] rounded-xl p-2.5 shadow-2xs space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="w-7 h-7 rounded-lg bg-[#faf2e3] text-[#c9892c] flex items-center justify-center border border-[#eddab8] shrink-0">
                    <Pill className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-bold text-slate-900 text-sm">
                    Amlong 5mg
                  </span>
                  <span className="bg-[#ece8df] text-slate-700 text-[10px] px-1.5 py-0.5 rounded font-medium">
                    1 Tab • Post-Breakfast
                  </span>
                </div>

                <span className="bg-[#e9f7ef] text-[#228653] border border-[#c3ebcb] rounded-full px-2 py-0.2 text-[10px] font-semibold shrink-0">
                  Jan Aushadhi: ₹6
                </span>
              </div>

              <div className="text-[10.5px] text-slate-600 pl-8.5 font-medium leading-none">
                Active Salt: Amlodipine Besylate IP 5mg
              </div>

              <div className="flex items-center gap-1.5 text-[10.5px] text-[#228653] font-medium pl-8.5 leading-none pt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#228653] shrink-0" />
                <span>
                  Clinical Safety Passed — Zero drug interactions detected
                </span>
              </div>
            </div>

            {/* 3. CATALYST SENIOR COMPANION (BILINGUAL VOICE) */}
            <div className="bg-[#faf9f6] border border-[#ebe7de] rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[#1b3a6b] font-mono text-[10.5px] font-semibold tracking-wider uppercase">
                  <Sparkles className="w-3 h-3 text-[#1b3a6b]" />
                  <span>CATALYST SENIOR COMPANION (BILINGUAL VOICE)</span>
                </div>
                <span className="text-[9.5px] text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded font-medium">
                  Hindi • English
                </span>
              </div>

              <hr className="border-[#eeeae1]" />

              <p className="font-serif italic text-xs sm:text-[13px] text-slate-800 leading-snug">
                “Namaste Ramesh ji! Subah ka nashta ho gaya? BP wali goli{' '}
                <span className="text-[#1b3a6b] font-semibold underline decoration-[#1b3a6b]/40 underline-offset-2">
                  Amlong 5mg
                </span>{' '}
                lene ka samay ho gaya hai. Kya aapne le li?”
              </p>

              {/* Waveform Visualizer */}
              <div
                onClick={handleToggleAudio}
                title="Click to play Hindi speech prompt"
                className="bg-white/80 border border-[#eeeae1] rounded-lg px-2.5 py-1 flex items-center justify-between cursor-pointer hover:bg-white transition-colors"
              >
                <div className="flex items-center justify-between flex-1 h-4.5 px-0.5">
                  {waveformItems.map((item, idx) => {
                    if (item.type === 'dot') {
                      return (
                        <span
                          key={idx}
                          className="w-1.5 h-1.5 rounded-full bg-[#94a3b8] opacity-80"
                        />
                      );
                    }
                    const dynamicHeight = isPlaying
                      ? Math.max(6, (item.base + ((idx + waveSeed) % 10)) * 0.85)
                      : item.base * 0.58;
                    return (
                      <span
                        key={idx}
                        style={{
                          height: `${dynamicHeight}px`,
                          backgroundColor: item.color,
                        }}
                        className="w-[2.5px] rounded-full transition-all duration-150 opacity-90"
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                  className="ml-1.5 p-0.5 rounded-full text-[#1b3a6b] hover:bg-slate-100 transition-colors"
                >
                  {isPlaying ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#1b3a6b]" />
                  )}
                </button>
              </div>
            </div>

            {/* 4. SENIOR 1-TAP RESPONSE BUTTONS */}
            <div>
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                SENIOR 1-TAP RESPONSE:
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAction('taken')}
                  className={`flex items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-bold transition-all border shadow-2xs ${
                    doseStatus === 'taken'
                      ? 'bg-[#228653] text-white border-[#228653]'
                      : 'bg-white text-slate-800 border-[#e2e8f0] hover:border-emerald-300 active:scale-[0.98]'
                  }`}
                >
                  <Check
                    className={`w-3.5 h-3.5 stroke-[2.5] ${
                      doseStatus === 'taken' ? 'text-white' : 'text-[#228653]'
                    }`}
                  />
                  <span>Haan, Le Li</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAction('snoozed')}
                  className={`flex items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-bold transition-all border shadow-2xs ${
                    doseStatus === 'snoozed'
                      ? 'bg-[#c9892c] text-white border-[#c9892c]'
                      : 'bg-white text-slate-800 border-[#e2e8f0] hover:border-amber-300 active:scale-[0.98]'
                  }`}
                >
                  <Clock
                    className={`w-3.5 h-3.5 ${
                      doseStatus === 'snoozed' ? 'text-white' : 'text-[#c9892c]'
                    }`}
                  />
                  <span>15 Min Baad</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAction('skipped')}
                  className={`flex items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-bold transition-all border shadow-2xs ${
                    doseStatus === 'skipped'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-800 border-[#e2e8f0] hover:border-rose-300 active:scale-[0.98]'
                  }`}
                >
                  <AlertTriangle
                    className={`w-3.5 h-3.5 ${
                      doseStatus === 'skipped' ? 'text-white' : 'text-rose-500'
                    }`}
                  />
                  <span>Nahi Li</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* Confirmation Toast */}
        {toastMessage && (
          <div className="animate-in fade-in slide-in-from-bottom-1 duration-150 flex items-center justify-between bg-slate-900 text-white text-[10.5px] font-medium py-1 px-2.5 rounded-lg shadow-sm border border-slate-700">
            <span>{toastMessage}</span>
            <button
              onClick={() => setToastMessage(null)}
              className="text-slate-400 hover:text-white ml-2 text-xs"
            >
              ✕
            </button>
          </div>
        )}

        {/* 5. MULTI-CHANNEL SYNCHRONIZATION TILES */}
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <div className="bg-[#f7f4ed] border border-[#e8e4da] rounded-xl py-1.5 px-1 text-center flex flex-col items-center justify-center gap-0.5">
            <Mail className="w-3.5 h-3.5 text-[#1b3a6b]" />
            <span className="text-[8.5px] font-mono uppercase font-bold text-slate-500 tracking-wider">
              EMAIL
            </span>
            <span className="text-[10px] font-bold text-[#228653]">
              Dispatched ✓
            </span>
          </div>

          <div className="bg-[#f7f4ed] border border-[#e8e4da] rounded-xl py-1.5 px-1 text-center flex flex-col items-center justify-center gap-0.5">
            <MessageCircle className="w-3.5 h-3.5 text-[#228653]" />
            <span className="text-[8.5px] font-mono uppercase font-bold text-slate-500 tracking-wider">
              WHATSAPP
            </span>
            <span className="text-[10px] font-bold text-[#228653]">
              Synced ✓
            </span>
          </div>

          <div className="bg-[#f7f4ed] border border-[#e8e4da] rounded-xl py-1.5 px-1 text-center flex flex-col items-center justify-center gap-0.5">
            <PhoneCall className="w-3.5 h-3.5 text-[#c9892c]" />
            <span className="text-[8.5px] font-mono uppercase font-bold text-slate-500 tracking-wider">
              TELEPHONY
            </span>
            <span className="text-[10px] font-bold text-slate-500">
              Standby
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
