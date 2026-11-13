"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

import { useEffect, useState } from "react";
import { useScrollReveal } from "@/lib/gsap";
import { getPublicPrices } from "@/lib/api";
import {
  ShieldCheck,
  CheckCircle2,
  Tag,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Search,
  PhoneCall,
  Mail,
  Lock,
  Check,
  Radio,
  Pause,
  Play,
  ArrowRight,
  MessageCircleHeart,
  Pill,
  CalendarClock,
  Sparkles,
  Link2,
  Clock,
} from "lucide-react";

// ---- Verified FAQs (WAI-ARIA Accordion) ----
const FAQS = [
  {
    q: "What is Ayogya and who is it designed for?",
    a: "Ayogya is a prescription review, medicine comparison, and family adherence companion. It is designed for patients managing multi-doctor prescriptions and caregivers who want to ensure their family members take the right medicines on time without overpaying.",
  },
  {
    q: "How does the safety interaction check work?",
    a: "Ayogya cross-checks active medicine salts across your uploaded prescriptions against our loaded clinical interaction rules. It is a decision-support guide, not an exhaustive diagnostic system. A missing alert does not guarantee safety, and any warnings should be reviewed with your doctor.",
  },
  {
    q: "Does Ayogya prescribe medicines or advise substitutions?",
    a: "No. Ayogya is strictly non-clinical. We never diagnose conditions, prescribe medications, or recommend brand switches without doctor oversight. All generic alternatives are provided for price transparency and discussion with your doctor or pharmacist.",
  },
  {
    q: "How do caregivers access a patient's records?",
    a: "Caregivers can only access a patient's health records after the patient grants explicit linked consent. Access is authenticated server-side on every request, ensuring access isolation between family accounts.",
  },
  {
    q: "What are Jan Aushadhi generic medicines?",
    a: "Under the Pradhan Mantri Bhartiya Janaushadhi Pariyojana (PMBJP), the Government of India provides certified quality generic medicines at 50% to 80% lower cost than branded alternatives. They contain the identical therapeutic active salts.",
  },
  {
    q: "Where is my prescription data stored?",
    a: "Unconfirmed prescriptions remain temporary until you explicitly confirm and save them. Device-local comparison reports stay in your browser's private IndexedDB storage, and confirmed health records in authenticated accounts are stored securely with role-based access control.",
  },
];

export default function Landing({
  patient,
  onSelectDemo,
  onOpenDashboard,
  onLoginSuccess,
  onOpenAuth,
}) {
  const router = useRouter();
  const scope = useScrollReveal([]);
  const [openFaq, setOpenFaq] = useState(null);

  const toggleFaq = (idx) => {
    setOpenFaq(openFaq === idx ? null : idx);
  };

  const handleAuthAction = () => {
    if (patient) {
      if (onOpenDashboard) onOpenDashboard();
      else router.push("/app");
    } else if (onOpenAuth) {
      onOpenAuth();
    } else {
      router.push("/app");
    }
  };

  return (
    <div
      className="landing-v2 min-h-screen bg-ui-canvas text-ui-text font-sans antialiased selection:bg-ui-surface-subtle selection:text-ui-text"
      ref={scope}
    >
      {/* ==============================================================
          PERSISTENT CHROME: NAVBAR
          ============================================================== */}
      <Navbar isLanding={true} onOpenAuth={onOpenAuth} />

      {/* ==============================================================
          MAIN CONTENT LANDMARK
          ============================================================== */}
      <main id="main-content" tabIndex="-1" className="focus:outline-none">
        {/* ==============================================================
            SECTION 1: HERO (#home)
            ============================================================== */}
        <header id="home" className="relative py-12 sm:py-16 lg:py-20 overflow-hidden">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 lg:gap-14 items-center relative z-10">
          {/* Left: Value Proposition matching production reference */}
          <div className="lg:col-span-5 flex flex-col justify-start items-start space-y-6">
            {/* Eyebrow */}
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-ui-blue">
              <span className="w-5 h-[2px] bg-[#D97706]" aria-hidden="true" />
              <span>FOR PATIENTS AND CAREGIVERS</span>
            </div>

            {/* Editorial Serif Heading matching reference design */}
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[52px] font-semibold text-ui-text leading-[1.12] tracking-tight">
              A clearer way to{" "}
              <span className="italic font-normal">manage medicines.</span>
            </h1>

            {/* Support Copy */}
            <p className="text-base sm:text-lg text-ui-text-secondary font-sans leading-relaxed max-w-lg">
              Bring prescription details, potential interaction warnings, price comparisons and dose schedules into one clear view.
            </p>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1 w-full sm:w-auto">
              <a
                href="#product"
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] px-6 py-3 bg-ui-blue hover:bg-ui-blue-hover text-white rounded-lg text-sm font-semibold transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue focus-visible:ring-offset-2"
              >
                <span>Compare medicine prices</span>
                <ChevronRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={handleAuthAction}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] px-6 py-3 bg-ui-surface hover:bg-ui-surface-subtle text-ui-text border border-ui-border-decorative hover:border-ui-control-border rounded-lg text-sm font-semibold transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue focus-visible:ring-offset-2"
              >
                {patient ? "Open Workspace" : "Sign in"}
              </button>
            </div>

            {/* Medical Disclaimer Footnote */}
            <div className="flex items-center gap-2 pt-2 text-xs text-ui-text-secondary">
              <span className="w-2 h-2 rounded-full bg-[#D97706] shrink-0" aria-hidden="true" />
              <span>Clinical decisions stay with your doctor.</span>
            </div>
          </div>

          {/* Right: Sahayak Adherence Player Card (7/12 on lg) */}
          <div className="lg:col-span-7 relative flex flex-col items-center justify-center lg:items-end w-full">
            <SahayakPlayerCard onLaunchDemo={onOpenAuth || (() => onSelectDemo("ramesh"))} />
          </div>
        </div>
      </header>

      {/* ==============================================================
          SECTION 2: TRUST & CREDIBILITY (#trust)
          ============================================================== */}
      <section id="trust" className="py-16 sm:py-20 border-t border-ui-border-decorative scroll-mt-20">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-semibold text-ui-blue uppercase tracking-widest block mb-2">
              Safety & Data Boundaries
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-ui-text tracking-tight">
              Built for patient consent, safety, and transparency
            </h2>
            <p className="mt-3 text-sm sm:text-base text-ui-text-secondary leading-relaxed">
              Every workflow operates strictly within transparent data governance and non-clinical guidelines.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card">
              <div className="w-10 h-10 rounded-lg bg-ui-surface-subtle flex items-center justify-center text-ui-blue mb-4">
                <CheckCircle2 size={20} aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-ui-text mb-2">Human Confirmation</h3>
              <p className="text-xs text-ui-text-secondary leading-relaxed">
                Extracted medicines, dosages, and schedules always require your explicit review and confirmation before being saved to your active record.
              </p>
            </div>

            <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card">
              <div className="w-10 h-10 rounded-lg bg-ui-surface-subtle flex items-center justify-center text-ui-blue mb-4">
                <Tag size={20} aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-ui-text mb-2">Source-Labelled Prices</h3>
              <p className="text-xs text-ui-text-secondary leading-relaxed">
                Generic price alternatives are mapped directly to official Jan Aushadhi (PMBJP) catalogues and NPPA price control ceilings with clear provenance.
              </p>
            </div>

            <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card">
              <div className="w-10 h-10 rounded-lg bg-ui-surface-subtle flex items-center justify-center text-ui-blue mb-4">
                <ShieldCheck size={20} aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-ui-text mb-2">Caregiver Authorization</h3>
              <p className="text-xs text-ui-text-secondary leading-relaxed">
                Family caregivers can only view records for elders who have granted explicit linked consent. Access is verified server-side on every request.
              </p>
            </div>

            <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card">
              <div className="w-10 h-10 rounded-lg bg-ui-surface-subtle flex items-center justify-center text-ui-blue mb-4">
                <AlertTriangle size={20} aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-ui-text mb-2">Interaction Moat</h3>
              <p className="text-xs text-ui-text-secondary leading-relaxed">
                Multi-doctor prescriptions are checked against cited clinical rules. Coverage is decision-support only; consult your doctor for any alerts.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 3: ABOUT / HOW IT WORKS (#how-it-works)
          ============================================================== */}
      <section
        id="how-it-works"
        className="py-16 sm:py-20 border-t border-ui-border-decorative bg-ui-surface-subtle/40 scroll-mt-20"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Left Narrative Column (4/12) */}
            <div className="lg:col-span-4 space-y-4">
              <span className="text-xs font-semibold text-ui-blue uppercase tracking-widest block">
                Workflow
              </span>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-ui-text leading-tight tracking-tight">
                From paper slips to a coordinated family schedule.
              </h2>
              <p className="text-sm text-ui-text-secondary leading-relaxed">
                Chronic care often involves multiple specialists with separate paper prescriptions. Ayogya organizes them into one clear picture without altering your doctor's clinical decisions.
              </p>
              <div className="pt-2">
                <a
                  href="#product"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-ui-blue hover:text-ui-blue-hover transition-colors"
                >
                  <span>See generic price comparison</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Right Three-Step Rail (8/12) */}
            <div className="lg:col-span-8 space-y-4">
              <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card flex flex-col sm:flex-row items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-ui-blue text-white flex items-center justify-center text-xs font-bold shrink-0">
                  01
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ui-text mb-1">
                    Digitize and parse prescription details
                  </h3>
                  <p className="text-xs sm:text-sm text-ui-text-secondary leading-relaxed">
                    Upload a photo of your printed or handwritten prescription. OCR extracts brand names, active salts, strengths, and dose frequencies for your inspection.
                  </p>
                </div>
              </div>

              <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card flex flex-col sm:flex-row items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-ui-blue text-white flex items-center justify-center text-xs font-bold shrink-0">
                  02
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ui-text mb-1">
                    Review safety warnings and generic alternatives
                  </h3>
                  <p className="text-xs sm:text-sm text-ui-text-secondary leading-relaxed">
                    Cross-check active medications for potential multi-doctor contraindications and compare branded retail prices directly against verified Jan Aushadhi generic equivalents.
                  </p>
                </div>
              </div>

              <div className="p-6 bg-ui-surface border border-ui-border-decorative rounded-xl shadow-ui-card flex flex-col sm:flex-row items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-ui-blue text-white flex items-center justify-center text-xs font-bold shrink-0">
                  03
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ui-text mb-1">
                    Confirm active schedule and synchronize with family
                  </h3>
                  <p className="text-xs sm:text-sm text-ui-text-secondary leading-relaxed">
                    Save confirmed records to receive scheduled adherence check-ins via WhatsApp or voice calls when configured, keeping distant caregivers informed.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 4: PRODUCT EXPERIENCE (#product)
          ============================================================== */}
      <section id="product" className="py-16 sm:py-20 border-t border-ui-border-decorative scroll-mt-20">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-semibold text-ui-blue uppercase tracking-widest block mb-2">
              Action Engine
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-ui-text tracking-tight">
              Jan Aushadhi generic price discovery
            </h2>
            <p className="mt-2 text-sm text-ui-text-secondary leading-relaxed">
              Search any Indian medicine brand below to check verified active salt matches, NPPA price ceilings, and generic savings.
            </p>
          </div>

          <div className="max-w-3xl mx-auto">
            <PriceSimulatorCard />
            <p className="text-[11px] text-ui-text-secondary text-center mt-3">
              Data mapped to official PMBJP and NPPA reference catalogues. Never substitute prescribed medicines without physician guidance.
            </p>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 5: SECONDARY DASHBOARD LOGIN CTA (#dashboard)
          ============================================================== */}
      <section
        id="dashboard"
        className="py-16 sm:py-20 border-t border-ui-border-decorative bg-ui-surface-subtle/50 scroll-mt-20"
      >
        <div className="max-w-[760px] mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="bg-ui-surface border border-ui-border-decorative rounded-2xl p-8 sm:p-12 shadow-ui-card">
            <span className="inline-block px-3 py-1 rounded-full bg-ui-surface-subtle text-ui-blue text-xs font-semibold mb-4">
              Secure Workspace Access
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ui-text tracking-tight mb-3">
              Ready to review your prescriptions?
            </h2>
            <p className="text-sm sm:text-base text-ui-text-secondary max-w-lg mx-auto mb-8 leading-relaxed">
              Sign in to manage your active medication schedule, run drug-drug safety reviews, and track adherence telemetry from any device.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleAuthAction}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] px-8 py-3 bg-ui-blue hover:bg-ui-blue-hover text-white rounded-lg text-sm font-semibold transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue focus-visible:ring-offset-2"
              >
                {patient ? "Open Workspace" : "Sign in to Dashboard"}
              </button>
              <Link
                href="/search"
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] px-6 py-3 bg-ui-surface hover:bg-ui-surface-subtle text-ui-text border border-ui-border-decorative rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue"
              >
                Public Search & Compare
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 6: FAQ (#faq)
          ============================================================== */}
      <section id="faq" className="py-16 sm:py-20 border-t border-ui-border-decorative scroll-mt-20">
        <div className="max-w-[760px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <span className="text-xs font-semibold text-ui-blue uppercase tracking-widest block mb-2">
              Common Questions
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-ui-text tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className="mt-2 text-sm text-ui-text-secondary leading-relaxed">
              Clear answers on clinical boundaries, privacy, caregiver consent, and generic medicines.
            </p>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, idx) => (
              <div
                key={idx}
                className="border border-ui-border-decorative rounded-xl bg-ui-surface overflow-hidden transition-colors"
              >
                <h3>
                  <button
                    type="button"
                    id={`faq-btn-${idx}`}
                    aria-expanded={openFaq === idx}
                    aria-controls={`faq-panel-${idx}`}
                    onClick={() => toggleFaq(idx)}
                    className="w-full min-h-[52px] px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm sm:text-base text-ui-text hover:text-ui-blue transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-ui-blue transition-transform duration-200 ${
                        openFaq === idx ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>
                {openFaq === idx && (
                  <div
                    id={`faq-panel-${idx}`}
                    role="region"
                    aria-labelledby={`faq-btn-${idx}`}
                    className="px-5 pb-5 pt-1 text-sm text-ui-text-secondary leading-relaxed border-t border-ui-border-decorative/50"
                  >
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==============================================================
          SECTION 7: SUBSCRIBE (#subscribe)
          ============================================================== */}
      <section
        id="subscribe"
        className="py-16 sm:py-20 border-t border-ui-border-decorative bg-ui-surface-subtle/30 scroll-mt-20"
      >
        <div className="max-w-[640px] mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="bg-ui-surface border border-ui-border-decorative rounded-2xl p-6 sm:p-8 shadow-ui-card">
            <div className="w-12 h-12 bg-ui-surface-subtle text-ui-blue mx-auto mb-4 flex items-center justify-center rounded-full">
              <Mail className="w-6 h-6" aria-hidden="true" />
            </div>

            <h2 className="font-serif text-2xl font-semibold text-ui-text mb-2">
              Healthcare Brief & Adherence Updates
            </h2>
            <p className="text-xs sm:text-sm text-ui-text-secondary mb-6 leading-relaxed">
              Research on Jan Aushadhi generic availability, healthcare accessibility, and elder care adherence patterns.
            </p>

            <div className="p-4 bg-ui-surface-subtle border border-ui-border-decorative rounded-xl text-xs text-ui-text-secondary leading-relaxed">
              <strong className="text-ui-text block mb-1">Subscriptions in Private Preview</strong>
              Public newsletter signups are currently paused while our messaging infrastructure is configured. Registered patients and caregivers receive active adherence check-ins directly via WhatsApp and the web dashboard.
            </div>
          </div>
        </div>
      </section>
      </main>

      {/* ==============================================================
          SECTION 8: FOOTER (LANDMARK)
          ============================================================== */}
      <footer className="bg-ui-surface border-t border-ui-border-decorative py-14 sm:py-16">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
            {/* Col 1: Brand & Purpose */}
            <div className="space-y-4">
              <Link href="/" className="inline-block">
                <img
                  src="/aayogya-logo.png"
                  alt="Ayogya"
                  className="h-9 w-auto object-contain"
                />
              </Link>
              <p className="text-xs text-ui-text-secondary leading-relaxed">
                A non-clinical prescription navigator and adherence companion. Not a substitute for licensed medical consultation.
              </p>
            </div>

            {/* Col 2: Navigation Anchors */}
            <div>
              <h4 className="text-xs font-semibold text-ui-text uppercase tracking-wider mb-3">
                Overview
              </h4>
              <ul className="space-y-2 text-xs text-ui-text-secondary">
                <li>
                  <a href="#home" className="hover:text-ui-blue transition-colors">
                    Home
                  </a>
                </li>
                <li>
                  <a href="#trust" className="hover:text-ui-blue transition-colors">
                    Safety & Boundaries
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-ui-blue transition-colors">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href="#product" className="hover:text-ui-blue transition-colors">
                    Generic Comparison
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-ui-blue transition-colors">
                    Frequently Asked Questions
                  </a>
                </li>
              </ul>
            </div>

            {/* Col 3: Public Tools */}
            <div>
              <h4 className="text-xs font-semibold text-ui-text uppercase tracking-wider mb-3">
                Public Tools
              </h4>
              <ul className="space-y-2 text-xs text-ui-text-secondary">
                <li>
                  <Link href="/search" className="hover:text-ui-blue transition-colors">
                    Search & Compare Medicines
                  </Link>
                </li>
                <li>
                  <Link href="/scan" className="hover:text-ui-blue transition-colors">
                    Prescription OCR Scanner
                  </Link>
                </li>
                <li>
                  <Link href="/stores" className="hover:text-ui-blue transition-colors">
                    Find Jan Aushadhi Kendra
                  </Link>
                </li>
                <li>
                  <Link href="/history" className="hover:text-ui-blue transition-colors">
                    Saved Local History
                  </Link>
                </li>
              </ul>
            </div>

            {/* Col 4: Emergency Assistance */}
            <div>
              <h4 className="text-xs font-semibold text-ui-text uppercase tracking-wider mb-3">
                Emergency Contact
              </h4>
              <div className="space-y-2 text-xs text-ui-text-secondary">
                <a
                  href="tel:108"
                  className="inline-flex items-center gap-1.5 font-bold text-ui-danger hover:underline text-sm"
                >
                  <PhoneCall size={14} aria-hidden="true" />
                  <span>National Emergency: 108</span>
                </a>
                <p className="text-[11px] leading-relaxed pt-1">
                  For sudden chest pain, breathing difficulty, or acute emergencies, call 108 immediately or visit the nearest emergency room.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-ui-border-decorative/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ui-text-secondary">
            <span>
              © 2026 Ayogya. All rights reserved. Always consult your registered medical practitioner.
            </span>
            <span className="text-[11px]">
              PMBJP & NPPA Reference Data Aligned
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ---- Sub-Component: Sahayak Voice Player Card (Elevated production-grade cream-and-blue design) ----
function SahayakPlayerCard({ onLaunchDemo }) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [response, setResponse] = useState("confirmed"); // 'confirmed' | 'snooze' | 'missed'

  return (
    <div className="w-full max-w-xl bg-white border border-[#E6E8EC] rounded-[28px] p-6 sm:p-7 shadow-[0_20px_45px_rgba(23,43,77,0.08)] flex flex-col gap-3.5 relative z-10 transition-all">
      {/* Row 1: Header Top */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold tracking-[0.14em] text-[#2457A7] uppercase">
          DAILY ADHERENCE CHECK-IN
        </span>
        <span className="text-[11px] font-medium text-[#5E6C84] bg-[#F4F5F7] border border-[#DFE1E6] rounded-full px-3 py-0.5">
          Voice &amp; WhatsApp
        </span>
      </div>

      {/* Row 2: Voice Check-In Status */}
      <div className="flex items-center justify-between pb-3.5 border-b border-[#DFE1E6]/60">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#D97706]" aria-hidden="true" />
          <span className="text-[11px] font-bold tracking-widest text-[#172B4D] uppercase">
            VOICE ADHERENCE CALL
          </span>
        </div>
        <span className="text-[11px] font-medium text-[#5E6C84] bg-[#F4F5F7] rounded-full px-2.5 py-0.5">
          Hindi · Hinglish
        </span>
      </div>

      {/* Row 3: Patient Profile Box */}
      <div className="bg-white border border-[#E6E8EC] rounded-2xl p-3.5 sm:p-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#F4F5F7] text-[#2457A7] font-serif font-bold text-sm flex items-center justify-center shrink-0">
            RK
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-serif font-bold text-base text-[#172B4D] leading-tight">
                Ramesh Kumar
              </h4>
              <span className="text-[10px] font-semibold text-[#5E6C84] bg-[#F4F5F7] border border-[#DFE1E6]/60 px-2 py-0.5 rounded-full">
                71 yrs
              </span>
            </div>
            <p className="text-xs text-[#5E6C84] mt-0.5">
              Hypertension Regimen · Caregiver: Meera (Daughter)
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[10px] font-bold text-[#2457A7] uppercase tracking-wider block">
            MORNING DOSE
          </span>
          <span className="text-xs text-[#5E6C84] mt-0.5 block">
            08:15 AM · Scheduled
          </span>
        </div>
      </div>

      {/* Row 4: Medicine Box */}
      <div className="bg-white border border-[#E6E8EC] rounded-2xl p-3.5 sm:p-4 flex items-center gap-3.5 shadow-xs">
        <div className="w-9 h-9 rounded-xl bg-[#F4F5F7] text-[#2457A7] flex items-center justify-center shrink-0">
          <Link2 size={16} className="text-[#2457A7]" aria-hidden="true" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-[#172B4D]">Amlong 5mg</span>
            <span className="text-[10px] text-[#5E6C84] bg-[#F4F5F7] border border-[#DFE1E6]/60 px-2 py-0.5 rounded-full font-medium">
              1 Tab · Post-Breakfast
            </span>
          </div>
          <p className="text-xs text-[#5E6C84] mt-0.5">
            Salt: Amlodipine Besylate IP 5mg
          </p>
        </div>
      </div>

      {/* Row 5: Call Transcription Bubble */}
      <div className="bg-[#F8F5EE] border border-[#EAE6DC] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#5E6C84] uppercase">
          <PhoneCall size={12} className="text-[#5E6C84]" aria-hidden="true" />
          <span>SAHAYAK · CALL TRANSCRIPTION</span>
        </div>
        <p className="font-serif italic text-base sm:text-[17px] text-[#172B4D] leading-relaxed">
          &ldquo;Namaste Ramesh ji! Subah ki BP wali goli{" "}
          <span className="font-semibold underline decoration-[#D97706] decoration-1 underline-offset-4">
            Amlong 5
          </span>{" "}
          le li? Agar le li toh &apos;Haan&apos; bole.&rdquo;
        </p>

        {/* Audio Waveform Equalizer */}
        <button
          type="button"
          onClick={() => setIsPlaying(!isPlaying)}
          aria-label={isPlaying ? "Pause audio waveform visualizer" : "Play audio waveform visualizer"}
          className="w-full flex items-center justify-center gap-2 sm:gap-2.5 h-8 pt-1 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2457A7] rounded"
        >
          {[28, 44, 75, 20, 35, 65, 85, 45, 70, 90, 80, 50, 25, 70, 40].map((h, i) => (
            <div
              key={i}
              className={`w-[2.5px] rounded-full transition-all duration-300 ${
                i % 6 === 2
                  ? "bg-[#D97706]"
                  : i % 3 === 0
                  ? "bg-[#2457A7]"
                  : "bg-[#8C9BAE]"
              }`}
              style={{
                height: isPlaying ? `${h}%` : "20%",
                opacity: isPlaying ? 0.9 : 0.4,
              }}
            />
          ))}
        </button>
      </div>

      {/* Row 6: Patient Response Selection */}
      <div className="space-y-2">
        <span className="text-[10px] font-bold tracking-[0.14em] text-[#5E6C84] uppercase block">
          SELECT PATIENT RESPONSE
        </span>
        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setResponse("confirmed")}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2457A7] ${
              response === "confirmed"
                ? "bg-[#2457A7] text-white border border-[#2457A7] shadow-sm"
                : "bg-white text-[#172B4D] border border-[#DFE1E6] hover:bg-[#F4F5F7]"
            }`}
          >
            <Check size={14} className={response === "confirmed" ? "text-white" : "text-[#5E6C84]"} aria-hidden="true" />
            <span>Haan, Le Li</span>
          </button>
          <button
            type="button"
            onClick={() => setResponse("snooze")}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2457A7] ${
              response === "snooze"
                ? "bg-[#2457A7] text-white border border-[#2457A7] shadow-sm"
                : "bg-white text-[#172B4D] border border-[#DFE1E6] hover:bg-[#F4F5F7]"
            }`}
          >
            <Clock size={14} className={response === "snooze" ? "text-white" : "text-[#5E6C84]"} aria-hidden="true" />
            <span>15 Min Baad</span>
          </button>
          <button
            type="button"
            onClick={() => setResponse("missed")}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2457A7] ${
              response === "missed"
                ? "bg-[#2457A7] text-white border border-[#2457A7] shadow-sm"
                : "bg-white text-[#172B4D] border border-[#DFE1E6] hover:bg-[#F4F5F7]"
            }`}
          >
            <AlertTriangle size={14} className={response === "missed" ? "text-white" : "text-[#5E6C84]"} aria-hidden="true" />
            <span>Nahi Li</span>
          </button>
        </div>
      </div>

      {/* Row 7: Footer */}
      <div className="pt-3 border-t border-[#E6E8EC] flex items-center justify-between gap-3">
        <span className="text-xs text-[#5E6C84] font-medium">
          Real-time caregiver sync &amp; automated adherence log
        </span>
        <button
          type="button"
          onClick={onLaunchDemo}
          className="bg-[#2457A7] hover:bg-[#1B4B99] text-white font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2457A7] focus-visible:ring-offset-1"
        >
          <span>Open workspace</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// ---- Sub-Component: Action Engine Price Simulator ----
function PriceSimulatorCard() {
  const [q, setQ] = useState("Dolo 650");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const run = (brand) => {
    if (!brand) return;
    setLoading(true);
    setError("");
    getPublicPrices({ brand })
      .then((r) => {
        setData(r);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message || "Price query failed");
        setLoading(false);
      });
  };

  useEffect(() => {
    run("Dolo 650");
  }, []);

  const money = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "—");

  return (
    <div className="bg-ui-surface border border-ui-border-decorative rounded-2xl p-6 sm:p-8 shadow-ui-card">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(q.trim());
        }}
        className="flex flex-col sm:flex-row gap-3 mb-6"
      >
        <div className="flex-1 relative">
          <input
            id="price-simulator-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search medicine brand e.g. Dolo 650, Glycomet 500"
            aria-label="Search medicine brand for price comparison"
            className="w-full min-h-[44px] px-4 py-2.5 text-base bg-ui-canvas/60 text-ui-text border border-ui-control-border rounded-lg placeholder:text-ui-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-ui-blue focus:border-ui-blue"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] px-6 py-2.5 bg-ui-blue hover:bg-ui-blue-hover disabled:opacity-50 text-white rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-blue"
        >
          {loading ? (
            <>
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />
              <span>Checking…</span>
            </>
          ) : (
            <>
              <Search size={16} aria-hidden="true" />
              <span>Compare Prices</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div role="alert" className="p-3 bg-[#FDF0EE] border border-[#F5B5AE] text-ui-danger text-xs font-semibold rounded-lg mb-4 flex items-center gap-2">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {data && !loading && (
        <>
          {data._development_fixture && (
            <p className="text-xs font-semibold text-ui-warning bg-[#FFF8E6] border border-[#F1D699] p-2.5 rounded-lg mb-4">
              Note: Offline reference database values shown.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-ui-border-decorative">
            <div className="p-4 bg-ui-canvas/60 border border-ui-border-decorative rounded-xl">
              <span className="text-xs font-medium text-ui-text-secondary block">Branded Retail</span>
              <span className="text-2xl font-serif font-bold text-ui-text mt-1 block">
                ₹{money(data.market_price)}
              </span>
              <span className="text-[11px] text-ui-text-secondary mt-0.5 block">MRP estimation</span>
            </div>

            <div className="p-4 bg-ui-canvas/60 border border-ui-border-decorative rounded-xl">
              <span className="text-xs font-medium text-ui-text-secondary block">NPPA Price Ceiling</span>
              <span className="text-2xl font-serif font-bold text-ui-text mt-1 block">
                {data.nppa_ceiling_price != null ? `₹${money(data.nppa_ceiling_price)}` : "—"}
              </span>
              <span className="text-[11px] text-ui-text-secondary mt-0.5 block">Official price control</span>
            </div>

            <div className="p-4 bg-[#EAF5EC] border border-[#BDDDC2] rounded-xl relative">
              <span className="text-xs font-semibold text-ui-success block">Jan Aushadhi Generic</span>
              <span className="text-2xl font-serif font-bold text-ui-success mt-1 block">
                ₹{money(data.jan_aushadhi_price)}
              </span>
              {data.max_savings_percent > 0 && (
                <span className="inline-block mt-1 text-[11px] font-bold bg-ui-success text-white px-2 py-0.5 rounded-full">
                  Save up to {data.max_savings_percent}%
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
