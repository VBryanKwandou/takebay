import { NextRequest, NextResponse } from "next/server";
import { ProjectOp } from "@/lib/engine/types";
import { getRoom, mutateRoom, sanitizeRoom, verifyWriteToken } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await context.params;
  const room = await getRoom(roomId);
  if (!room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  let body: { ops?: ProjectOp[]; token?: string; actor?: string; agentName?: string; summary?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const headerToken = req.headers.get("x-write-token");
  const auth = req.headers.get("authorization");
  const bearer = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const supplied = headerToken || bearer || body.token;

  if (!verifyWriteToken(room.writeToken, supplied)) {
    return NextResponse.json({ error: "Invalid write token" }, { status: 401 });
  }

  const ops = Array.isArray(body.ops) ? body.ops : [];
  if (!ops.length) {
    return NextResponse.json(sanitizeRoom(room));
  }

  const allowedActors = ["director", "logger", "editor", "captioner", "assistant", "external", "human"];
  const actor = (body.actor && allowedActors.includes(body.actor) ? body.actor : "human") as
    | "director"
    | "logger"
    | "editor"
    | "captioner"
    | "assistant"
    | "external"
    | "human";

  const updated = await mutateRoom(roomId, ops, actor, (body.agentName || "Studio").slice(0, 28), body.summary);
  return NextResponse.json(sanitizeRoom(updated));
}
