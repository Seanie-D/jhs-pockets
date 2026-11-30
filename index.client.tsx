import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { SettingsScreen } from "./client/settings";
import { JhsPocketsScreen } from "./client/view";

// JHS Pockets for a guest: one screen, reached from a sidebar row (its label is the registered title) and the Command
// Center, and one setting, where the Pockets Hub share opens on this computer.

function SidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return <SidebarRow icon="Network" active={currentScreen?.screenId === "board"} onPress={() => openScreen({ screenId: "board" })} />;
}

export default function contribute(client: PluginClientContext) {
  const removers = [
    client.addScreen({ id: "board", title: "JHS Pockets", Component: JhsPocketsScreen }),
    client.addSidebarHeaderItem({ id: "board", title: "JHS Pockets", Component: SidebarItem }),
    client.addCommandCenterItem({ id: "open-board", title: "Open JHS Pockets", icon: "Network", context: "global", onSelect({ openScreen }) { openScreen({ screenId: "board" }); } }),
    client.addSettingsScreen({ id: "hub", title: "JHS Pockets", icon: "Network", Component: SettingsScreen }),
  ];
  return () => { for (const r of removers) r(); };
}
