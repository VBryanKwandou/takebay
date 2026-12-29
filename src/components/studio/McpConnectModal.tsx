"use client";

import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";

interface McpConnectModalProps {
  roomId: string | null;
  writeToken: string | null;
  onClose: () => void;
}

export function McpConnectModal({ roomId, writeToken, onClose }: McpConnectModalProps) {
  const [transport, setTransport] = useState<"http" | "stdio">("http");
  const [host, setHost] = useState<"antigravity" | "claude" | "cursor" | "codex">("antigravity");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://takebay.vercel.app");

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const mcpUrl = roomId && writeToken ? `${origin}/api/mcp?room=${roomId}&token=${writeToken}` : `${origin}/api/mcp`;

  const snippet =
    transport === "stdio"
      ? host === "codex"
        ? `[mcp_servers.takebay]\ncommand = "node"\nargs = ["packages/mcp-bridge/takebay-mcp.mjs", "${mcpUrl}"]\n`
        : host === "claude"
          ? `claude mcp add takebay-ffmpeg -- node packages/mcp-bridge/takebay-mcp.mjs "${mcpUrl}"`
          : JSON.stringify(
              {
                mcpServers: {
                  takebay: {
                    command: "node",
                    args: ["packages/mcp-bridge/takebay-mcp.mjs", mcpUrl],
                  },
                },
              },
              null,
              2,
            )
      : host === "codex"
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
          Any tool call sent to this endpoint updates this exact timeline in real time.
        </p>

        <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-base)] p-1">
          <button
            type="button"
            onClick={() => setTransport("http")}
            className={`rounded-md py-1.5 text-[11px] font-semibold ${
              transport === "http" ? "bg-[var(--bg-elevated)] text-[var(--accent)]" : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Remote HTTP (36 Tools)
          </button>
          <button
            type="button"
            onClick={() => setTransport("stdio")}
            className={`rounded-md py-1.5 text-[11px] font-semibold ${
              transport === "stdio" ? "bg-[var(--bg-elevated)] text-[var(--accent)]" : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Local FFmpeg + yt-dlp Bridge
          </button>
        </div>

        {transport === "stdio" && (
          <p className="mb-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2 text-[11px] text-[var(--ink-secondary)]">
            Use the local stdio bridge to download YouTube/TikTok/Vimeo URLs via <code className="font-mono text-[var(--ink-primary)]">yt-dlp</code>, run native <code className="font-mono text-[var(--ink-primary)]">ffmpeg</code> silence/scene detection, and render H.264 MP4 files to disk.
          </p>
        )}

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
