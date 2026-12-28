import { NextRequest } from "next/server";
import { getRoom, getRoomRevision, roomEvents, sanitizeRoom, storageMode } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await context.params;
  const initial = await getRoom(roomId);
  if (!initial) {
    return new Response(JSON.stringify({ error: "Room not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let lastRev = initial.revision;
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      send("sync", sanitizeRoom(initial));

      const pushLatest = async () => {
        if (closed) return;
        try {
          const rev = await getRoomRevision(roomId);
          if (rev !== null && rev > lastRev) {
            const fresh = await getRoom(roomId);
            if (fresh) {
              lastRev = fresh.revision;
              send("update", sanitizeRoom(fresh));
            }
          }
        } catch {
          // Transient poll errors ignored; client retries on reconnect
        }
      };

      const onLocal = () => {
        void pushLatest();
      };
      roomEvents.on(`room:${roomId}`, onLocal);

      const pollInterval =
        storageMode() === "neon-postgres"
          ? setInterval(() => {
              void pushLatest();
            }, 400)
          : null;

      const heartbeat = setInterval(() => {
        send("ping", { t: Date.now(), rev: lastRev });
      }, 15000);

      // Graceful close before serverless maxDuration so EventSource reconnects cleanly
      const maxTimer = setTimeout(() => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      }, 52000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        roomEvents.off(`room:${roomId}`, onLocal);
        if (pollInterval) clearInterval(pollInterval);
        clearInterval(heartbeat);
        clearTimeout(maxTimer);
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
