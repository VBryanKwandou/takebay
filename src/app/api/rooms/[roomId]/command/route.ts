import { NextRequest, NextResponse } from "next/server";
import { interpretEditCommand } from "@/lib/engine/automation";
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

  const body = (await req.json().catch(() => ({}))) as { prompt?: string; token?: string };
  const supplied = req.headers.get("x-write-token") || body.token;
  if (!verifyWriteToken(room.writeToken, supplied)) {
    return NextResponse.json({ error: "Invalid write token" }, { status: 401 });
  }

  const prompt = String(body.prompt ?? "").trim();
  if (!prompt) {
    return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
  }

  const plan = interpretEditCommand(room.project, prompt);
  const updated = await mutateRoom(roomId, plan.ops, "director", "Director", plan.summary);

  return NextResponse.json({
    ...sanitizeRoom(updated),
    reply: plan.reply,
    crewStepsAdded: plan.crewSteps.length,
  });
}
