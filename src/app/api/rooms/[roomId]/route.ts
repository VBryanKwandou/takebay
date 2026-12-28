import { NextRequest, NextResponse } from "next/server";
import { getRoom, sanitizeRoom } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await context.params;
  const rec = await getRoom(roomId);
  if (!rec) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }
  return NextResponse.json(sanitizeRoom(rec));
}
