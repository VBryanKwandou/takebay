"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, ExternalLink, Play, Plug } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { MCP_TOOL_SUMMARY } from "@/components/landing/tool-summary";
import { LanguageSwitcher, useLocale } from "@/lib/i18n/LocaleProvider";

export default function McpHubPage() {
  const { t } = useLocale();
  const [room, setRoom] = useState<{ roomId: string; writeToken: string; mcpUrl: string; studioUrl: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedTool, setSelectedTool] = useState("auto_rough_cut");
  const [argsJson, setArgsJson] = useState('{"removeFillers": true, "addCaptions": true, "captionLook": "bold-pop"}');
  const [responseText, setResponseText] = useState("");
  const [calling, setCalling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://takebay.vercel.app");

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const endpoint = room?.mcpUrl ?? `${origin}/api/mcp`;

  const provisionRoom = async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "starter", name: "MCP Playground Cut" }),
      });
      if (res.ok) {
        const data = await res.json();
        setRoom(data);
        setResponseText(`Room ${data.roomId} provisioned.`);
      }
    } finally {
      setCreating(false);
    }
  };

  const invokeTool = async () => {
    setCalling(true);
    try {
      let parsedArgs: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(argsJson || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setResponseText("Arguments must be a valid JSON object, e.g. {\"count\": 5}.");
          return;
        }
        parsedArgs = parsed as Record<string, unknown>;
      } catch {
        setResponseText("Invalid JSON syntax in arguments. Check quotes, commas, and braces.");
        return;
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Agent-Name": "MCP Playground" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name: selectedTool, arguments: parsedArgs },
        }),
      });
      const json = await res.json();
      setResponseText(JSON.stringify(json, null, 2));
    } catch (err) {
      setResponseText(err instanceof Error ? err.message : "Failed to call MCP tool");
    } finally {
      setCalling(false);
    }
  };

  const copyConfig = () => {
    const cfg = JSON.stringify({ mcpServers: { takebay: { type: "http", url: endpoint } } }, null, 2);
    void navigator.clipboard?.writeText(cfg);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
            <span className="text-xs font-medium text-[var(--ink-secondary)]">MCP Hub</span>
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

      <main className="mx-auto max-w-[1200px] space-y-8 px-5 py-12">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">{t("mcp_hub_kicker")}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{t("mcp_hub_title")}</h1>
            <p className="mt-2 max-w-[62ch] text-sm text-[var(--ink-secondary)]">
              {t("mcp_hub_sub")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={provisionRoom}
              disabled={creating}
              className="inline-flex min-h-12 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Plug className="h-3.5 w-3.5" />
              {creating ? t("mcp_creating") : room ? t("mcp_new_room_btn") : t("mcp_provision_btn")}
            </button>
            {room && (
              <a
                href={room.studioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                {t("nav_open_studio")}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Config snippet */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t("mcp_client_config")}</h2>
              <button
                type="button"
                onClick={copyConfig}
                className="inline-flex h-8 items-center gap-1 rounded bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--ink-primary)] hover:text-[var(--accent)]"
              >
                {copied ? <Check className="h-3 w-3 text-[var(--ok)]" /> : <Copy className="h-3 w-3" />}
                {copied ? t("hero_copied") : t("mcp_copy")}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-void)] p-4 font-mono text-xs text-[var(--ink-primary)]">
{JSON.stringify({ mcpServers: { takebay: { type: "http", url: endpoint } } }, null, 2)}
            </pre>
            <p className="mt-3 text-xs text-[var(--ink-muted)]">
              {t("mcp_bridge_note")} <code className="font-mono text-[var(--ink-secondary)]">packages/mcp-bridge/takebay-mcp.mjs</code>.
            </p>
          </div>

          {/* Live tool caller */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-3">
            <h2 className="text-sm font-semibold">{t("mcp_live_call")}</h2>
            <select
              value={selectedTool}
              onChange={(e) => setSelectedTool(e.target.value)}
              className="min-h-11 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 font-mono text-xs text-[var(--ink-primary)]"
            >
              {MCP_TOOL_SUMMARY.map((tl) => (
                <option key={tl.name} value={tl.name}>
                  {tl.name} ({tl.group})
                </option>
              ))}
            </select>
            <textarea
              value={argsJson}
              onChange={(e) => setArgsJson(e.target.value)}
              rows={4}
              aria-label="Tool arguments JSON"
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2.5 font-mono text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={invokeTool}
              disabled={calling}
              className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {calling ? t("mcp_sending") : `${t("mcp_call_prefix")} ${selectedTool}`}
            </button>
            {responseText && (
              <pre className="max-h-56 overflow-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-void)] p-3 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                {responseText}
              </pre>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
