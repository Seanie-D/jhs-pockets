import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { hubSettings } from "../shared/contracts";

// The one setting: where the Pockets Hub share opens on this computer. It starts empty; the install prompt fills it in.
export function SettingsScreen({ theme }: PluginSurfaceProps) {
  const c = theme.colors;
  const st = useSettings(hubSettings);
  const saved = st.status === "ready" ? st.values.share : "";
  const [share, setShare] = useState(saved);
  useEffect(() => { setShare(saved); }, [saved]);
  if (st.status !== "ready") {
    return <Text style={{ color: c.foregroundMuted, padding: 16 }}>{st.status === "loading" ? "Reading…" : `The setting could not be read: ${st.error}`}</Text>;
  }
  const unchanged = !share.trim() || share.trim() === saved;
  return (
    <View style={{ gap: 8, padding: 16 }}>
      <Text style={{ color: c.foreground, fontSize: 14, fontWeight: "600" }}>Where the Pockets Hub opens on this computer</Text>
      <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>The folder where the hub's share opens once it is connected. The install prompt fills this in.</Text>
      <TextInput accessibilityLabel="Where the Pockets Hub opens" value={share} onChangeText={setShare} autoCapitalize="none" autoCorrect={false}
        style={{ color: c.foreground, borderWidth: 1, borderColor: c.border, borderRadius: 8, padding: 8, backgroundColor: c.surface1 }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Save where the Pockets Hub opens" disabled={st.saving || unchanged}
        onPress={() => { void st.save({ share: share.trim() }, st.revision); }}
        style={{ alignSelf: "flex-start", paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8, backgroundColor: c.accent, opacity: st.saving || unchanged ? 0.5 : 1 }}>
        <Text style={{ color: c.accentForeground, fontWeight: "600" }}>{st.saving ? "Saving…" : "Save"}</Text>
      </Pressable>
      {st.saveError ? <Text style={{ color: c.statusDanger }}>{st.saveError}</Text> : null}
    </View>
  );
}
