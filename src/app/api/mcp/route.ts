import { NextRequest, NextResponse } from "next/server";
import { handleMcpRequest, JsonRpcRequest, MCP_TOOLS } from "@/lib/server/mcp-handler";
import { storageMode } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function extractContext(req: NextRequest) {
  const url = req.nextUrl;
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const roomId = url.searchParams.get("room") || req.headers.get("x-room-id") || null;
  const token = url.searchParams.get("token") || req.headers.get("x-write-token") || bearer || null;
  const agentName = req.headers.get("x-agent-name") || url.searchParams.get("agent") || "External Agent";
  const rawRole = req.headers.get("x-agent-role") || "external";
  const agentRole = (
    ["director", "logger", "editor", "captioner", "assistant", "external"].includes(rawRole)
      ? rawRole
      : "external"
  ) as "director" | "logger" | "editor" | "captioner" | "assistant" | "external";
  return { roomId, token, agentName, agentRole };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  const ctx = extractContext(req);
  return NextResponse.json({
    server: "takebay",
    protocol: "MCP 2025-03-26 Streamable HTTP",
    version: "1.0.0",
    storage: storageMode(),
    toolsCount: MCP_TOOLS.length,
    roomId: ctx.roomId,
    endpoint: "/api/mcp?room=<roomId>&token=<writeToken>",
    tools: MCP_TOOLS.map((t) => ({ name: t.name, group: t.group, description: t.description })),
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON payload" } },
      { status: 400 },
    );
  }

  const ctx = extractContext(req);
  if (Array.isArray(body)) {
    const results = await Promise.all(body.map((item) => handleMcpRequest(item as JsonRpcRequest, ctx)));
    return NextResponse.json(results);
  }

  const rpc = body as JsonRpcRequest;
  if (!rpc || typeof rpc.method !== "string") {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Missing JSON-RPC method" } },
      { status: 400 },
    );
  }

  const response = await handleMcpRequest(rpc, ctx);
  const headers: Record<string, string> = {};
  if (ctx.roomId) headers["X-Takebay-Room"] = ctx.roomId;
  return NextResponse.json(response, { headers });
}

export async function DELETE() {
  return NextResponse.json({ closed: true });
}
