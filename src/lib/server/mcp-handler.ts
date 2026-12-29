import {
  JsonRpcRequest,
  JsonRpcResponse,
  MCP_TOOLS,
  McpCallContext,
  McpToolDef,
  RoomStoreAdapter,
  handleMcpRequestWithStore,
} from "../engine/mcp-core";
import { createRoom, getRoom, isValidRoomId, mutateRoom, verifyWriteToken } from "./store";

export { MCP_TOOLS };
export type { JsonRpcRequest, JsonRpcResponse, McpCallContext, McpToolDef };

const localStoreAdapter: RoomStoreAdapter = {
  isValidRoomId,
  verifyWriteToken,
  createRoom,
  getRoom,
  mutateRoom,
};

export async function handleMcpRequest(req: JsonRpcRequest, ctx: McpCallContext): Promise<JsonRpcResponse> {
  return handleMcpRequestWithStore(req, ctx, localStoreAdapter);
}
