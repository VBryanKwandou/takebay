import { NextRequest, NextResponse } from "next/server";
import { ExportFormat, runExport } from "@/lib/engine/exporters";
import { sha256Hex } from "@/lib/engine/hash";
import { getRoom } from "@/lib/server/store";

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
  const body = (await req.json().catch(() => ({}))) as { format?: ExportFormat; sequenceId?: string };
  const format: ExportFormat = body.format ?? "fcpxml";
  const out = runExport(room.project, format, body.sequenceId);
  const hash = await sha256Hex(out.content);

  return new NextResponse(out.content, {
    status: 200,
    headers: {
      "Content-Type": `${out.mime}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${out.filename}"`,
      "X-Takebay-SHA256": hash,
    },
  });
}
