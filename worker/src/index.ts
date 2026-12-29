import { DurableObject } from "cloudflare:workers";
import type { AgentCursor, AgentRole, ProjectOp, TakebayProject } from "../../src/lib/engine/types";
import { applyProjectOps } from "../../src/lib/engine/ops";
import { createBlankProject, createStarterProject } from "../../src/lib/engine/sample-project";
import { interpretEditCommand } from "../../src/lib/engine/automation";
import { ExportFormat, runExport } from "../../src/lib/engine/exporters";
import { sha256Hex } from "../../src/lib/engine/hash";
import {
  JsonRpcRequest,
  MCP_TOOLS,
  RoomRecordLike,
  RoomStoreAdapter,
  handleMcpRequestWithStore,
} from "../../src/lib/engine/mcp-core";
import { handleMediaProxy, probeRemoteMediaUrl } from "./media-probe";

export interface Env {
  ROOM_HUB: DurableObjectNamespace<RoomHub>;
  PUBLIC_ORIGIN?: string;
}

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,48}$/;
const VALID_ACTORS = new Set<AgentRole>([
  "director",
  "logger",
  "editor",
  "captioner",
  "assistant",
  "external",
  "human",
]);
const VALID_MCP_ROLES = new Set([
  "director",
  "logger",
  "editor",
  "captioner",
  "assistant",
  "external",
]);
const VALID_EXPORT_FORMATS = new Set<ExportFormat>([
  "fcpxml",
  "premiere",
  "edl",
  "capcut",
  "otio",
  "srt",
  "vtt",
  "json",
]);

type SupportedLocale = "en" | "id" | "es" | "ja" | "de";
const COUNTRY_TO_LOCALE: Record<string, SupportedLocale> = {
  ID: "id",
  MY: "id",
  JP: "ja",
  DE: "de",
  AT: "de",
  CH: "de",
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  PE: "es",
};

const WORKER_WS_ORIGIN = "wss://takebay-edge.atlasquant-edge.workers.dev";
const encoder = new TextEncoder();

function isValidRoomId(roomId: string): boolean {
  return ROOM_ID_RE.test(roomId);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function generateRoomId(): string {
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return `tb_${bytesToHex(buf)}`;
}

function generateWriteToken(): string {
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function verifyWriteToken(expected: string, supplied?: string | null): boolean {
  if (!expected || !supplied) return false;
  const a = encoder.encode(expected);
  const b = encoder.encode(supplied);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function sanitizeRoom(rec: RoomRecordLike) {
  return {
    roomId: rec.roomId,
    revision: rec.revision,
    project: rec.project,
    updatedAt: rec.updatedAt,
    storage: "cloudflare-do-sqlite" as const,
  };
}

function resolvePublicOrigin(request: Request, env: Env): string {
  const originHeader = request.headers.get("origin") || "";
  if (originHeader.startsWith("http://localhost:") || originHeader.startsWith("http://127.0.0.1:")) {
    return originHeader.replace(/\/$/, "");
  }
  return (env.PUBLIC_ORIGIN || "https://takebay.vercel.app").replace(/\/$/, "");
}

function baseCorsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Room-Id, X-Write-Token, X-Agent-Name, X-Agent-Role, Mcp-Session-Id, Accept",
    "Access-Control-Expose-Headers":
      "Mcp-Session-Id, X-Takebay-Room, X-Takebay-Rev, X-Takebay-SHA256, X-Takebay-Compute, X-Takebay-Storage, X-Takebay-Worker-Ms",
  };
}

function attachProofHeaders(headers: Headers, startedAt: number, extra?: Record<string, string>): Headers {
  const cors = baseCorsHeaders();
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  headers.set("X-Takebay-Compute", "cloudflare-worker-do");
  headers.set("X-Takebay-Storage", "cloudflare-do-sqlite");
  headers.set("X-Takebay-Worker-Ms", Math.max(0.01, performance.now() - startedAt).toFixed(2));
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      headers.set(k, v);
    }
  }
  return headers;
}

function jsonResp(
  body: unknown,
  status: number,
  startedAt: number,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = attachProofHeaders(
    new Headers({ "Content-Type": "application/json; charset=utf-8" }),
    startedAt,
    extraHeaders,
  );
  return new Response(JSON.stringify(body), { status, headers });
}

interface RoomStateRow {
  [key: string]: SqlStorageValue;
  room_id: string;
  write_token: string;
  revision: number;
  project_json: string;
  updated_at: number;
}

export class RoomHub extends DurableObject<Env> {
  private sseListeners = new Set<(chunk: Uint8Array) => void>();
  private cached: RoomRecordLike | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          room_id TEXT NOT NULL,
          write_token TEXT NOT NULL,
          revision INTEGER NOT NULL,
          project_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          revision INTEGER NOT NULL,
          actor TEXT NOT NULL,
          agent_name TEXT NOT NULL,
          summary TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private readRow(): RoomRecordLike | null {
    if (this.cached) return this.cached;
    const rows = this.ctx.storage.sql
      .exec<RoomStateRow>(
        "SELECT room_id, write_token, revision, project_json, updated_at FROM room_state WHERE id = 1 LIMIT 1",
      )
      .toArray();
    if (!rows.length) return null;
    const row = rows[0];
    this.cached = {
      roomId: row.room_id,
      writeToken: row.write_token,
      revision: Number(row.revision),
      project: JSON.parse(row.project_json) as TakebayProject,
      updatedAt: Number(row.updated_at),
    };
    return this.cached;
  }

  private broadcast(eventType: "sync" | "update", rec: RoomRecordLike): void {
    const payload = { type: eventType, ...sanitizeRoom(rec) };
    const text = JSON.stringify(payload);

    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        try {
          ws.close(1011, "send_failed");
        } catch {
          // ignore close error
        }
      }
    }

    if (this.sseListeners.size > 0) {
      const sseChunk = encoder.encode(`event: ${eventType}\ndata: ${text}\n\n`);
      for (const listener of Array.from(this.sseListeners)) {
        try {
          listener(sseChunk);
        } catch {
          this.sseListeners.delete(listener);
        }
      }
    }
  }

  async initRoom(
    roomId: string,
    mode: "starter" | "blank" | "clipper",
    name?: string,
  ): Promise<RoomRecordLike> {
    const existing = this.readRow();
    if (existing) return existing;

    const writeToken = generateWriteToken();
    const project =
      mode === "blank"
        ? createBlankProject(roomId, name || "Untitled Cut")
        : createStarterProject(
            roomId,
            name || (mode === "clipper" ? "Clipper Session" : "Launch Cut · Episode 12"),
          );
    const now = Date.now();
    this.ctx.storage.sql.exec(
      "INSERT INTO room_state (id, room_id, write_token, revision, project_json, updated_at) VALUES (1, ?, ?, ?, ?, ?)",
      roomId,
      writeToken,
      project.revision,
      JSON.stringify(project),
      now,
    );
    const record: RoomRecordLike = {
      roomId,
      writeToken,
      revision: project.revision,
      project,
      updatedAt: now,
    };
    this.cached = record;
    return record;
  }

  async getRoomState(): Promise<RoomRecordLike | null> {
    return this.readRow();
  }

  async applyOps(
    ops: ProjectOp[],
    actor: AgentRole,
    agentName: string,
    summary?: string,
  ): Promise<RoomRecordLike> {
    const existing = this.readRow();
    if (!existing) {
      throw new Error("Room not found");
    }
    const safeOps = Array.isArray(ops) ? ops.slice(0, 100) : [];
    const nextProject = applyProjectOps(existing.project, safeOps, actor, agentName);
    const now = Date.now();
    const eventSummary = (summary ?? `${safeOps.length} op(s)`).slice(0, 160);

    this.ctx.storage.sql.exec(
      "UPDATE room_state SET revision = ?, project_json = ?, updated_at = ? WHERE id = 1",
      nextProject.revision,
      JSON.stringify(nextProject),
      now,
    );
    this.ctx.storage.sql.exec(
      "INSERT INTO room_events (revision, actor, agent_name, summary, created_at) VALUES (?, ?, ?, ?, ?)",
      nextProject.revision,
      actor,
      agentName.slice(0, 28),
      eventSummary,
      now,
    );
    if (nextProject.revision % 25 === 0) {
      this.ctx.storage.sql.exec(
        "DELETE FROM room_events WHERE id NOT IN (SELECT id FROM room_events ORDER BY id DESC LIMIT 200)",
      );
    }

    const updated: RoomRecordLike = {
      roomId: existing.roomId,
      writeToken: existing.writeToken,
      revision: nextProject.revision,
      project: nextProject,
      updatedAt: now,
    };
    this.cached = updated;
    this.broadcast("update", updated);
    return updated;
  }

  async authorizedOps(
    suppliedToken: string | null,
    ops: ProjectOp[],
    actor: AgentRole,
    agentName: string,
    summary?: string,
  ): Promise<{ status: 200 | 401 | 404; record?: RoomRecordLike; error?: string }> {
    const existing = this.readRow();
    if (!existing) return { status: 404, error: "Room not found" };
    if (!verifyWriteToken(existing.writeToken, suppliedToken)) {
      return { status: 401, error: "Invalid write token" };
    }
    if (!ops.length) return { status: 200, record: existing };
    const updated = await this.applyOps(ops, actor, agentName, summary);
    return { status: 200, record: updated };
  }

  async authorizedCommand(
    suppliedToken: string | null,
    prompt: string,
  ): Promise<{
    status: 200 | 401 | 404;
    record?: RoomRecordLike;
    reply?: string;
    crewStepsAdded?: number;
    error?: string;
  }> {
    const existing = this.readRow();
    if (!existing) return { status: 404, error: "Room not found" };
    if (!verifyWriteToken(existing.writeToken, suppliedToken)) {
      return { status: 401, error: "Invalid write token" };
    }
    const plan = interpretEditCommand(existing.project, prompt);
    const updated = await this.applyOps(plan.ops, "director", "Director", plan.summary);
    return {
      status: 200,
      record: updated,
      reply: plan.reply,
      crewStepsAdded: plan.crewSteps.length,
    };
  }

  async authorizedCursor(
    suppliedToken: string | null,
    cursor: AgentCursor,
  ): Promise<{ status: 200 | 401 | 404; revision?: number; error?: string }> {
    const existing = this.readRow();
    if (!existing) return { status: 404, error: "Room not found" };
    if (!verifyWriteToken(existing.writeToken, suppliedToken)) {
      return { status: 401, error: "Invalid write token" };
    }
    const safeCursor: AgentCursor = {
      ...cursor,
      id: String(cursor.id).slice(0, 32),
      label: String(cursor.label || "Agent").slice(0, 28),
      timeSec: Math.max(0, Math.min(3600, cursor.timeSec)),
      statusText: String(cursor.statusText || "Active").slice(0, 28),
      updatedAt: Date.now(),
    };
    const updated = await this.applyOps(
      [{ type: "move_cursor", cursor: safeCursor }],
      safeCursor.role,
      safeCursor.label,
      "Cursor moved",
    );
    return { status: 200, revision: updated.revision };
  }

  async exportFormatted(
    format: ExportFormat,
    sequenceId?: string,
  ): Promise<{
    status: 200 | 404;
    filename?: string;
    mime?: string;
    content?: string;
    hash?: string;
    error?: string;
  }> {
    const existing = this.readRow();
    if (!existing) return { status: 404, error: "Room not found" };
    const out = runExport(existing.project, format, sequenceId);
    const hash = await sha256Hex(out.content);
    return {
      status: 200,
      filename: out.filename,
      mime: out.mime,
      content: out.content,
      hash,
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const row = this.readRow();
    if (!row) {
      return new Response(JSON.stringify({ error: "Room not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...baseCorsHeaders() },
      });
    }

    if (request.headers.get("upgrade")?.toLowerCase() === "websocket" || url.pathname.endsWith("/ws")) {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426, headers: baseCorsHeaders() });
      }
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server);
      try {
        server.send(JSON.stringify({ type: "sync", ...sanitizeRoom(row) }));
      } catch {
        // ignore immediate disconnect
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname.endsWith("/stream")) {
      let listener: ((chunk: Uint8Array) => void) | null = null;
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let closeTimer: ReturnType<typeof setTimeout> | null = null;
      let closed = false;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (listener) this.sseListeners.delete(listener);
        if (pingTimer) clearInterval(pingTimer);
        if (closeTimer) clearTimeout(closeTimer);
      };

      const stream = new ReadableStream<Uint8Array>({
        start: (controller) => {
          const safeEnqueue = (chunk: Uint8Array) => {
            if (closed) return;
            try {
              controller.enqueue(chunk);
            } catch {
              cleanup();
            }
          };

          safeEnqueue(encoder.encode(`event: sync\ndata: ${JSON.stringify({ type: "sync", ...sanitizeRoom(row) })}\n\n`));

          listener = safeEnqueue;
          this.sseListeners.add(listener);

          pingTimer = setInterval(() => {
            safeEnqueue(encoder.encode(": ping\n\n"));
          }, 25000);

          closeTimer = setTimeout(() => {
            cleanup();
            try {
              controller.close();
            } catch {
              // already closed
            }
          }, 50000);

          request.signal.addEventListener("abort", cleanup);
        },
        cancel: cleanup,
      });

      const headers = new Headers({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Takebay-Compute": "cloudflare-worker-do",
        "X-Takebay-Storage": "cloudflare-do-sqlite",
        ...baseCorsHeaders(),
      });
      return new Response(stream, { status: 200, headers });
    }

    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json", ...baseCorsHeaders() },
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message === "string" && message === "ping") {
      try {
        ws.send("pong");
      } catch {
        // ignore
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason || "closed");
    } catch {
      // ignore already closed
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "error");
    } catch {
      // ignore already closed
    }
  }
}

function makeStoreAdapter(env: Env): RoomStoreAdapter {
  return {
    isValidRoomId,
    verifyWriteToken,
    async createRoom(options) {
      const roomId =
        options?.roomId && isValidRoomId(options.roomId) ? options.roomId : generateRoomId();
      const stub = env.ROOM_HUB.getByName(roomId);
      const mode = options?.mode === "blank" || options?.mode === "clipper" ? options.mode : "starter";
      return stub.initRoom(roomId, mode, options?.name);
    },
    async getRoom(roomId) {
      if (!isValidRoomId(roomId)) return null;
      const stub = env.ROOM_HUB.getByName(roomId);
      return stub.getRoomState();
    },
    async mutateRoom(roomId, ops, actor, agentName, summary) {
      if (!isValidRoomId(roomId)) {
        throw new Error("Invalid room ID");
      }
      const stub = env.ROOM_HUB.getByName(roomId);
      return stub.applyOps(ops, actor, agentName, summary);
    },
    probeMediaUrl: probeRemoteMediaUrl,
  };
}

function extractToken(request: Request, url: URL, bodyToken?: unknown): string | null {
  const queryToken = url.searchParams.get("token");
  const headerToken = request.headers.get("x-write-token");
  const auth = request.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const fromBody = typeof bodyToken === "string" ? bodyToken : null;
  return queryToken || headerToken || bearer || fromBody || null;
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const startedAt = performance.now();
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: attachProofHeaders(new Headers(), startedAt),
      });
    }

    try {
      // Health check
      if (pathname === "/api/health" && method === "GET") {
        return jsonResp(
          {
            ok: true,
            compute: "cloudflare-worker-do",
            storage: "cloudflare-do-sqlite",
            tools: MCP_TOOLS.length,
          },
          200,
          startedAt,
          { "Cache-Control": "public, max-age=60" },
        );
      }

      // Edge streaming CORS/Range media proxy with SSRF protection
      if (pathname === "/api/media-proxy" && (method === "GET" || method === "HEAD")) {
        const target = url.searchParams.get("url") || "";
        return handleMediaProxy(request, target);
      }

      // Remote media header & MP4 dimension/duration probe
      if (pathname === "/api/media/probe" && method === "POST") {
        const body = (await request.json().catch(() => ({}))) as { url?: unknown };
        const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
        if (!rawUrl) {
          return jsonResp({ ok: false, error: "url is required" }, 400, startedAt);
        }
        const result = await probeRemoteMediaUrl(rawUrl);
        return jsonResp(result, result.ok ? 200 : result.requiresLocalBridge ? 200 : 400, startedAt);
      }

      // Edge IP locale detection
      if (pathname === "/api/locale" && method === "GET") {
        const cfCountry = String((request as Request & { cf?: { country?: string } }).cf?.country || "").toUpperCase();
        const vercelCountry = (request.headers.get("x-vercel-ip-country") || "").toUpperCase();
        const country = vercelCountry || cfCountry;
        const accept = (request.headers.get("accept-language") || "").toLowerCase();

        let locale: SupportedLocale = "en";
        let source: "ip" | "header" | "default" = "default";

        if (country && COUNTRY_TO_LOCALE[country]) {
          locale = COUNTRY_TO_LOCALE[country];
          source = "ip";
        } else if (accept) {
          if (accept.startsWith("id")) {
            locale = "id";
            source = "header";
          } else if (accept.startsWith("es")) {
            locale = "es";
            source = "header";
          } else if (accept.startsWith("ja")) {
            locale = "ja";
            source = "header";
          } else if (accept.startsWith("de")) {
            locale = "de";
            source = "header";
          }
        }

        return jsonResp(
          {
            locale,
            country: country || "UNKNOWN",
            source,
            compute: "cloudflare-worker",
          },
          200,
          startedAt,
          { "Cache-Control": "private, max-age=300" },
        );
      }

      // Create room
      if (pathname === "/api/rooms" && method === "POST") {
        const body = (await request.json().catch(() => ({}))) as {
          mode?: unknown;
          name?: unknown;
          roomId?: unknown;
        };
        const rawRoomId = typeof body.roomId === "string" ? body.roomId : undefined;
        const roomId = rawRoomId && isValidRoomId(rawRoomId) ? rawRoomId : generateRoomId();
        const mode = body.mode === "blank" || body.mode === "clipper" ? body.mode : "starter";
        const name = typeof body.name === "string" ? body.name.slice(0, 80) : undefined;

        const stub = env.ROOM_HUB.getByName(roomId);
        const rec = await stub.initRoom(roomId, mode, name);
        const publicOrigin = resolvePublicOrigin(request, env);

        return jsonResp(
          {
            ...sanitizeRoom(rec),
            writeToken: rec.writeToken,
            studioPath: `/studio/${rec.roomId}`,
            studioUrl: `${publicOrigin}/studio/${rec.roomId}#token=${rec.writeToken}`,
            mcpUrl: `${publicOrigin}/api/mcp?room=${rec.roomId}&token=${rec.writeToken}`,
            wsUrl: `${WORKER_WS_ORIGIN}/api/rooms/${rec.roomId}/ws`,
          },
          201,
          startedAt,
        );
      }

      // Room routes
      const roomMatch = pathname.match(/^\/api\/rooms\/([^/]+)(?:\/([^/]+))?$/);
      if (roomMatch) {
        let decodedRoomId = "";
        try {
          decodedRoomId = decodeURIComponent(roomMatch[1]);
        } catch {
          return jsonResp({ error: "Room not found" }, 404, startedAt);
        }
        const subRoute = roomMatch[2] || "";

        if (!isValidRoomId(decodedRoomId)) {
          return jsonResp({ error: "Room not found" }, 404, startedAt);
        }

        const stub = env.ROOM_HUB.getByName(decodedRoomId);

        if (subRoute === "" && method === "GET") {
          const rec = await stub.getRoomState();
          if (!rec) return jsonResp({ error: "Room not found" }, 404, startedAt);
          return jsonResp(sanitizeRoom(rec), 200, startedAt);
        }

        if ((subRoute === "ws" || subRoute === "stream") && method === "GET") {
          const rec = await stub.getRoomState();
          if (!rec) return jsonResp({ error: "Room not found" }, 404, startedAt);
          return stub.fetch(request);
        }

        if (subRoute === "ops" && method === "POST") {
          let body: {
            ops?: ProjectOp[];
            token?: string;
            actor?: string;
            agentName?: string;
            summary?: string;
          };
          try {
            body = (await request.json()) as typeof body;
          } catch {
            return jsonResp({ error: "Invalid JSON body" }, 400, startedAt);
          }

          const supplied = extractToken(request, url, body?.token);
          const rawOps = Array.isArray(body?.ops) ? body.ops : [];
          const ops = rawOps
            .slice(0, 100)
            .filter(
              (op): op is ProjectOp =>
                Boolean(op) && typeof op === "object" && !Array.isArray(op) && typeof (op as { type?: unknown }).type === "string",
            );
          const actor: AgentRole =
            body.actor && VALID_ACTORS.has(body.actor as AgentRole)
              ? (body.actor as AgentRole)
              : "human";
          const res = await stub.authorizedOps(
            supplied,
            ops,
            actor,
            String(body.agentName || "Studio").slice(0, 28),
            typeof body.summary === "string" ? body.summary.slice(0, 120) : undefined,
          );
          if (res.status !== 200 || !res.record) {
            return jsonResp({ error: res.error || "Request failed" }, res.status, startedAt);
          }
          return jsonResp(sanitizeRoom(res.record), 200, startedAt);
        }

        if (subRoute === "command" && method === "POST") {
          let body: { prompt?: string; token?: string };
          try {
            body = (await request.json()) as typeof body;
          } catch {
            return jsonResp({ error: "Invalid JSON body" }, 400, startedAt);
          }

          const supplied = extractToken(request, url, body?.token);
          const prompt = String(body?.prompt ?? "").trim().slice(0, 500);
          if (!prompt) {
            return jsonResp({ error: "Prompt is required" }, 400, startedAt);
          }

          const res = await stub.authorizedCommand(supplied, prompt);
          if (res.status !== 200 || !res.record) {
            return jsonResp({ error: res.error || "Request failed" }, res.status, startedAt);
          }
          return jsonResp(
            {
              ...sanitizeRoom(res.record),
              reply: res.reply,
              crewStepsAdded: res.crewStepsAdded,
            },
            200,
            startedAt,
          );
        }

        if (subRoute === "cursor" && method === "POST") {
          let body: { token?: string; cursor?: AgentCursor };
          try {
            body = (await request.json()) as typeof body;
          } catch {
            return jsonResp({ error: "Invalid JSON body" }, 400, startedAt);
          }

          const supplied = extractToken(request, url, body?.token);
          if (!body?.cursor?.id || !Number.isFinite(body.cursor.timeSec)) {
            return jsonResp({ error: "Missing valid cursor payload" }, 400, startedAt);
          }

          const res = await stub.authorizedCursor(supplied, body.cursor);
          if (res.status !== 200) {
            return jsonResp({ error: res.error || "Request failed" }, res.status, startedAt);
          }
          return jsonResp({ revision: res.revision, ok: true }, 200, startedAt);
        }

        if (subRoute === "export" && method === "POST") {
          const body = (await request.json().catch(() => ({}))) as {
            format?: string;
            sequenceId?: string;
          };
          const rawFmt = (body.format ?? "fcpxml") as ExportFormat;
          if (!VALID_EXPORT_FORMATS.has(rawFmt)) {
            return jsonResp({ error: `Unsupported export format: ${String(body.format)}` }, 400, startedAt);
          }

          const res = await stub.exportFormatted(
            rawFmt,
            typeof body.sequenceId === "string" ? body.sequenceId : undefined,
          );
          if (res.status !== 200 || res.content === undefined) {
            return jsonResp({ error: res.error || "Room not found" }, 404, startedAt);
          }
          const headers = attachProofHeaders(
            new Headers({
              "Content-Type": `${res.mime}; charset=utf-8`,
              "Content-Disposition": `attachment; filename="${res.filename}"`,
              "X-Takebay-SHA256": res.hash || "",
            }),
            startedAt,
          );
          return new Response(res.content, { status: 200, headers });
        }

        return jsonResp({ error: "Not found" }, 404, startedAt);
      }

      // Streamable HTTP MCP 2025-03-26 endpoint
      if (pathname === "/api/mcp") {
        const roomId = url.searchParams.get("room") || request.headers.get("x-room-id") || null;
        const token = extractToken(request, url);
        const agentName = request.headers.get("x-agent-name") || url.searchParams.get("agent") || "External Agent";
        const rawRole = request.headers.get("x-agent-role") || "external";
        const agentRole = (VALID_MCP_ROLES.has(rawRole) ? rawRole : "external") as
          | "director"
          | "logger"
          | "editor"
          | "captioner"
          | "assistant"
          | "external";

        if (method === "GET") {
          return jsonResp(
            {
              server: "takebay",
              protocol: "MCP 2025-03-26 Streamable HTTP",
              version: "1.1.0",
              storage: "cloudflare-do-sqlite",
              compute: "cloudflare-worker-do",
              toolsCount: MCP_TOOLS.length,
              roomId,
              endpoint: "/api/mcp?room=<roomId>&token=<writeToken>",
              tools: MCP_TOOLS.map((t) => ({ name: t.name, group: t.group, description: t.description })),
            },
            200,
            startedAt,
            { "Cache-Control": "public, max-age=60" },
          );
        }

        if (method === "DELETE") {
          return jsonResp({ closed: true }, 200, startedAt);
        }

        if (method === "POST") {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            return jsonResp(
              { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON payload" } },
              400,
              startedAt,
            );
          }

          const store = makeStoreAdapter(env);
          const ctx = { roomId, token, agentName, agentRole };

          if (Array.isArray(body)) {
            if (body.length > 20) {
              return jsonResp(
                { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch limit exceeded (max 20)" } },
                400,
                startedAt,
              );
            }
            const results = await Promise.all(
              body.map((item) => {
                if (!item || typeof item !== "object" || typeof (item as JsonRpcRequest).method !== "string") {
                  return Promise.resolve({
                    jsonrpc: "2.0" as const,
                    id: null,
                    error: { code: -32600, message: "Missing JSON-RPC method" },
                  });
                }
                return handleMcpRequestWithStore(item as JsonRpcRequest, ctx, store);
              }),
            );
            return jsonResp(results, 200, startedAt, roomId ? { "X-Takebay-Room": roomId } : undefined);
          }

          const rpc = body as JsonRpcRequest;
          if (!rpc || typeof rpc !== "object" || typeof rpc.method !== "string") {
            return jsonResp(
              { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Missing JSON-RPC method" } },
              400,
              startedAt,
            );
          }

          const response = await handleMcpRequestWithStore(rpc, ctx, store);
          return jsonResp(response, 200, startedAt, roomId ? { "X-Takebay-Room": roomId } : undefined);
        }

        return jsonResp({ error: "Method not allowed" }, 405, startedAt);
      }

      return jsonResp({ error: "Not found" }, 404, startedAt);
    } catch (err) {
      return jsonResp(
        {
          error: err instanceof Error ? err.message : "Worker internal error",
        },
        500,
        startedAt,
      );
    }
  },
};

export default worker;
