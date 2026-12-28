"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, ShieldCheck, X } from "lucide-react";
import { ProjectOp, TakebayProject, genId } from "@/lib/engine/types";
import { hashTimeline } from "@/lib/engine/hash";
import { sealTimelineWithWallet } from "@/lib/client/solana-seal";

interface SolanaSealModalProps {
  project: TakebayProject;
  onDispatch: (ops: ProjectOp[], summary?: string) => void;
  onClose: () => void;
}

export function SolanaSealModal({ project, onDispatch, onClose }: SolanaSealModalProps) {
  const [hash, setHash] = useState("computing...");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    void hashTimeline(project).then(setHash);
  }, [project]);

  const handleSeal = async () => {
    setBusy(true);
    setStatus("Waiting for wallet confirmation on Solana Devnet...");
    try {
      const res = await sealTimelineWithWallet(project);
      onDispatch(
        [
          {
            type: "add_seal",
            seal: {
              id: genId("seal"),
              signature: res.signature,
              sha256: res.sha256,
              revision: project.revision,
              wallet: res.wallet,
              network: "devnet",
              explorerUrl: res.explorerUrl,
              createdAt: Date.now(),
            },
          },
        ],
        "Sealed timeline on Solana Devnet",
      );
      setStatus(`Sealed: ${res.signature.slice(0, 16)}...`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Wallet seal failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--crew-assistant)]" />
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">Solana Devnet Seal</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close seal modal" className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-[var(--ink-secondary)]">
          Writes the canonical SHA-256 hash of revision r{project.revision} to Solana Devnet via the SPL Memo program. Keys never leave your wallet.
        </p>

        <div className="mb-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">SHA-256 Timeline Hash</div>
          <div className="mt-1 break-all font-mono text-[11px] text-[var(--ink-primary)]">{hash}</div>
        </div>

        <button
          type="button"
          onClick={handleSeal}
          disabled={busy}
          className="h-9 w-full rounded-md bg-[var(--accent)] text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {busy ? "Signing..." : "Sign Devnet Memo"}
        </button>

        {status && <p className="mt-2 font-mono text-[11px] text-[var(--ink-secondary)]">{status}</p>}

        {project.seals.length > 0 && (
          <div className="mt-4 space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
            <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">Recorded Seals</div>
            {project.seals.map((s) => (
              <a
                key={s.id}
                href={s.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded bg-[var(--bg-base)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                <span>r{s.revision} · {s.signature.slice(0, 12)}...</span>
                <ExternalLink className="h-3 w-3 text-[var(--accent)]" />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
