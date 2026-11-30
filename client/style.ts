import type { PluginTheme } from "@getpaseo/plugin";
import type { TextStyle, ViewStyle } from "react-native";

// The look, from the person's own Paseo theme only, so it reads in every theme Paseo ships.
export function houseStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  return {
    screen: { flex: 1, backgroundColor: c.surface0 } as ViewStyle,
    body: { padding: compact ? 12 : 20, gap: compact ? 10 : 14 } as ViewStyle,
    text: { color: c.foreground, fontSize: 14 } as TextStyle,
    muted: { color: c.foregroundMuted, fontSize: 13 } as TextStyle,
    small: { color: c.foregroundMuted, fontSize: 12 } as TextStyle,
    warn: { color: c.statusWarning, fontSize: 13 } as TextStyle,
    card: { backgroundColor: c.surface1, borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: compact ? 10 : 12, gap: 6 } as ViewStyle,
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 } as ViewStyle,
    colors: c,
  };
}
export type HouseStyles = ReturnType<typeof houseStyles>;
