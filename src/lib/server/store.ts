import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { AgentRole, ProjectOp, TakebayProject } from "../engine/types";
import { applyProjectOps } from "../engine/ops";
import { createBlankProject, createStarterProject } from "../engine/sample-project";

export interface RoomEvent {
  id: number;
  roomId: string;
  revision: number;
  actor: AgentRole;
  agentName: string;
  summary: string;
  createdAt: number;
}

export interface RoomRecord {
  roomId: string;
  writeToken: string;
  revision: number;
  project: TakebayProject;
  updatedAt: number;
}

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,48}$/;
const DATA_DIR = path.join(process.cwd(), ".data", "rooms");

const globalEmitterKey = "__takebay_room_emitter__";
const g = globalThis as unknown as Record<string, EventEmitter | undefined>;
if (!g[globalEmitterKey]) {
  const em = new EventEmitter();
  em.setMaxListeners(200);
  g[globalEmitterKey] = em;
}
export const roomEvents = g[globalEmitterKey]!;

function getDatabaseUrl(): string | null {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
}

export function isValidRoomId(roomId: string): boolean {
  return ROOM_ID_RE.test(roomId);
}

export function generateRoomId(): string {
  return `tb_${crypto.randomBytes(6).toString("hex")}`;
}

export function generateWriteToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

export function verifyWriteToken(expected: string, supplied?: string | null): boolean {
  if (!supplied || !expected) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

let schemaReady = false;
async function ensureSchema() {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl || schemaReady) return;
  const sql = neon(dbUrl);
  await sql`
    CREATE TABLE IF NOT EXISTS takebay_rooms (
      room_id TEXT PRIMARY KEY,
      write_token TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      project_json JSONB NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS takebay_events (
      id SERIAL PRIMARY KEY,
      room_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      actor TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )
  `;
  schemaReady = true;
}

function filePathForRoom(roomId: string): string {
  if (!isValidRoomId(roomId)) throw new Error("Invalid room ID format");
  return path.join(DATA_DIR, `${roomId}.json`);
}

function readLocalRoom(roomId: string): RoomRecord | null {
  const fp = filePathForRoom(roomId);
  if (!existsSync(fp)) return null;
  try {
    return JSON.parse(readFileSync(fp, "utf8")) as RoomRecord;
  } catch {
    return null;
  }
}

function writeLocalRoom(rec: RoomRecord): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const fp = filePathForRoom(rec.roomId);
  writeFileSync(fp, JSON.stringify(rec), "utf8");
}

export function storageMode(): "neon-postgres" | "local-fs" {
  return getDatabaseUrl() ? "neon-postgres" : "local-fs";
}

function parseProjectJson(val: unknown): TakebayProject {
  if (typeof val === "string") return JSON.parse(val) as TakebayProject;
  return val as TakebayProject;
}

export async function createRoom(options?: {
  roomId?: string;
  mode?: "starter" | "blank" | "clipper";
  name?: string;
}): Promise<RoomRecord> {
  const roomId = options?.roomId && isValidRoomId(options.roomId) ? options.roomId : generateRoomId();
  const writeToken = generateWriteToken();
  const mode = options?.mode ?? "starter";
  const project =
    mode === "blank"
      ? createBlankProject(roomId, options?.name || "Untitled Cut")
      : createStarterProject(roomId, options?.name || (mode === "clipper" ? "Clipper Session" : "Launch Cut · Episode 12"));

  const now = Date.now();
  const record: RoomRecord = {
    roomId,
    writeToken,
    revision: project.revision,
    project,
    updatedAt: now,
  };

  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    await ensureSchema();
    const sql = neon(dbUrl);
    await sql`
      INSERT INTO takebay_rooms (room_id, write_token, revision, project_json, updated_at)
      VALUES (${roomId}, ${writeToken}, ${record.revision}, ${JSON.stringify(project)}::jsonb, ${now})
      ON CONFLICT (room_id) DO NOTHING
    `;
    const rows = await sql`SELECT room_id, write_token, revision, project_json, updated_at FROM takebay_rooms WHERE room_id = ${roomId} LIMIT 1`;
    if (rows[0]) {
      return {
        roomId: String(rows[0].room_id),
        writeToken: String(rows[0].write_token),
        revision: Number(rows[0].revision),
        project: parseProjectJson(rows[0].project_json),
        updatedAt: Number(rows[0].updated_at),
      };
    }
  }

  writeLocalRoom(record);
  roomEvents.emit(`room:${roomId}`, { revision: record.revision, updatedAt: now });
  return record;
}

export async function getRoom(roomId: string): Promise<RoomRecord | null> {
  if (!isValidRoomId(roomId)) return null;
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    await ensureSchema();
    const sql = neon(dbUrl);
    const rows = await sql`
      SELECT room_id, write_token, revision, project_json, updated_at
      FROM takebay_rooms
      WHERE room_id = ${roomId}
      LIMIT 1
    `;
    if (!rows[0]) return null;
    return {
      roomId: String(rows[0].room_id),
      writeToken: String(rows[0].write_token),
      revision: Number(rows[0].revision),
      project: parseProjectJson(rows[0].project_json),
      updatedAt: Number(rows[0].updated_at),
    };
  }
  return readLocalRoom(roomId);
}

export async function getRoomRevision(roomId: string): Promise<number | null> {
  if (!isValidRoomId(roomId)) return null;
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    await ensureSchema();
    const sql = neon(dbUrl);
    const rows = await sql`SELECT revision FROM takebay_rooms WHERE room_id = ${roomId} LIMIT 1`;
    return rows[0] ? Number(rows[0].revision) : null;
  }
  const local = readLocalRoom(roomId);
  return local ? local.revision : null;
}

export async function mutateRoom(
  roomId: string,
  ops: ProjectOp[],
  actor: AgentRole,
  agentName: string,
  summary?: string,
): Promise<RoomRecord> {
  const existing = await getRoom(roomId);
  if (!existing) {
    throw new Error(`Room "${roomId}" not found`);
  }
  const nextProject = applyProjectOps(existing.project, ops, actor, agentName);
  const now = Date.now();
  const updated: RoomRecord = {
    roomId: existing.roomId,
    writeToken: existing.writeToken,
    revision: nextProject.revision,
    project: nextProject,
    updatedAt: now,
  };

  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    await ensureSchema();
    const sql = neon(dbUrl);
    await sql`
      UPDATE takebay_rooms
      SET revision = ${updated.revision},
          project_json = ${JSON.stringify(nextProject)}::jsonb,
          updated_at = ${now}
      WHERE room_id = ${roomId}
    `;
    await sql`
      INSERT INTO takebay_events (room_id, revision, actor, agent_name, summary, created_at)
      VALUES (${roomId}, ${updated.revision}, ${actor}, ${agentName}, ${summary ?? `${ops.length} op(s)`}, ${now})
    `;
  } else {
    writeLocalRoom(updated);
  }

  roomEvents.emit(`room:${roomId}`, { revision: updated.revision, updatedAt: now, actor, agentName, summary });
  return updated;
}

export function sanitizeRoom(rec: RoomRecord) {
  return {
    roomId: rec.roomId,
    revision: rec.revision,
    project: rec.project,
    updatedAt: rec.updatedAt,
    storage: storageMode(),
  };
}
