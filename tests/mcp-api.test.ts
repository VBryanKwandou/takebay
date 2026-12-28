import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import { handleMcpRequest, MCP_TOOLS } from "../src/lib/server/mcp-handler";
import { createRoom, getRoom } from "../src/lib/server/store";

describe("Takebay MCP JSON-RPC handler", () => {
  it("supports initialize, tools/list (32 tools), token guard, and persistent room edits", async () => {
    const roomId = `tb_test_${Date.now().toString(36)}`;
    const room = await createRoom({ roomId, mode: "starter", name: "MCP Test Room" });

    try {
      const init = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, {});
      assert.equal((init.result as { protocolVersion: string }).protocolVersion, "2025-03-26");

      const list = await handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, {});
      const tools = (list.result as { tools: unknown[] }).tools;
      assert.equal(tools.length, MCP_TOOLS.length);
      assert.equal(tools.length, 32);

      // Invalid write token must be rejected
      const denied = await handleMcpRequest(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "auto_rough_cut", arguments: {} },
        },
        { roomId: room.roomId, token: "wrong-token" },
      );
      assert.equal(denied.error?.code, -32001);

      // Authorized call succeeds and persists incremented revision
      const ok = await handleMcpRequest(
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "generate_shorts", arguments: { count: 15, aspectRatio: "9:16" } },
        },
        { roomId: room.roomId, token: room.writeToken, agentName: "Antigravity Test" },
      );
      assert.ok(!ok.error);

      const inspect = await handleMcpRequest(
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "inspect_frame", arguments: { timeSec: 2.0 } },
        },
        { roomId: room.roomId },
      );
      assert.ok(!inspect.error);

      const after = await getRoom(room.roomId);
      assert.ok(after);
      assert.ok(after!.revision > room.revision);
      assert.equal(after!.project.shorts.length, 15);
    } finally {
      try {
        rmSync(path.join(process.cwd(), ".data", "rooms", `${roomId}.json`), { force: true });
      } catch {
        // ignore cleanup
      }
    }
  });
});
