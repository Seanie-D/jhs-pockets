// Rich text for every Markdown the house plugin draws, first made for a hub note on the group board (the owner, 2026-11-24: "it should properly show mark down and
// rich text"). The block tree comes from shared/md-parse.ts, Beautiful Pockets' parser, copied; the drawing is the house's
// own look, from the person's theme. client/markdown.tsx draws through it (the owner, 4:48 PM: "House plugin needs to be
// fixed btw to have the full parser"). Headings, paragraphs, bold, italic, strike, code, links, lists with checkboxes,
// quotes, code blocks, rules and real tables. A link opens only on the person's tap.
import { Linking, Platform, ScrollView, Text, View } from "react-native";
import type { TextStyle } from "react-native";
import { parseMarkdown, type MdBlock, type MdInline } from "../shared/md-parse";
import type { HouseStyles } from "./style";

type Colors = { foreground: string; foregroundMuted: string; accent: string; border: string; surface0: string; surface1: string; surface2: string };

const MONO = { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 12.5 };
const HEADING: Record<number, TextStyle> = {
  1: { fontSize: 19, fontWeight: "700" }, 2: { fontSize: 16.5, fontWeight: "700" }, 3: { fontSize: 15, fontWeight: "600" }, 4: { fontSize: 14, fontWeight: "600" },
};

function Inline({ spans, c, k = "i" }: { spans: MdInline[]; c: Colors; k?: string }) {
  return (
    <>
      {spans.map((sp, i) => {
        const key = `${k}${i}`;
        switch (sp.kind) {
          case "text": return <Text key={key}>{sp.text}</Text>;
          case "codeSpan": return <Text key={key} style={[MONO, { backgroundColor: c.surface2, color: c.foreground }]}>{` ${sp.text} `}</Text>;
          case "strong": return <Text key={key} style={{ fontWeight: "700" }}><Inline spans={sp.spans} c={c} k={key} /></Text>;
          case "emphasis": return <Text key={key} style={{ fontStyle: "italic" }}><Inline spans={sp.spans} c={c} k={key} /></Text>;
          case "strike": return <Text key={key} style={{ textDecorationLine: "line-through" }}><Inline spans={sp.spans} c={c} k={key} /></Text>;
          case "link": {
            const href = /^www\./.test(sp.href) ? `https://${sp.href}` : sp.href;
            const ok = /^https?:\/\//.test(href);
            return <Text key={key} accessibilityRole={ok ? "link" : undefined} style={{ color: c.accent, textDecorationLine: "underline" }}
              onPress={ok ? () => { void Linking.openURL(href); } : undefined}><Inline spans={sp.spans} c={c} k={key} /></Text>;
          }
        }
      })}
    </>
  );
}

function Block({ b, s, c, k }: { b: MdBlock; s: HouseStyles; c: Colors; k: string }) {
  const body: TextStyle = { ...(s.text as object), lineHeight: 21 };
  switch (b.kind) {
    case "heading":
      return <Text accessibilityRole="header" style={[body, HEADING[b.level], { marginTop: 4 }]}><Inline spans={b.spans} c={c} /></Text>;
    case "paragraph":
      return <Text style={body}><Inline spans={b.spans} c={c} /></Text>;
    case "list":
      return (
        <View style={{ gap: 3 }}>
          {b.items.map((it, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 6, paddingLeft: it.depth * 16 }}>
              <Text style={[body, { width: it.ordered ? 22 : 12, color: c.foregroundMuted, textAlign: "right" }]}>
                {it.checked !== undefined ? (it.checked ? "☑" : "☐") : it.ordered ? `${it.index}.` : "•"}
              </Text>
              <Text style={[body, { flex: 1 }]}><Inline spans={it.spans} c={c} /></Text>
            </View>
          ))}
        </View>
      );
    case "quote":
      return (
        <View style={{ borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: 10, gap: 4 }}>
          {b.paragraphs.map((p, i) => <Text key={i} style={[body, { color: c.foregroundMuted }]}><Inline spans={p} c={c} /></Text>)}
        </View>
      );
    case "code":
      return (
        <ScrollView horizontal style={{ backgroundColor: c.surface0, borderRadius: 8, borderWidth: 1, borderColor: c.border }} contentContainerStyle={{ padding: 10 }}>
          <Text style={[MONO, { color: c.foreground }]}>{b.code}</Text>
        </ScrollView>
      );
    case "rule":
      return <View style={{ height: 1, backgroundColor: c.border, marginVertical: 4 }} />;
    case "table": {
      const align = (i: number) => (b.align[i] === "center" ? "center" : b.align[i] === "right" ? "right" : "left") as TextStyle["textAlign"];
      const cols = b.header.length;
      const row = (cells: MdInline[][], head: boolean, ri: number) => (
        <View key={ri} style={{ flexDirection: "row", backgroundColor: head ? c.surface2 : ri % 2 ? c.surface0 : "transparent", borderTopWidth: ri === 0 && !head ? 0 : 1, borderTopColor: c.border }}>
          {Array.from({ length: cols }, (_, i) => (
            <View key={i} style={{ flex: i === 0 && cols > 2 ? 0.7 : 1, padding: 7, borderLeftWidth: i ? 1 : 0, borderLeftColor: c.border }}>
              <Text style={[s.text, { fontSize: 13, lineHeight: 18, textAlign: align(i) }, head ? { fontWeight: "700" } : null]}><Inline spans={cells[i] ?? []} c={c} /></Text>
            </View>
          ))}
        </View>
      );
      return (
        <View accessibilityLabel="table" style={{ borderWidth: 1, borderColor: c.border, borderRadius: 8, overflow: "hidden" }}>
          {row(b.header, true, -1)}
          {b.rows.map((r, i) => row(r, false, i + 1))}
        </View>
      );
    }
    case "plain":
      return <Text style={body}>{b.text}</Text>;
  }
}

/** Markdown as rich text, in the house's look: a hub note, a Reader file, a ticket, a hello page. */
export function RichText({ text, s, c = s.colors }: { text: string; s: HouseStyles; c?: Colors }) {
  const blocks = parseMarkdown(text);
  return <View style={{ gap: 8 }}>{blocks.map((b, i) => <Block key={i} b={b} s={s} c={c} k={`b${i}`} />)}</View>;
}
