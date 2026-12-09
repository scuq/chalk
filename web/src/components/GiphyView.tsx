// att-4c: gated render of a Giphy message in the feed.
//
// The parent (MessageList) calls decideGiphyRender(body, pref) and renders
// this component only for giphy messages (mode !== "text"). GiphyView turns
// that decision into UI:
//   - image:    an <img> from the Giphy CDN. This is the ONE sanctioned
//               third-party fetch, reached only because the LOCAL viewer
//               enabled Giphy AND the host is allowlisted. The <img> sits in
//               a fixed 4:3 frame (153-4), because the message carries only
//               the URL and not the size of the GIF. On load failure the
//               frame shows an inert notice (no retry loop, no re-fetch), so
//               the row keeps its height.
//   - unset:    inert chip + an "enable" affordance that opens the consent
//               modal. Nothing is fetched.
//   - disabled: inert chip; Giphy is off for this viewer. Nothing is fetched.
//   - bad_host: the raw URL as inert, selectable text (a smuggled non-Giphy
//               link); shown plainly, never fetched.

import { useState } from "preact/hooks";
import type { GiphyRender } from "../giphy/giphy";

interface Props {
  // Never "text": MessageList renders plain body text itself for that case.
  render: Exclude<GiphyRender, { mode: "text" }>;
  onRequestEnableGiphy?: () => void;
}

export function GiphyView({ render, onRequestEnableGiphy }: Props) {
  const [failed, setFailed] = useState(false);

  if (render.mode === "image") {
    return (
      <span class="chalk-giphy" data-testid={failed ? "giphy-blocked" : "giphy-image"} data-reason={failed ? "load_failed" : undefined}>
        <span class="chalk-giphy-frame">
          {failed ? (
            <span class="chalk-giphy-blocked-text chalk-giphy-frame-notice">Giphy GIF failed to load</span>
          ) : (
            <img
              class="chalk-giphy-img"
              src={render.url}
              alt="Giphy GIF"
              loading="lazy"
              draggable={false}
              onError={() => setFailed(true)}
            />
          )}
        </span>
        <span class="chalk-giphy-tag" aria-hidden="true">via Giphy</span>
      </span>
    );
  }

  // Blocked (not an image): inert, and nothing is fetched.
  const reason = render.reason;
  return (
    <span
      class="chalk-giphy-blocked"
      data-testid="giphy-blocked"
      data-reason={reason}
    >
      <span class="chalk-giphy-blocked-icon" aria-hidden="true">▦</span>
      <span class="chalk-giphy-blocked-text">
        {reason === "unset" && "Giphy GIF — hidden until you enable Giphy"}
        {reason === "disabled" && "Giphy GIF — Giphy is off"}
        {reason === "bad_host" && render.url}
      </span>
      {reason === "unset" && onRequestEnableGiphy && (
        <button
          type="button"
          class="chalk-giphy-enable"
          onClick={onRequestEnableGiphy}
          data-testid="giphy-enable"
        >
          enable
        </button>
      )}
    </span>
  );
}
