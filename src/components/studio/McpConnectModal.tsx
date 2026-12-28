"use client";

import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";

interface McpConnectModalProps {
  roomId: string | null;
  writeToken: string | null;
  onClose: () => void;
}

export function McpConnectModal({ roomId, writeToken, onClose }: McpConnectModalProps) {
  const [host, setHost] = useState<"antigravity" | "claude" | "cursor" | "codex">("antigravity");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://takebay.vercel.app");

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const mcpUrl = roomId && writeToken ? `${origin}/api/mcp?room=${roomId}&token=${writeToken}` : `${origin}/api/mcp`;

  const snippet =
    host === "codex"
      ? `[mcp_servers.takebay]\nurl = "${mcpUrl}"\n`
      : host === "claude"
        ? `claude mcp add --transport http takebay "${mcpUrl}"`
        : JSON.stringify(
            {
              mcpServers: {
                takebay: {
                  type: "http",
                  url: mcpUrl,
                },
              },
            },
            null,
            2,
          );

  const copy = () => {
    void navigator.clipboard?.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">Connect AI agent via MCP</h2>
          <button type="button" onClick={onClose} aria-label="Close MCP modal" className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-[var(--ink-secondary)]">
          Any tool call sent to this Streamable HTTP endpoint updates this exact timeline in real time.
        </p>

        <div className="mb-2 flex gap-1">
          {(["antigravity", "claude", "cursor", "codex"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHost(h)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                host === h ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {h}
            </button>
          ))}
        </div>

        <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-void)] p-3 font-mono text-[11px] text-[var(--ink-primary)]">
          {snippet}
        </pre>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={copy}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy config"}
          </button>
        </div>
      </div>
    </div>
  );
}
