// 68-1: tab + filter index for the profile settings modal. ProfilePanel
// accumulated ~16 sections in one scroll; this maps each section to a tab
// and to searchable keywords. Pure so it can be tested without a DOM.

export type SettingsTab =
  | "account"
  | "appearance"
  | "chat"
  | "notifications"
  | "media";

export const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "account", label: "account" },
  { id: "appearance", label: "appearance" },
  { id: "chat", label: "chat" },
  { id: "notifications", label: "notifications" },
  { id: "media", label: "media" },
];

export type SectionId =
  | "identity"
  | "email"
  | "recovery"
  | "security"
  | "serveridentity"
  | "passkeys"
  | "pins"
  | "about"
  | "appearance"
  | "flair"
  | "seasonal"
  | "chat"
  | "roster"
  | "shortcuts"
  | "parking"
  | "notifications"
  | "away"
  | "voice"
  | "storage"
  | "giphy"
  | "linkpreviews";

export interface SectionMeta {
  id: SectionId;
  tab: SettingsTab;
  title: string;
  // What a user might type to find a setting living in this section. The
  // filter matches whole sections, so each section lists its individual
  // settings here.
  keywords: string[];
}

export const SETTINGS_SECTIONS: SectionMeta[] = [
  {
    id: "identity",
    tab: "account",
    title: "identity",
    keywords: ["username", "display name", "email", "role", "session", "persona", "camera off"],
  },
  {
    id: "email",
    tab: "account",
    title: "change email",
    keywords: ["email", "address", "verification"],
  },
  {
    id: "recovery",
    tab: "account",
    title: "recovery code",
    keywords: ["recovery", "phrase", "rotate", "words", "backup"],
  },
  {
    id: "security",
    tab: "account",
    title: "account security",
    keywords: [
      "password",
      "two-factor",
      "totp",
      "authenticator",
      "encryption phrase",
    ],
  },
  {
    id: "serveridentity",
    tab: "account",
    title: "server identity",
    keywords: [
      "server",
      "identity",
      "fingerprint",
      "pin",
      "sealed",
      "mitm",
      "man in the middle",
      "certificate",
    ],
  },
  {
    id: "passkeys",
    tab: "account",
    title: "passkeys",
    keywords: ["passkey", "webauthn", "security key", "fingerprint"],
  },
  {
    id: "pins",
    tab: "account",
    title: "verified identities",
    keywords: [
      "pins",
      "verified",
      "safety number",
      "trust",
      "backup",
      "recognised",
    ],
  },
  {
    id: "about",
    tab: "account",
    title: "about",
    // 116-2: and the way back to the what's-new note.
    keywords: ["version", "changelog", "build", "what's new", "whats new", "news", "update"],
  },
  {
    id: "appearance",
    tab: "appearance",
    title: "appearance",
    keywords: [
      "theme", "font", "text size", "scale", "dark", "light", "scrollbar",
      "monospace", "ligatures", "hack", "jetbrains", "fira", "cascadia",
      // 93-1: what someone hunting for the layout-width pref would type.
      "width", "full width", "wide", "fullscreen", "layout", "column",
      "margins", "ultrawide",
      // 132-2: the two-column friends list.
      "friends", "two columns", "columns",
      // 151-13b: the compact title bar of the Windows app.
      "title bar", "titlebar", "window", "compact",
      // 157-1: The blink setting of the live dot of a voice room.
      "live", "blink", "blinking", "live dot", "voice",
    ],
  },
  {
    id: "flair",
    tab: "appearance",
    title: "flair",
    keywords: [
      // 115-1: what someone hunting for the animated mode would type --
      // the name, the effects, and the words for wanting them off.
      "flair", "animation", "animated", "animations", "motion", "fancy",
      "flame", "fire", "hot", "busy", "burst", "wave", "frame", "frames",
      "avatar frame", "banner", "drift", "reduced motion", "alive",
    ],
  },
  {
    id: "seasonal",
    tab: "appearance",
    title: "seasonal",
    keywords: [
      // 129-1: the seasons, the words ghost and pumpkin, and the words for
      // a person who wants the header empty again.
      "seasonal", "season", "halloween", "christmas", "ghost", "pumpkin",
      "holiday", "holidays", "decoration", "decorations", "spooky",
      // 129-4: the winter keywords.
      "winter", "snow", "snowflake", "snowman", "xmas", "advent",
      // 129-9: the words for the scene and for the other seasons.
      "scene", "animation", "fireworks", "new year", "spring", "summer", "harvest", "autumn",
    ],
  },
  {
    id: "chat",
    tab: "chat",
    title: "chat",
    keywords: [
      "timestamps",
      "compact",
      "sidebar width",
      "name colors",
      "user colors",
      "composer",
      "emoticons",
      "emoji",
      "typing",
      "shorten links",
      "nano markdown",
      "bold",
      "italic",
      "inline code",
      "quote",
      "blockquote",
      // 113-3: what someone hunting for the day-marks switch would type.
      "date",
      "day",
      "days",
      "day marks",
      "divider",
      "yesterday",
    ],
  },
  {
    id: "roster",
    tab: "chat",
    title: "channel list",
    keywords: [
      "grouping",
      "groups",
      "channels",
      "short name",
      "channel names",
      // 114-2: what someone hunting for the roster's order would type.
      "sort",
      "order",
      "sort channels",
      "channel order",
      "activity",
      "recent",
      "reorder",
      "rearrange",
      // 134-1: chaos mode.
      "chaos",
      "chaos mode",
    ],
  },
  {
    id: "shortcuts",
    tab: "chat",
    title: "keyboard shortcuts",
    keywords: [
      "keyboard",
      "shortcuts",
      "keys",
      "hotkeys",
      "keybindings",
      "cheat sheet",
    ],
  },
  {
    id: "parking",
    tab: "chat",
    title: "parking lot",
    keywords: [
      "parking",
      "lot",
      "scratchpad",
      // 53-4/53-5: what someone reaching for this actually calls it.
      "boss key",
      "f9",
      "hide",
      "blur",
      "privacy",
      "shoulder",
    ],
  },
  {
    id: "notifications",
    tab: "notifications",
    title: "notifications",
    keywords: [
      "sound",
      "volume",
      "mute",
      "silence",
      "badges",
      "rules",
      "alerts",
      "push",
    ],
  },
  {
    id: "away",
    tab: "notifications",
    title: "away detection",
    keywords: ["idle", "away", "presence", "machine"],
  },
  {
    id: "voice",
    tab: "media",
    title: "voice & video",
    keywords: ["microphone", "mic", "camera", "devices", "call", "speaker", "pop-out", "popout", "above", "on top", "window"],
  },
  {
    id: "storage",
    tab: "media",
    title: "storage",
    keywords: ["cache", "images", "clear"],
  },
  {
    id: "giphy",
    tab: "media",
    title: "giphy",
    keywords: ["gif", "giphy"],
  },
  {
    id: "linkpreviews",
    tab: "media",
    title: "link previews",
    keywords: ["link previews", "cards", "domains", "embeds", "unfurl"],
  },
];

export const SECTION_TAB: Record<SectionId, SettingsTab> = Object.fromEntries(
  SETTINGS_SECTIONS.map((s) => [s.id, s.tab])
) as Record<SectionId, SettingsTab>;

const HAYSTACKS: [SectionId, string][] = SETTINGS_SECTIONS.map((s) => [
  s.id,
  [s.title, ...s.keywords].join(" ").toLowerCase(),
]);

// Empty or whitespace-only query returns null ("not filtering"), mirroring
// filterRoster's cheap sentinel. Otherwise every whitespace-separated term
// must be a substring of the section's title+keywords haystack.
export function matchSections(query: string): Set<SectionId> | null {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return null;
  const hits = new Set<SectionId>();
  for (const [id, hay] of HAYSTACKS) {
    if (terms.every((t) => hay.includes(t))) hits.add(id);
  }
  return hits;
}
