"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Film, Scissors, Sparkles, Upload } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { createStarterProject } from "@/lib/engine/sample-project";
import { generateShortCandidates } from "@/lib/engine/automation";
import { CaptionLook, MediaAsset, ShortCandidate, genId } from "@/lib/engine/types";
import { LanguageSwitcher, useLocale } from "@/lib/i18n/LocaleProvider";

export default function ClipperPage() {
  const { t } = useLocale();
  const [sourceUrl, setSourceUrl] = useState("");
  const [count, setCount] = useState(12);
  const [look, setLook] = useState<CaptionLook>("bold-pop");
  const [candidates, setCandidates] = useState<ShortCandidate[]>(() => {
    const starter = createStarterProject("clipper_local");
    return generateShortCandidates(starter, { count: 12, aspectRatio: "9:16", captionLook: "bold-pop" });
  });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const [localAsset, setLocalAsset] = useState<MediaAsset | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const buildClipperProject = (assetOverride?: MediaAsset | null) => {
    const starter = createStarterProject(
      "clipper_local",
      assetOverride ? assetOverride.name : sourceUrl ? "Imported Video Shorts" : "Clipper Session",
    );
    if (assetOverride) {
      starter.assets = [assetOverride];
    }
    return starter;
  };

  const handleLocalVideo = (file: File | undefined) => {
    if (!file) return;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const dur = Math.max(1, Number((probe.duration || 30).toFixed(2)));
      const asset: MediaAsset = {
        id: genId("asset"),
        name: file.name,
        kind: "video",
        src: url,
        duration: dur,
        width: probe.videoWidth || 1920,
        height: probe.videoHeight || 1080,
        fps: 30,
        hasAudio: true,
        speaker: "Local Clip",
        cameraLabel: "Local",
        takes: 1,
        waveform: Array.from({ length: 64 }, (_, i) => Number((0.25 + 0.65 * Math.abs(Math.sin(i * 0.35))).toFixed(2))),
        transcript: [],
        tags: ["upload"],
        addedAt: Date.now(),
      };
      setLocalAsset(asset);
      const proj = buildClipperProject(asset);
      const next = generateShortCandidates(proj, { count, aspectRatio: "9:16", captionLook: look, assetId: asset.id });
      setCandidates(next);
      setSelected(new Set(next.slice(0, 3).map((s) => s.id)));
    };
    probe.src = url;
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    let assetForRun = localAsset;
    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl && /^https?:\/\//i.test(trimmedUrl)) {
      setOpenError("");
      try {
        const pr = await fetch("/api/media/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: trimmedUrl }),
        });
        const info = (await pr.json()) as {
          ok?: boolean;
          name?: string;
          duration?: number;
          width?: number;
          height?: number;
          sizeBytes?: number;
          requiresLocalBridge?: boolean;
          error?: string;
        };
        if (info.ok) {
          assetForRun = {
            id: genId("asset"),
            name: info.name || "imported.mp4",
            kind: "video",
            src: trimmedUrl,
            sourceUrl: trimmedUrl,
            sizeBytes: info.sizeBytes,
            duration: info.duration || 15,
            width: info.width || 1280,
            height: info.height || 720,
            fps: 30,
            hasAudio: true,
            speaker: "Speaker 1",
            cameraLabel: "URL",
            takes: 1,
            waveform: Array.from({ length: 64 }, (_, i) => Number((0.25 + 0.65 * Math.abs(Math.sin(i * 0.35))).toFixed(2))),
            transcript: [],
            tags: ["url-import"],
            addedAt: Date.now(),
          };
          setLocalAsset(assetForRun);
        } else if (info.requiresLocalBridge) {
          setOpenError("Video page URL detected (use packages/mcp-bridge/takebay-mcp.mjs for yt-dlp + FFmpeg download).");
        } else if (info.error) {
          setOpenError(info.error);
        }
      } catch {
        setOpenError("Could not probe video URL. Check network or try uploading locally.");
      }
    }

    const proj = buildClipperProject(assetForRun);
    const next = generateShortCandidates(proj, {
      count,
      aspectRatio: "9:16",
      captionLook: look,
      assetId: assetForRun?.id,
    });
    setCandidates(next);
    setSelected(new Set(next.slice(0, 3).map((s) => s.id)));
  };

  const handleOpenStudio = async () => {
    setOpening(true);
    setOpenError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "clipper", name: sourceUrl ? "Clipper Run" : "AI Shorts Pack" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { roomId: string; writeToken: string };
        const trimmedUrl = sourceUrl.trim();
        if (trimmedUrl && /^https?:\/\//i.test(trimmedUrl)) {
          await fetch(`/api/mcp?room=${data.roomId}&token=${data.writeToken}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Agent-Name": "AI Clipper" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: Date.now(),
              method: "tools/call",
              params: {
                name: "import_video_url",
                arguments: { url: trimmedUrl, autoEdit: true, style: "viral-shorts", aspectRatio: "9:16" },
              },
            }),
          }).catch(() => {});
        }
        window.location.assign(`/studio/${data.roomId}#token=${data.writeToken}`);
      } else {
        setOpenError("Could not create a live Studio room. Retry when connected.");
      }
    } catch {
      setOpenError("Offline or connection failed. Check your network and retry.");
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
            <Link href="/" className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("nav_home")}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5 py-12">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">{t("clip_kicker")}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{t("clip_title")}</h1>
            <p className="mt-2 max-w-[60ch] text-sm text-[var(--ink-secondary)]">
              {t("clip_sub")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenStudio}
            disabled={opening}
            className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {opening ? t("mcp_creating") : `${t("clip_open_studio")}${selected.size ? ` (${selected.size})` : ""}`}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {openError && (
          <p role="alert" className="mb-4 rounded-md border border-[var(--danger)]/40 bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--danger)]">
            {openError}
          </p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => handleLocalVideo(e.target.files?.[0])}
        />

        <form onSubmit={handleGenerate} className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 md:grid-cols-[1fr_auto_130px_145px_auto]">
          <input
            type="text"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder={t("clip_url_placeholder")}
            className="min-h-12 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--crew-logger)]" />
            <span>{t("clip_upload_btn")}</span>
          </button>
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            aria-label="Target short count"
            className="min-h-12 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)]"
          >
            {[5, 10, 12, 20, 30].map((n) => (
              <option key={n} value={n}>
                {n} {t("clip_shorts_unit")}
              </option>
            ))}
          </select>
          <select
            value={look}
            onChange={(e) => setLook(e.target.value as CaptionLook)}
            aria-label="Caption style"
            className="min-h-12 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)]"
          >
            {["bold-pop", "karaoke", "clean", "boxed", "editorial"].map((lk) => (
              <option key={lk} value={lk}>
                {lk}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            {t("clip_rank_btn")}
          </button>
        </form>

        {localAsset && (
          <div className="mb-6 inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 font-mono text-xs text-[var(--ink-secondary)]">
            <Film className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="text-[var(--ink-primary)]">{localAsset.name}</span>
            <span>· {localAsset.duration.toFixed(1)}s</span>
            <span>· {localAsset.width}x{localAsset.height}</span>
          </div>
        )}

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
