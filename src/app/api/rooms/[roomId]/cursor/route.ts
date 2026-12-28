import { NextRequest, NextResponse } from "next/server";
import { getRoom, mutateRoom, verifyWriteToken } from "@/lib/server/store";
import { AgentCursor } from "@/lib/engine/types";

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
  const body = (await req.json().catch(() => ({}))) as { token?: string; cursor?: AgentCursor };
  const supplied = req.headers.get("x-write-token") || body.token;
  if (!verifyWriteToken(room.writeToken, supplied)) {
    return NextResponse.json({ error: "Invalid write token" }, { status: 401 });
  }
  if (!body.cursor?.id) {
    return NextResponse.json({ error: "Missing cursor payload" }, { status: 400 });
  }
  const updated = await mutateRoom(
    roomId,
    [{ type: "move_cursor", cursor: { ...body.cursor, updatedAt: Date.now() } }],
    body.cursor.role,
    body.cursor.label,
    "Cursor moved",
  );
  return NextResponse.json({ revision: updated.revision, ok: true });
}
