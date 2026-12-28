#!/usr/bin/env node
// Zero-dependency stdio-to-HTTP MCP bridge for legacy stdio-only AI hosts.
// Usage: node takebay-mcp.mjs "https://takebay.vercel.app/api/mcp?room=<roomId>&token=<writeToken>"

import readline from "node:readline";

const endpoint = process.argv[2] || process.env.TAKEBAY_MCP_URL;
if (!endpoint) {
  process.stderr.write("Usage: node takebay-mcp.mjs <TAKEBAY_MCP_URL>\n");
  process.exit(1);
}

const agentName = process.env.TAKEBAY_AGENT_NAME || "Stdio Agent";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n",
    );
    return;
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Agent-Name": agentName,
      },
      body: JSON.stringify(parsed),
    });
    const text = await res.text();
    if (text) process.stdout.write(text.trim() + "\n");
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: parsed.id ?? null,
        error: { code: -32000, message: err instanceof Error ? err.message : "Bridge fetch failed" },
      }) + "\n",
    );
  }
});
