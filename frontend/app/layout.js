import "./globals.css";
import Script from "next/script";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AuthProvider } from "@/components/auth/AuthProvider";

export const metadata = {
  title: "Ayogya — Prescription Intelligence & Healthcare Adherence",
  description:
    "Ayogya: Unified prescription intelligence, verified Jan Aushadhi generic alternatives, multi-doctor drug conflict flags, and smart adherence companion.",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.svg",
    apple: "/aayogya-logo.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Ayogya",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport = {
  themeColor: "#172B4D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="scroll-smooth" suppressHydrationWarning>
      <body className="font-sans antialiased selection:bg-brand-peach selection:text-brand-navy" suppressHydrationWarning>
        <LanguageProvider>
          <AuthProvider>
            {children}
          </AuthProvider>
        </LanguageProvider>
        <Script id="sw-register" strategy="afterInteractive">
          {process.env.NODE_ENV === 'production' ? `
            if ('serviceWorker' in navigator) {
              const register = () => {
                navigator.serviceWorker.register('/sw.js').catch(() => {});
              };
              if (document.readyState === 'complete') register();
              else window.addEventListener('load', register, { once: true });
            }
          ` : `
            // Remove workers left by earlier runs so development always uses
            // the current server's HTML and JavaScript together.
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistrations().then(async (registrations) => {
                const isAyogyaWorker = (worker) => worker &&
                  new URL(worker.scriptURL).origin === location.origin &&
                  new URL(worker.scriptURL).pathname === '/sw.js';
                const controlled = isAyogyaWorker(navigator.serviceWorker.controller);
                await Promise.all(registrations.filter((registration) =>
                  isAyogyaWorker(registration.active) || isAyogyaWorker(registration.waiting) ||
                  isAyogyaWorker(registration.installing)
                ).map((registration) => registration.unregister()));
                if ('caches' in window) {
                  const keys = await caches.keys();
                  await Promise.all(keys.filter((key) => key.startsWith('ayogya-'))
                    .map((key) => caches.delete(key)));
                }
                // Unregistering releases the controller on the next navigation.
                if (controlled) location.reload();
              }).catch(() => {});
            }
          `}
        </Script>
      </body>
    </html>
  );
}
