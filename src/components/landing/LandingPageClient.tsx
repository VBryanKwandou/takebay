"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, ExternalLink, FileCheck2, Plug, Scissors, ShieldCheck } from "lucide-react";
import { BrandMark } from "../BrandMark";
import { LanguageSwitcher, useLocale } from "@/lib/i18n/LocaleProvider";
import { sha256Hex } from "@/lib/engine/hash";
import { verifySolanaSeal, VerifyResult } from "@/lib/client/solana-seal";
import { MiniStudioDemo } from "./MiniStudioDemo";
import { LandingWorkbench } from "./LandingWorkbench";

export function LandingPageClient() {
  const { t } = useLocale();
  const scrollTcRef = useRef<HTMLSpanElement | null>(null);
  const [copiedTop, setCopiedTop] = useState(false);
  const [provisioned, setProvisioned] = useState<{ roomId: string; mcpUrl: string; studioUrl: string } | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [provisionError, setProvisionError] = useState("");
  const [sigInput, setSigInput] = useState("");
  const [localFileHash, setLocalFileHash] = useState<{ name: string; hash: string } | null>(null);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [origin, setOrigin] = useState("https://takebay.vercel.app");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const defaultMcpEndpoint = provisioned?.mcpUrl ?? `${origin}/api/mcp`;

  useEffect(() => {
    let ticking = false;
    const updateTc = () => {
      ticking = false;
      if (!scrollTcRef.current) return;
      const y = window.scrollY;
      const total = Math.max(1, document.body.scrollHeight - window.innerHeight);
      const sec = (y / total) * 90;
      const mm = String(Math.floor(sec / 60)).padStart(2, "0");
      const ss = String(Math.floor(sec % 60)).padStart(2, "0");
      const ff = String(Math.floor((sec - Math.floor(sec)) * 30)).padStart(2, "0");
      scrollTcRef.current.textContent = `00:${mm}:${ss}:${ff}`;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateTc);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleCopyEndpoint = () => {
    void navigator.clipboard?.writeText(defaultMcpEndpoint);
    setCopiedTop(true);
    setTimeout(() => setCopiedTop(false), 1800);
  };

  const handleProvision = async () => {
    setCreatingRoom(true);
    setProvisionError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "starter", name: "MCP Live Cut" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { roomId: string; mcpUrl: string; studioUrl: string };
        setProvisioned(data);
      } else {
        setProvisionError("Could not reach edge room service. Try again in a moment.");
      }
    } catch {
      setProvisionError("Offline or connection failed. Check your network and retry.");
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleFileCheck = async (file: File | undefined) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const hash = await sha256Hex(buf);
    setLocalFileHash({ name: file.name, hash });
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sigInput.trim()) return;
    setVerifying(true);
    try {
      const res = await verifySolanaSeal(sigInput, localFileHash?.hash);
      setVerifyRes(res);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-void)] text-[var(--ink-primary)]">
      {/* Sticky Broadcast Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[#090A0CF2]">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 text-base font-bold tracking-tight">
              <BrandMark size={28} />
              <span>takebay</span>
            </Link>
            <nav className="hidden items-center gap-5 text-xs font-medium text-[var(--ink-secondary)] md:flex">
              <a href="#workbench" className="hover:text-[var(--ink-primary)]">{t("nav_workflow")}</a>
              <Link href="/clipper" className="hover:text-[var(--ink-primary)]">{t("nav_clipper")}</Link>
              <Link href="/mcp" className="hover:text-[var(--ink-primary)]">{t("nav_mcp")}</Link>
              <a href="#verify" className="hover:text-[var(--ink-primary)]">{t("nav_verify")}</a>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <span ref={scrollTcRef} className="hidden font-mono text-[11px] text-[var(--ink-muted)] tabular-nums lg:inline">
              00:00:00:00
            </span>
            <LanguageSwitcher />
            <Link
              href="/studio"
              className="inline-flex min-h-11 md:h-10 md:min-h-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <span>{t("nav_open_studio")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-[1200px] px-5 pt-14 pb-16 md:pt-20">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-medium text-[var(--accent)]">{t("hero_kicker")}</p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-[var(--ink-primary)] sm:text-5xl md:text-6xl">
              {t("hero_title")}
            </h1>
            <p className="mt-5 max-w-[62ch] text-base leading-relaxed text-[var(--ink-secondary)]">
              {t("hero_sub")}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/studio"
                className="inline-flex min-h-12 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                {t("hero_cta_studio")}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/clipper"
                className="inline-flex min-h-12 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                <Scissors className="h-4 w-4 text-[var(--crew-editor)]" />
                {t("hero_cta_clipper")}
              </Link>
              <button
                type="button"
                onClick={handleCopyEndpoint}
                className="inline-flex min-h-12 items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-4 font-mono text-xs text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {copiedTop ? <Check className="h-3.5 w-3.5 text-[var(--ok)]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedTop ? t("hero_copied") : t("hero_copy_cmd")}</span>
              </button>
            </div>
          </div>

          {/* Live Embedded Mini Studio */}
          <div className="mt-12">
            <MiniStudioDemo />
            <p className="mt-3 font-mono text-[11px] text-[var(--ink-muted)]">{t("hero_caption")}</p>
          </div>
        </section>

        {/* Walkthrough Video Section */}
        <section className="border-t border-[var(--border-hairline)] bg-[var(--bg-base)] py-20">
          <div className="mx-auto max-w-[1200px] px-5">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">{t("walk_eyebrow")}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ink-primary)]">{t("walk_title")}</h2>
            <p className="mt-2 max-w-[60ch] text-sm text-[var(--ink-secondary)]">{t("walk_sub")}</p>
            <div className="mt-8 overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-black">
              <video
                controls
                preload="none"
                playsInline
                poster="/media/walkthrough-poster.jpg"
                className="aspect-video w-full"
              >
                <source src="/media/walkthrough.mp4" type="video/mp4" />
              </video>
            </div>
          </div>
        </section>

        {/* Interactive Feature Workbench */}
        <section id="workbench" className="border-t border-[var(--border-hairline)] py-20">
          <div className="mx-auto max-w-[1200px] px-5">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">{t("wb_eyebrow")}</p>
            <h2 className="mt-2 mb-8 text-3xl font-bold tracking-tight text-[var(--ink-primary)]">{t("wb_title")}</h2>
            <LandingWorkbench />
          </div>
        </section>

        {/* Universal MCP Provisioning */}
        <section className="border-t border-[var(--border-hairline)] bg-[var(--bg-base)] py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 px-5 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">{t("mcp_eyebrow")}</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ink-primary)]">{t("mcp_title")}</h2>
              <p className="mt-3 max-w-[54ch] text-sm leading-relaxed text-[var(--ink-secondary)]">{t("mcp_sub")}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleProvision}
                  disabled={creatingRoom}
                  className="inline-flex min-h-12 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Plug className="h-3.5 w-3.5" />
                  {creatingRoom ? t("mcp_creating") : t("mcp_new_room")}
                </button>
                <Link
                  href="/mcp"
                  className="inline-flex min-h-12 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  {t("mcp_open_playground")}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {provisionError && (
                <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
                  {provisionError}
                </p>
              )}
            </div>

            <div className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5">
              <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-[var(--ink-muted)]">
                <span>{t("mcp_config_label")}</span>
                {provisioned && (
                  <a href={provisioned.studioUrl} className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline">
                    {t("mcp_open_room")}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-void)] p-4 font-mono text-xs text-[var(--ink-primary)]">
{JSON.stringify(
  {
    mcpServers: {
      takebay: {
        type: "http",
        url: defaultMcpEndpoint,
      },
    },
  },
  null,
  2,
)}
              </pre>
            </div>
          </div>
        </section>

        {/* Solana Devnet Provenance Verifier */}
        <section id="verify" className="border-t border-[var(--border-hairline)] py-20">
          <div className="mx-auto max-w-[1200px] px-5">
            <div className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-6 md:p-8">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--crew-assistant)]">
                <ShieldCheck className="h-4 w-4" />
                <span>{t("verify_eyebrow")}</span>
              </div>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[var(--ink-primary)]">{t("verify_title")}</h2>
              <p className="mt-2 max-w-[60ch] text-sm text-[var(--ink-secondary)]">{t("verify_sub")}</p>

              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={(e) => void handleFileCheck(e.target.files?.[0])}
              />

              <form onSubmit={handleVerify} className="mt-5 flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={sigInput}
                  onChange={(e) => setSigInput(e.target.value)}
                  placeholder={t("verify_placeholder")}
                  className="min-h-12 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-4 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  <FileCheck2 className="h-3.5 w-3.5 text-[var(--crew-logger)]" />
                  {t("verify_file_btn")}
                </button>
                <button
                  type="submit"
                  disabled={verifying || !sigInput.trim()}
                  className="min-h-12 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {verifying ? t("verify_checking") : t("verify_btn")}
                </button>
              </form>

              {localFileHash && (
                <div className="mt-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-void)] px-3 py-2 font-mono text-[11px] text-[var(--ink-secondary)]">
                  <span className="text-[var(--ink-muted)]">{t("verify_hash_label")} </span>
                  <span className="text-[var(--ink-primary)]">{localFileHash.name}</span>
                  <div className="mt-0.5 break-all text-[var(--accent)]">{localFileHash.hash}</div>
                </div>
              )}

              {verifyRes && (
                <div className="mt-4 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-void)] p-3 font-mono text-xs text-[var(--ink-secondary)]">
                  {verifyRes.valid ? (
                    <div className="space-y-1">
                      <div className="text-[var(--ok)]">Devnet slot {verifyRes.slot}</div>
                      {verifyRes.matchesExpectedHash === true && (
                        <div className="text-[var(--ok)]">{t("verify_hash_match")}</div>
                      )}
                      {verifyRes.matchesExpectedHash === false && (
                        <div className="text-[var(--danger)]">{t("verify_hash_mismatch")}</div>
                      )}
                      <div className="break-all text-[var(--ink-primary)]">{verifyRes.memoText}</div>
                    </div>
                  ) : (
                    <div className="text-[var(--danger)]">{verifyRes.error}</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-panel)] py-8">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 px-5 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <BrandMark size={20} />
            <span>{t("footer_note")}</span>
          </div>
          <div className="flex items-center gap-4 font-mono">
            <a href="https://github.com/VBryanKwandou/takebay" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--ink-primary)]">
              GitHub
            </a>
            <Link href="/mcp" className="hover:text-[var(--ink-primary)]">MCP API</Link>
            <Link href="/studio" className="hover:text-[var(--ink-primary)]">Studio</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
