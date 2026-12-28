"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Scissors, Sparkles } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { createStarterProject } from "@/lib/engine/sample-project";
import { generateShortCandidates } from "@/lib/engine/automation";
import { CaptionLook, ShortCandidate } from "@/lib/engine/types";
import { LanguageSwitcher } from "@/lib/i18n/LocaleProvider";

export default function ClipperPage() {
  const router = useRouter();
  const [sourceUrl, setSourceUrl] = useState("");
  const [count, setCount] = useState(12);
  const [look, setLook] = useState<CaptionLook>("bold-pop");
  const [candidates, setCandidates] = useState<ShortCandidate[]>(() => {
    const starter = createStarterProject("clipper_local");
    return generateShortCandidates(starter, { count: 12, aspectRatio: "9:16", captionLook: "bold-pop" });
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [opening, setOpening] = useState(false);

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const starter = createStarterProject("clipper_local", sourceUrl ? "Imported Video Shorts" : "Clipper Session");
    const next = generateShortCandidates(starter, { count, aspectRatio: "9:16", captionLook: look });
    setCandidates(next);
    setSelected(new Set(next.slice(0, 3).map((s) => s.id)));
  };

  const handleOpenStudio = async () => {
    setOpening(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "clipper", name: sourceUrl ? "Clipper Run" : "AI Shorts Pack" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { roomId: string; writeToken: string };
        router.push(`/studio/${data.roomId}#token=${data.writeToken}`);
      }
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-void)] text-[var(--ink-primary)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-5">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
              <BrandMark size={24} />
              <span>takebay</span>
            </Link>
            <span className="text-[var(--border-strong)]">/</span>
            <span className="text-xs font-medium text-[var(--ink-secondary)]">AI Clipper</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Link href="/" className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5 py-12">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">Long-to-short engine</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Pull up to 30 vertical shorts</h1>
            <p className="mt-2 max-w-[60ch] text-sm text-[var(--ink-secondary)]">
              Score hooks across multi-take dialogue, pick caption look, and push selected cuts directly into a live Studio room.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenStudio}
            disabled={opening}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {opening ? "Creating room..." : `Open in Live Studio${selected.size ? ` (${selected.size})` : ""}`}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="mb-8 grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 md:grid-cols-[1fr_140px_160px_auto]">
          <input
            type="text"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="Paste video URL or leave blank to use sample multi-take"
            className="h-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            aria-label="Target short count"
            className="h-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)]"
          >
            {[5, 10, 12, 20, 30].map((n) => (
              <option key={n} value={n}>
                {n} shorts
              </option>
            ))}
          </select>
          <select
            value={look}
            onChange={(e) => setLook(e.target.value as CaptionLook)}
            aria-label="Caption style"
            className="h-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)]"
          >
            {["bold-pop", "karaoke", "clean", "boxed", "editorial"].map((lk) => (
              <option key={lk} value={lk}>
                {lk}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            Rank hooks
          </button>
        </form>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {candidates.map((sh) => {
            const isSel = selected.has(sh.id);
            return (
              <button
                key={sh.id}
                type="button"
                onClick={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(sh.id)) next.delete(sh.id);
                    else next.add(sh.id);
                    return next;
                  })
                }
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  isSel
                    ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--ink-muted)]">
                    <Scissors className="h-3 w-3 text-[var(--crew-editor)]" />
                    #{sh.index}
                  </span>
                  <span className="rounded bg-[var(--bg-base)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                    {sh.score}
                  </span>
                </div>
                <p className="my-4 text-sm font-semibold leading-snug text-[var(--ink-primary)]">{sh.hookQuote}</p>
                <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                  <span>{sh.start.toFixed(1)}s → {sh.end.toFixed(1)}s</span>
                  <span>{sh.aspectRatio} · {sh.captionLook}</span>
                </div>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}
