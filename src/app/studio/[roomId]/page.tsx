"use client";

import React, { use } from "react";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

export default function StudioRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = use(params);
  return <StudioWorkspace initialRoomId={roomId} />;
}
