import { NextRequest, NextResponse } from "next/server";
import { createRoom, sanitizeRoom } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      mode?: "starter" | "blank" | "clipper";
      name?: string;
      roomId?: string;
    };
    const rec = await createRoom({
      roomId: body.roomId,
      mode: body.mode === "blank" || body.mode === "clipper" ? body.mode : "starter",
      name: typeof body.name === "string" ? body.name.slice(0, 80) : undefined,
    });
    const origin = req.nextUrl.origin;
    return NextResponse.json(
      {
        ...sanitizeRoom(rec),
        writeToken: rec.writeToken,
        studioPath: `/studio/${rec.roomId}`,
        studioUrl: `${origin}/studio/${rec.roomId}#token=${rec.writeToken}`,
        mcpUrl: `${origin}/api/mcp?room=${rec.roomId}&token=${rec.writeToken}`,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create room" },
      { status: 500 },
    );
  }
}
