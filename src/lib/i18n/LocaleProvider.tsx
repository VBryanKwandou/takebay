"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { DICTIONARIES, Dict, LOCALE_LABELS, Locale } from "./dictionaries";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: <K extends keyof Dict>(key: K) => string;
  source: string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  setLocale: () => {},
  t: (key) => DICTIONARIES.en[key],
  source: "default",
});

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");
  const [source, setSource] = useState("default");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("takebay_lang") as Locale | null;
      if (saved && saved in DICTIONARIES) {
        setLocaleState(saved);
        setSource("manual");
        document.documentElement.lang = saved;
        return;
      }
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    const workerOrigin =
      process.env.NEXT_PUBLIC_WORKER_ORIGIN || "https://takebay-edge.atlasquant-edge.workers.dev";
    const fetchLocale = async () => {
      try {
        const direct = await fetch(`${workerOrigin}/api/locale`);
        if (direct.ok) return (await direct.json()) as { locale?: Locale; source?: string };
      } catch {
        // Fallback to relative rewrite endpoint
      }
      try {
        const fallback = await fetch("/api/locale");
        if (fallback.ok) return (await fallback.json()) as { locale?: Locale; source?: string };
      } catch {
        // Keep English default
      }
      return null;
    };
    void fetchLocale()
      .then((data) => {
        if (cancelled || !data) return;
        let next: Locale = data.locale && data.locale in DICTIONARIES ? data.locale : "en";
        let src = data.source ?? "default";
        if (next === "en" && src === "default" && typeof navigator !== "undefined") {
          const nav = navigator.language.toLowerCase();
          if (nav.startsWith("id")) {
            next = "id";
            src = "browser";
          } else if (nav.startsWith("es")) {
            next = "es";
            src = "browser";
          } else if (nav.startsWith("ja")) {
            next = "ja";
            src = "browser";
          } else if (nav.startsWith("de")) {
            next = "de";
            src = "browser";
          }
        }
        setLocaleState(next);
        setSource(src);
        document.documentElement.lang = next;
      })
      .catch(() => {
        // Keep English default
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    setSource("manual");
    if (typeof document !== "undefined") document.documentElement.lang = loc;
    try {
      window.localStorage.setItem("takebay_lang", loc);
    } catch {
      // ignore storage errors
    }
  };

  const t = <K extends keyof Dict>(key: K): string => DICTIONARIES[locale][key] ?? DICTIONARIES.en[key];

  return (
    <LocaleContext.Provider value={{ locale, setLocale, t, source }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale } = useLocale();
  const codes: Locale[] = ["en", "id", "es", "ja", "de"];
  return (
    <select
      aria-label="Language"
      value={locale}
      onChange={(e) => setLocale(e.target.value as Locale)}
      className={
        className ??
        "min-h-11 h-11 md:h-9 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 font-mono text-xs text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
      }
    >
      {codes.map((c) => (
        <option key={c} value={c}>
          {LOCALE_LABELS[c]}
        </option>
      ))}
    </select>
  );
}
