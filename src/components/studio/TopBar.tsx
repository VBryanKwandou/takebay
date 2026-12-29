"use client";

import React from "react";
import Link from "next/link";
import {
  Download,
  Plug,
  Redo2,
  ShieldCheck,
  Undo2,
  Users,
} from "lucide-react";
import { BrandMark } from "../BrandMark";
import { ASPECT_DIMENSIONS, AspectRatio, CREW_COLORS, TakebayProject } from "@/lib/engine/types";
import { LanguageSwitcher, useLocale } from "@/lib/i18n/LocaleProvider";

interface TopBarProps {
  project: TakebayProject;
  aspectRatio: AspectRatio;
  syncStatus: "live" | "syncing" | "local";
  canUndo: boolean;
  canRedo: boolean;
  onRename: (name: string) => void;
  onAspectRatio: (ar: AspectRatio) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenMcp: () => void;
  onOpenSeal: () => void;
  onOpenExport: () => void;
}

export function TopBar({
  project,
  aspectRatio,
  syncStatus,
  canUndo,
  canRedo,
  onRename,
  onAspectRatio,
  onUndo,
  onRedo,
  onOpenMcp,
  onOpenSeal,
  onOpenExport,
}: TopBarProps) {
  const { t } = useLocale();
  const activeCrew = project.cursors.filter((c) => c.active).slice(0, 5);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3">
      {/* Left: Brand & Editable Project Name */}
      <div className="flex min-w-0 items-center gap-2.5">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)] hover:opacity-90">
          <BrandMark size={24} />
          <span className="hidden sm:inline">takebay</span>
        </Link>
        <span className="text-[var(--border-strong)]">/</span>
        <input
          type="text"
          value={project.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="Project name"
          className="w-32 truncate rounded px-1.5 py-1 text-xs font-medium text-[var(--ink-primary)] bg-transparent hover:bg-[var(--bg-elevated)] focus:bg-[var(--bg-elevated)] sm:w-48"
        />
        <span
          className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)] md:inline-flex"
          title={`Revision ${project.revision}`}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{
              backgroundColor:
                syncStatus === "live"
                  ? "var(--ok)"
                  : syncStatus === "syncing"
                    ? "var(--accent)"
                    : "var(--ink-muted)",
            }}
          />
          {syncStatus === "live" ? t("studio_live") : syncStatus === "syncing" ? "Syncing" : t("studio_local")}
          <span className="text-[var(--ink-muted)] tabular-nums">r{project.revision}</span>
        </span>
      </div>

      {/* Center: Aspect Ratio & Undo/Redo */}
      <div className="hidden items-center gap-1.5 lg:flex">
        <select
          aria-label="Aspect ratio"
          value={aspectRatio}
          onChange={(e) => onAspectRatio(e.target.value as AspectRatio)}
          className="h-7 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 font-mono text-xs text-[var(--ink-primary)]"
        >
          {(Object.keys(ASPECT_DIMENSIONS) as AspectRatio[]).map((ar) => (
            <option key={ar} value={ar}>
              {ASPECT_DIMENSIONS[ar].label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right: Live Crew Badges, MCP, Seal, Lang, Export */}
      <div className="flex shrink-0 items-center gap-1.5">
        {activeCrew.length > 0 && (
          <div className="mr-1 hidden items-center -space-x-1.5 md:flex" title="Active agent crew">
            {activeCrew.map((cur) => (
              <span
                key={cur.id}
                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg-panel)] font-mono text-[10px] font-semibold text-[#090A0C]"
                style={{ backgroundColor: CREW_COLORS[cur.role] }}
                title={`${cur.label}: ${cur.statusText}`}
              >
                {cur.label.slice(0, 1).toUpperCase()}
              </span>
            ))}
            <span className="ml-2 flex items-center gap-1 pl-1.5 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
              <Users className="h-3 w-3" />
              {activeCrew.length}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenMcp}
          className="inline-flex h-10 md:h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
        >
          <Plug className="h-3.5 w-3.5 text-[var(--crew-logger)]" />
          <span className="hidden sm:inline">{t("studio_mcp")}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSeal}
          className="hidden h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] sm:inline-flex"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--crew-assistant)]" />
          <span>{t("studio_seal")}</span>
        </button>

        <LanguageSwitcher className="hidden h-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-1.5 font-mono text-[11px] text-[var(--ink-secondary)] sm:block" />

        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex h-10 md:h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{t("studio_export")}</span>
        </button>
      </div>
    </header>
  );
}
