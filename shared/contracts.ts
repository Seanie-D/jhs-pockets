import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Where the Pockets Hub share opens on this computer. Empty until set: the install prompt fills it in, so this code
 *  names no place of its own. */
export const hubSettings = defineSettings({
  id: "hub",
  scope: "host",
  version: 1,
  schema: z.object({ share: z.string().default("") }),
});

const Lately = z.object({ release: z.string(), date: z.string(), lines: z.array(z.string()) });

/** The whole board, read only: notes whose signatures check, by thread; each house's card; what changed lately; the
 *  houses whose key changed since this computer first saw it. */
export const boardRpc = defineRpc({
  name: "jhs-pockets.board",
  input: z.object({}),
  output: z.object({
    open: z.boolean(), share: z.string(), houses: z.array(z.string()), threads: z.array(z.any()), cards: z.array(z.any()),
    changedKeys: z.array(z.string()), lately: z.array(Lately), error: z.string().optional(),
  }),
});
