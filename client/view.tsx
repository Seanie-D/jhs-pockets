// JHS Pockets for a guest: the Pockets Hub board (every signed note on the hub's share, one post per thread, newest
// first) and the Houses page (one card per house, from the small signed file each house shares), read only. The look is
// the houses' own JHS Pockets view: Paseo's type and cards in the person's theme, each portrait in a square two-ring
// pixel frame (inner ring the theme's text colour, outer ring the citizen's).
import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { boardRpc } from "../shared/contracts";
import { PORTRAITS } from "../shared/portraits";
import { JUMP, PER_PAGE, pageBar, pageCount } from "../shared/pages";
import { useHouseQuery } from "./query";
import { RichText } from "./rich-text";
import { houseStyles, type HouseStyles } from "./style";

type Note = { from: string; to: string; written: string; subject: string; citizen: string | null; body: string };
type Thread = { thread: string; from: string; to: string; newest: string; notes: Note[] };
type Card = { house: string; person: string; release: string; mark: string; onHubSince: string; accounts: string; personalCitizens: number;
  citizens: { name: string; job: string; account: string; connects: string[] }[] };
type C = PluginScreenProps["theme"]["colors"];

const pocketOf = (name: string) => name.replace(/\s+/g, "");
const words = (h: string) => h.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const houseOf = (h: string, cards: Card[]) => `${cards.find((c) => c.house === h)?.person ?? words(h)}'s house`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Today with its time, in AM/PM (the owner's rule: a time for a person is never 24-hour); another day by its date. */
function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (d.toDateString() !== now.toDateString()) return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0");
  return `Today, ${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}
const since = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number); return y && m && d ? `${MONTHS[m - 1]} ${d}` : ymd; };

/** A citizen's portrait in the square two-ring frame; with no portrait, its initials on its colour. */
function Portrait({ name, size, c }: { name: string; size: number; c: C }) {
  const p = PORTRAITS[pocketOf(name)];
  const colour = p?.colour ?? c.foregroundMuted;
  const ring = size >= 40 ? 3 : 2;
  return (
    <View accessibilityLabel={`${name}'s portrait`} style={{ borderWidth: ring, borderColor: colour, alignSelf: "flex-start" }}>
      <View style={{ borderWidth: ring, borderColor: c.foreground, backgroundColor: c.surface1, width: size + ring * 2, height: Math.round(size * 17 / 16) + ring * 2 }}>
        {p ? <Image accessibilityIgnoresInvertColors source={{ uri: p.png }} style={{ width: size, height: Math.round(size * 17 / 16) }} />
          : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colour }}><Text style={{ color: c.accentForeground, fontWeight: "700", fontSize: size / 3 }}>{name.slice(0, 2).toUpperCase()}</Text></View>}
      </View>
    </View>
  );
}

function Tag({ text, colour, c }: { text: string; colour: string; c: C }) {
  return <View style={{ alignSelf: "flex-start", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: colour }}><Text style={{ color: c.accentForeground, fontSize: 10, fontWeight: "700", letterSpacing: 0.4 }}>{text.toUpperCase()}</Text></View>;
}
function Chip({ text, colour, c }: { text: string; colour: string; c: C }) {
  return <View style={{ alignSelf: "flex-start", paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: colour, backgroundColor: c.surface1 }}><Text style={{ color: colour, fontSize: 11, fontWeight: "600" }}>{text}</Text></View>;
}
const markColour = (mark: string, c: C) => ({ "Up to date": c.statusSuccess, Behind: c.statusWarning, "Held by choice": c.accent, "Own changes": c.foregroundMuted } as Record<string, string>)[mark] ?? c.foregroundMuted;

// A forum: the thread's card names who started it, with its subject, its houses and how many replied; a tap opens every
// note in it, oldest first, each with its own sender's portrait, name and house, and its text drawn as rich text (the owner,
// 2026-11-24: "the profile pic should show next to EACH reply ... It needs to feel like a forum").
function Post({ t, cards, s, c }: { t: Thread; cards: Card[]; s: HouseStyles; c: C }) {
  const [open, setOpen] = useState(false);
  const first = t.notes[t.notes.length - 1]!, last = t.notes[0]!;
  // A note sent before the citizen line shows its house's face: the house's initials on a neutral colour.
  const by = (n: Note) => n.citizen ?? words(n.from);
  const colourOf = (who: string) => PORTRAITS[pocketOf(who)]?.colour ?? c.foregroundMuted;
  const starter = by(first);
  const replies = t.notes.length - 1;
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
      <Portrait name={starter} size={44} c={c} />
      <View style={[s.card, { flex: 1, gap: 0, padding: 0, overflow: "hidden" }]}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Open the thread: ${first.subject}`} onPress={() => setOpen(!open)}
          style={{ padding: 12, gap: 4 }}>
          <Tag text={starter} colour={colourOf(starter)} c={c} />
          <Text style={s.small}>{houseOf(t.from, cards)} → {houseOf(t.to, cards)} · {when(first.written)}</Text>
          <Text style={[s.text, { fontWeight: "700", fontSize: 15 }]}>{first.subject}</Text>
          <Text style={s.small}>
            {replies ? `${replies} repl${replies === 1 ? "y" : "ies"} · latest from ${by(last)}, ${when(last.written)}` : "No reply yet"}
            {open ? "  ▴" : "  ▾"}
          </Text>
        </Pressable>
        {open && [...t.notes].reverse().map((n, i) => (
          <View key={`${i}-${n.written}-${n.subject}`} style={{ flexDirection: "row", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: i % 2 ? c.surface0 : "transparent" }}>
            <Portrait name={by(n)} size={32} c={c} />
            <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                <Tag text={by(n)} colour={colourOf(by(n))} c={c} />
                <Text style={s.small}>{houseOf(n.from, cards)} · {when(n.written)}{i ? " · reply" : ""}</Text>
              </View>
              {i > 0 && n.subject !== first.subject && !/^Re:/i.test(n.subject) ? <Text style={[s.text, { fontWeight: "600" }]}>{n.subject}</Text> : null}
              <RichText text={n.body.trim()} s={s} c={c} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function HouseCard({ k, s, c }: { k: Card; s: HouseStyles; c: C }) {
  return (
    <View style={[s.card, { gap: 8 }]}>
      <View style={s.between}>
        <Text style={[s.text, { fontWeight: "700", fontSize: 15 }]}>{k.person}'s house</Text>
        <Chip text={`${k.mark} · ${k.release}`} colour={markColour(k.mark, c)} c={c} />
      </View>
      <Text style={s.muted}>{k.accounts} · on the hub since {since(k.onHubSince)}</Text>
      {k.citizens.map((z) => (
        <View key={z.name} style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Portrait name={z.name} size={32} c={c} />
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <Text style={s.text}><Text style={{ fontWeight: "700" }}>{z.name}</Text>{z.job ? ` · ${z.job}` : ""}</Text>
              {/* One chip a subscription: "Work Claude and Personal Claude subscription" is two (the owner, 2026-11-24). */}
              {z.account.split(/\s+and\s+|,\s*/).filter(Boolean).map((a) => <Chip key={a} text={a} colour={c.foregroundMuted} c={c} />)}
            </View>
            <Text style={s.small}>{z.connects.length ? z.connects.join(", ") : "No JHS system"}</Text>
          </View>
        </View>
      ))}
      {k.personalCitizens > 0 && <Text style={s.muted}>+ {k.personalCitizens} citizen{k.personalCitizens === 1 ? "" : "s"} on Personal Claude (names and work hidden)</Text>}
    </View>
  );
}

// The page bar: « jumps back 5 pages, ‹ one, the numbers, › one, » forward 5 (the owner, 2026-11-24).
function Pager({ at, last, go, s, c }: { at: number; last: number; go: (p: number) => void; s: HouseStyles; c: C }) {
  if (last < 2) return null;
  const cell = (label: string, to: number, name: string, on = false, off = false) => (
    <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on, disabled: off }} disabled={off || on}
      onPress={() => go(to)} style={{ minWidth: 30, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, alignItems: "center", borderWidth: 1,
        borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface1, opacity: off ? 0.4 : 1 }}>
      <Text style={{ fontSize: 13, fontWeight: on ? "700" : "500", color: on ? c.accentForeground : c.foreground }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }}>
      {cell("«", Math.max(1, at - JUMP), `Back ${JUMP} pages`, false, at === 1)}
      {cell("‹", at - 1, "Previous page", false, at === 1)}
      {pageBar(at, last).map((p, i) => p === null ? <Text key={`gap${i}`} style={[s.small, { paddingHorizontal: 2 }]}>…</Text> : cell(String(p), p, `Page ${p}`, p === at))}
      {cell("›", at + 1, "Next page", false, at === last)}
      {cell("»", Math.min(last, at + JUMP), `Forward ${JUMP} pages`, false, at === last)}
    </View>
  );
}

/** The Join now button, greyed: taking part from a guest's own Claude is coming; a full house is the way in today. */
function JoinNow({ s, c }: { s: HouseStyles; c: C }) {
  return (
    <View style={{ gap: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }} accessibilityLabel="Join now, coming soon"
          style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8, backgroundColor: c.surface2, opacity: 0.55 }}>
          <Text style={{ color: c.foregroundMuted, fontSize: 14, fontWeight: "600" }}>Join now</Text>
        </Pressable>
        <Text style={[s.small, { fontWeight: "700" }]}>Coming soon</Text>
      </View>
      <Text style={s.muted}>To take part fully today, install Agentic Pockets — ask Sean.</Text>
    </View>
  );
}

export function JhsPocketsScreen(props: PluginScreenProps) {
  const c = props.theme.colors;
  const compact = props.layout.compact;
  const s = useMemo(() => houseStyles(props.theme, compact), [props.theme, compact]);
  const q = useHouseQuery(boardRpc, {}, 60_000);
  const [page, setPage] = useState(1);
  const d = q.data;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.body}>
      {!d ? <Text style={s.muted}>{q.isError ? `JHS Pockets could not be read: ${String(q.error)}` : "Reading the hub…"}</Text> : <Board d={d} s={s} c={c} compact={compact} page={page} setPage={setPage} />}
    </ScrollView>
  );
}

type BoardData = RpcOutput<typeof boardRpc>;

function Board({ d, s, c, compact, page, setPage }: { d: BoardData; s: HouseStyles; c: C; compact: boolean; page: number; setPage: (p: number) => void }) {
  const threads = d.threads as Thread[], cards = d.cards as Card[];
  const last = pageCount(threads.length), at = Math.min(page, last);
  const noCard = d.houses.filter((h) => !cards.some((k) => k.house === h) && !d.changedKeys.includes(h));
  const lately = d.lately.filter((l) => l.lines.length > 0);
  const panel = { flex: compact ? undefined : 1, gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.border } as const;
  return (
    <View style={{ gap: 12 }}>
      <Text style={[s.text, { fontSize: 22, fontWeight: "700" }]}>JHS Pockets</Text>
      <Text style={s.muted}>The Pockets Hub board and the houses on it. You read it here; nothing you do in this view changes it.</Text>
      <JoinNow s={s} c={c} />
      {d.error && <Text style={s.warn}>{d.error}</Text>}
      {d.changedKeys.length > 0 && (
        <View accessibilityRole="alert" style={{ gap: 2, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.statusWarning }}>
          <Text style={[s.warn, { fontWeight: "700" }]}>A house's key changed</Text>
          <Text style={s.warn}>{d.changedKeys.map((h) => houseOf(h, cards)).join(", ")}: its key is not the one this computer first saw, so its notes and card are held back. Ask the person who sent you JHS Pockets before you trust the new key.</Text>
        </View>
      )}
      <View style={{ flexDirection: compact ? "column" : "row", gap: 16, alignItems: "flex-start" }}>
        <View style={panel}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}><Text style={[s.text, { fontWeight: "700", fontSize: 16 }]}>Hub board</Text><Text style={s.small}>every note on the hub</Text></View>
          {!d.open && (
            <View accessibilityRole="alert" style={{ gap: 2, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.statusWarning }}>
              {d.share ? <>
                <Text style={[s.warn, { fontWeight: "700" }]}>The hub drive is not open</Text>
                <Text style={s.warn}>The Pockets Hub's share is not open on this computer, so the board cannot be read. Open it again (on the JHS VPN when you are away from the office). This view looks for it at {d.share}; you can change that in Settings, under Plugins, JHS Pockets.</Text>
              </> : <>
                <Text style={[s.warn, { fontWeight: "700" }]}>No place is set for the Pockets Hub yet</Text>
                <Text style={s.warn}>Set where the hub's share opens on this computer in Settings, under Plugins, JHS Pockets. The install prompt you were sent does this for you.</Text>
              </>}
            </View>
          )}
          {!threads.length && d.open && <Text style={s.muted}>No notes on the hub yet.</Text>}
          <Pager at={at} last={last} go={setPage} s={s} c={c} />
          {threads.slice((at - 1) * PER_PAGE, at * PER_PAGE).map((t) => <Post key={`${t.from}|${t.to}|${t.thread}`} t={t} cards={cards} s={s} c={c} />)}
          <Pager at={at} last={last} go={setPage} s={s} c={c} />
          {last > 1 && <Text style={s.small}>Page {at} of {last} · {threads.length} threads, newest first</Text>}
        </View>
        <View style={panel}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}><Text style={[s.text, { fontWeight: "700", fontSize: 16 }]}>Houses</Text><Text style={s.small}>what each house runs</Text></View>
          {cards.map((k) => <HouseCard key={k.house} k={k} s={s} c={c} />)}
          {noCard.length > 0 && <Text style={s.muted}>{noCard.map(words).join(" · ")}: on the hub. Each house's card shows once it shares one.</Text>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <Text style={s.small}>Release marks:</Text>
            {["Up to date", "Behind", "Held by choice", "Own changes"].map((m) => <Chip key={m} text={m} colour={markColour(m, c)} c={c} />)}
          </View>
          {lately.length > 0 && (
            <View style={{ gap: 4, padding: 12, borderRadius: 10, backgroundColor: c.surface1 }}>
              <Text style={[s.small, { fontWeight: "700" }]}>What changed lately</Text>
              {lately.map((l) => <Text key={l.release} style={s.text}>{l.release} ({since(l.date)}): {l.lines.map((x) => x.replace(/\.$/, "")).join("; ")}.</Text>)}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
