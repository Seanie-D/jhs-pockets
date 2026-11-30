export function readGuestBoard(opts: { share: string; state: string }): {
  open: boolean; houses: string[]; threads: unknown[]; cards: unknown[]; changedKeys: string[];
  lately: { release: string; date: string; lines: string[] }[];
};
