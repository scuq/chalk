// 30-5 badge icons. They live here, not in Sidebar.tsx, so the hover card
// can import them without a cycle (131-3). Tiny inline SVGs in currentColor
// so they inherit the theme (the emoji variants 🔇/🎥 fight the green-on-black
// palette). Stroke style, 12px box.

export function MicOffIcon() {
  return (
    <svg
      class="chalk-voice-badge chalk-voice-badge--muted"
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      aria-label="muted"
      role="img"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="21" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

export function CamIcon() {
  return (
    <svg
      class="chalk-voice-badge chalk-voice-badge--cam"
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-label="camera on"
      role="img"
    >
      <rect x="2" y="6" width="13" height="12" rx="2" />
      <path d="M15 10l7-4v12l-7-4z" />
    </svg>
  );
}

// 131-1: deafened. Headphones with a stroke through them.
export function DeafIcon() {
  return (
    <svg
      class="chalk-voice-badge chalk-voice-badge--deaf"
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-label="deafened"
      role="img"
    >
      <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <rect x="3" y="14" width="4" height="6" rx="1" />
      <rect x="17" y="14" width="4" height="6" rx="1" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

export function ScreenIcon() {
  return (
    <svg
      class="chalk-voice-badge chalk-voice-badge--screen"
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-label="sharing screen"
      role="img"
    >
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

// 133-17: audio only. A filled silhouette of an anonymous agent: a fedora
// with a hat band and a wide brim, a face with dark glasses, and a coat with
// lapels. The call tile of a person without video shows it.
export function AudioOnlyIcon() {
  return (
    <svg
      class="chalk-voice-audio-only-icon"
      viewBox="0 0 128 128"
      fill="currentColor"
      fill-rule="evenodd"
      aria-label="audio only"
      role="img"
    >
      <path d="M32 43 L40 17 Q43 11 50 15 L64 21 L78 15 Q85 11 88 17 L96 43Z M36 32 L34 38 Q64 43 94 38 L92 32 Q64 37 36 32Z" />
      <path d="M13 44 Q64 50 115 44 Q122 48 115 53 Q64 66 13 53 Q6 48 13 44Z" />
      <path d="M33 59 Q64 65 95 59 L91 78 Q86 91 64 98 Q42 91 37 78Z M39 65 L59 67 L57 76 L44 74Z M69 67 L89 65 L84 74 L71 76Z" />
      <path d="M10 114 L15 103 L35 85 L64 107 L93 85 L113 103 L118 114Z M35 93 L48 109 L55 109Z M93 93 L80 109 L73 109Z" />
    </svg>
  );
}
