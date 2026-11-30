import os from "node:os";
import path from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { boardRpc, hubSettings } from "./shared/contracts";
import { readGuestBoard } from "./server/board.mjs";

/** This plugin's own folder on this computer: its key pins and its check cache. Never on the share. */
const STATE = path.join(os.homedir(), ".jhs-pockets");

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(hubSettings);
  server.handle(boardRpc, async () => {
    const s = await settings.read();
    const share = s.status === "ready" ? s.values.share.trim() : "";
    if (!share) return { open: false, share, houses: [], threads: [], cards: [], changedKeys: [], lately: [] };
    try {
      return { share, ...readGuestBoard({ share, state: STATE }) };
    } catch (e) {
      return { open: false, share, houses: [], threads: [], cards: [], changedKeys: [], lately: [], error: e instanceof Error ? e.message : String(e) };
    }
  });
  return () => {};
}
