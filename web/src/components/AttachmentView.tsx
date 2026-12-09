// chalk att-2 -- per-attachment feed renderer.
//
// Render strategy (spec S3):
//   * image kinds: paint the decrypted PREVIEW immediately (cheap, inline in
//     the ref). When the row scrolls into view (IntersectionObserver), fetch +
//     decrypt the FULL blob (cache-first) and swap it in. Click opens the full
//     image larger (a lightbox). Object URLs are minted from decrypted bytes
//     and revoked on unmount / swap.
//   * video kinds (121-1): paint the decrypted POSTER frame with a play badge
//     and the duration. Nothing is fetched until the badge is clicked -- a
//     video is up to the 20 MiB cap, too much to pull for every row that
//     scrolls past. On click the full blob is fetched + decrypted (cache-first)
//     and a <video controls> takes the poster's place, same box, playing. A
//     file the browser cannot decode says so and offers the download. In a
//     tile the click is reported upward instead (the group's lightbox plays
//     it, 121-2), since a square crop is no place to watch anything.
//   * file kinds: a row with name + size + a download control (fetch + decrypt
//     + browser "save as" with the real filename).
//   * fail-closed: if the channel key isn't held (decrypt returns null), show a
//     "locked attachment" placeholder, never raw bytes.
//
// 110-1: the expanded view moved out to Lightbox.tsx, which shows a *set*.
// In a tile grid AttachmentGroup owns the gallery and passes `onOpen`, so a
// tile only reports which image was clicked; a lone image has no group above
// it and opens its own one-image gallery, which behaves exactly as before.
//
// All crypto/transport goes through the AttachmentController; this component is
// pure rendering + object-URL lifecycle. No node test (DOM/observer heavy); the
// pipeline/controller it drives are covered by the round-trip tests.

import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mediaBoxStyle } from "../attachments/box";
import type { AttachmentController } from "../attachments/pipeline";
import { isImageRef } from "../attachments/tiles";
import {
  type AttachmentMeta,
  type AttachmentRef,
  formatDuration,
  humanSize,
} from "../attachments/types";
import { asBytes } from "../crypto/bytes";
import { Lightbox } from "./Lightbox";

interface Props {
  channelID: string;
  att: AttachmentRef;
  controller: AttachmentController;
  /** 101-1: rendered as a grid tile -- the tile's CSS crop owns the box, so
   *  the inline natural-size style must stay off. Lightbox is unchanged. */
  tile?: boolean;
  /** 110-1: a group above us owns the gallery -- report the click instead of
   *  opening a lightbox of our own. */
  onOpen?: () => void;
}

type LoadState = "loading" | "ready" | "locked";

export function AttachmentView({ channelID, att, controller, tile, onOpen }: Props) {
  // 153-2: a row seen before in this session starts with its meta, so its
  // first frame already has the final box.
  const [meta, setMeta] = useState<AttachmentMeta | null>(() => controller.peekMeta(att) ?? null);
  const [metaState, setMetaState] = useState<LoadState>(() =>
    controller.peekMeta(att) ? "ready" : "loading",
  );
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  const [fullURL, setFullURL] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // 121-1: video only. "poster" until the badge is clicked, "loading" while
  // the blob is fetched + decrypted, "playing" once the element has it,
  // "unplayable" when the browser's decoder refuses the file.
  const [videoState, setVideoState] = useState<"poster" | "loading" | "playing" | "unplayable">(
    "poster",
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Track object URLs so we always revoke exactly what we created.
  const urlsRef = useRef<string[]>([]);
  const closeLightbox = useCallback(() => setExpanded(false), []);

  const trackURL = (url: string): string => {
    urlsRef.current.push(url);
    return url;
  };

  // Decrypt meta once (drives both image + file rendering).
  useEffect(() => {
    let alive = true;
    // 153-2: a known meta needs no decrypt and no loading state.
    const known = controller.peekMeta(att);
    if (known) {
      setMeta(known);
      setMetaState("ready");
      return;
    }
    setMetaState("loading");
    void controller.decryptMeta(channelID, att).then((m) => {
      if (!alive) return;
      setMeta(m);
      setMetaState(m ? "ready" : "locked");
    });
    return () => {
      alive = false;
    };
  }, [channelID, att, controller]);

  // Image and video kinds: decrypt the inline preview immediately (no
  // network). For a video that is its poster frame.
  useEffect(() => {
    if (metaState !== "ready" || (meta?.kind !== "image" && meta?.kind !== "video")) return;
    let alive = true;
    void controller.loadPreviewBytes(channelID, att).then((bytes) => {
      if (!alive || !bytes) return;
      const url = trackURL(URL.createObjectURL(new Blob([asBytes(bytes)], { type: meta.mime })));
      setPreviewURL(url);
    });
    return () => {
      alive = false;
    };
  }, [metaState, meta, channelID, att, controller]);

  // Image kinds: when the row scrolls into view, fetch+decrypt the full image
  // and swap it in over the preview.
  useEffect(() => {
    if (metaState !== "ready" || meta?.kind !== "image") return;
    const el = containerRef.current;
    if (!el) return;
    let alive = true;
    let fetched = false;

    const fetchFull = () => {
      if (fetched) return;
      fetched = true;
      void controller.loadFullBytes(channelID, att).then((bytes) => {
        if (!alive || !bytes) return;
        const url = trackURL(URL.createObjectURL(new Blob([asBytes(bytes)], { type: meta.mime })));
        // 153-3: decode the picture before it replaces the preview, so the
        // swap shows no empty frame. A decode error still swaps.
        const probe = new Image();
        probe.src = url;
        const ready = typeof probe.decode === "function" ? probe.decode() : Promise.resolve();
        void ready
          .catch(() => undefined)
          .then(() => {
            if (alive) setFullURL(url);
          });
      });
    };

    // IntersectionObserver may be unavailable in some embedded webviews;
    // fall back to fetching eagerly so the image still upgrades.
    if (typeof IntersectionObserver === "undefined") {
      fetchFull();
      return () => {
        alive = false;
      };
    }

    // If the row is ALREADY on-screen at mount (the common case for a message
    // you just sent, which lands at the bottom of the feed), fetch the full
    // image immediately rather than waiting on the observer's first callback --
    // that callback isn't reliably delivered for an element that's visible
    // before the observer attaches, which would otherwise strand it on the
    // blurred preview.
    const nearViewport = (): boolean => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      const vw = window.innerWidth || document.documentElement.clientWidth || 0;
      const m = 200; // mirror the observer's rootMargin
      return r.bottom >= -m && r.top <= vh + m && r.right >= -m && r.left <= vw + m;
    };
    if (nearViewport()) {
      fetchFull();
      return () => {
        alive = false;
      };
    }

    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            fetchFull();
            obs.disconnect();
            break;
          }
        }
      },
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [metaState, meta, channelID, att, controller]);

  // Revoke every object URL we minted on unmount.
  useEffect(() => {
    return () => {
      for (const u of urlsRef.current) URL.revokeObjectURL(u);
      urlsRef.current = [];
    };
  }, []);

  const onDownload = () => {
    if (downloading) return;
    setDownloading(true);
    void controller.download(channelID, att).finally(() => setDownloading(false));
  };

  // 121-1: the play badge. A tile hands the click to its group; a lone video
  // fetches and plays in place. The full bytes are pulled once; the state
  // machine keeps a second click during the fetch from starting another.
  const onPlay = () => {
    if (onOpen) {
      onOpen();
      return;
    }
    if (videoState !== "poster" || !meta) return;
    setVideoState("loading");
    void controller.loadFullBytes(channelID, att).then((bytes) => {
      if (!bytes) {
        setVideoState("poster");
        return;
      }
      const url = trackURL(URL.createObjectURL(new Blob([asBytes(bytes)], { type: meta.mime })));
      setFullURL(url);
      setVideoState("playing");
    });
  };

  if (metaState === "loading") {
    // 153-2: a ref with a preview is a picture or a video. It shows the
    // placeholder box, and not the small chip, so the row keeps its type
    // when the meta arrives.
    if (!tile && isImageRef(att)) {
      return (
        <div
          class="chalk-attachment chalk-attachment--image"
          data-testid="attachment-loading"
          aria-label="decrypting attachment…"
          aria-busy="true"
        >
          <div class="chalk-attachment-img-placeholder" />
        </div>
      );
    }
    return (
      <div class="chalk-attachment chalk-attachment--loading" data-testid="attachment-loading">
        <span class="chalk-attachment-spinner" aria-hidden="true" />
        <span class="chalk-attachment-label">decrypting attachment…</span>
      </div>
    );
  }

  if (metaState === "locked" || !meta) {
    // Fail-closed: key not available -> never show bytes.
    return (
      <div class="chalk-attachment chalk-attachment--locked" data-testid="attachment-locked">
        <span class="chalk-attachment-lock" aria-hidden="true">🔒</span>
        <span class="chalk-attachment-label">locked attachment — key not available</span>
      </div>
    );
  }

  if (meta.kind === "image") {
    const shownURL = fullURL ?? previewURL;
    // 153-1: one box size, from mediaBoxStyle, shared by the placeholder and
    // the image, so the swap costs no layout. Without it the placeholder's
    // fixed 200x120 grew to a full-width screenshot the moment the preview
    // decrypted, shoving the feed down under whoever was reading it.
    const imageBox = mediaBoxStyle(meta.width, meta.height);
    return (
      <div
        class="chalk-attachment chalk-attachment--image"
        data-testid="attachment-image"
        ref={containerRef}
      >
        {shownURL ? (
          <img
            class={`chalk-attachment-img ${fullURL ? "chalk-attachment-img--full" : "chalk-attachment-img--preview"}`}
            src={shownURL}
            alt={meta.name}
            title={`${meta.name} (${humanSize(meta.size)}) — click to enlarge`}
            // Never upscale past the image's real pixel width: cap at the
            // smallest of natural width, 720px, and the column width (responsive).
            //
            // 153-1: when both dimensions are known the box is sized before
            // the bytes decode (see imageBox). width:100% doesn't enlarge
            // anything -- max-width already caps at the natural width.
            // 101-1: in a tile the grid cell is the box; cover-crop via CSS.
            style={tile ? undefined : imageBox}
            onClick={() => (onOpen ? onOpen() : setExpanded(true))}
            // 64-9: with the CSS -webkit-user-drag opt-out, keeps a drag
            // that starts on the picture from stealing the swipe-back touch.
            draggable={false}
            data-testid="attachment-img"
          />
        ) : (
          <div
            class="chalk-attachment-img-placeholder"
            data-testid="attachment-img-placeholder"
            style={tile ? undefined : imageBox}
          />
        )}
        {expanded && (
          <Lightbox
            channelID={channelID}
            images={[att]}
            index={0}
            controller={controller}
            onIndex={() => undefined}
            onClose={closeLightbox}
          />
        )}
      </div>
    );
  }

  if (meta.kind === "video") {
    // 153-1: the same box as the image. Size it from the recorded dimensions
    // so the swap from poster to player costs no layout. Without a recorded
    // height there is no box style, and the CSS limits apply to the player.
    const videoBox = meta.height ? mediaBoxStyle(meta.width, meta.height) : undefined;
    const label = `${meta.name} (${humanSize(meta.size)})`;
    return (
      <div
        class={`chalk-attachment chalk-attachment--video${tile ? "" : " chalk-attachment--video-inline"}`}
        data-testid="attachment-video"
        ref={containerRef}
      >
        <div class="chalk-attachment-video-box" style={tile ? undefined : videoBox}>
          {videoState === "playing" && fullURL ? (
            <video
              class="chalk-attachment-video"
              src={fullURL}
              poster={previewURL ?? undefined}
              controls
              autoPlay
              playsInline
              title={label}
              // A decoder that will not take the file (HEVC in most browsers,
              // say) fails here, after the bytes are in hand; say so and
              // leave the download as the way to see it.
              onError={() => setVideoState("unplayable")}
              data-testid="attachment-video-player"
            />
          ) : (
            <>
              {previewURL ? (
                <img
                  class="chalk-attachment-img chalk-attachment-video-poster"
                  src={previewURL}
                  alt={meta.name}
                  draggable={false}
                  onClick={onPlay}
                  data-testid="attachment-video-poster"
                />
              ) : (
                <div
                  class="chalk-attachment-img-placeholder chalk-attachment-video-poster"
                  onClick={onPlay}
                  data-testid="attachment-video-placeholder"
                />
              )}
              {videoState === "unplayable" ? (
                <div class="chalk-attachment-video-unplayable" data-testid="attachment-video-unplayable">
                  this browser cannot play this video
                </div>
              ) : (
                <button
                  type="button"
                  class={`chalk-attachment-video-play${videoState === "loading" ? " chalk-attachment-video-play--loading" : ""}`}
                  onClick={onPlay}
                  disabled={videoState === "loading"}
                  aria-label={videoState === "loading" ? "loading video" : `play ${meta.name}`}
                  title={label}
                  data-testid="attachment-video-play"
                >
                  {videoState === "loading" ? (
                    <span class="chalk-attachment-spinner" aria-hidden="true" />
                  ) : (
                    <span aria-hidden="true">▶</span>
                  )}
                </button>
              )}
              {meta.duration !== undefined && (
                <span class="chalk-attachment-video-duration" data-testid="attachment-video-duration">
                  {formatDuration(meta.duration)}
                </span>
              )}
            </>
          )}
        </div>
        {!tile && (
          <div class="chalk-attachment-video-caption">
            <span class="chalk-attachment-file-name" title={meta.name}>
              {meta.name}
            </span>
            <span class="chalk-attachment-file-size">{humanSize(meta.size)}</span>
            <button
              type="button"
              class="chalk-attachment-download"
              onClick={onDownload}
              disabled={downloading}
              data-testid="attachment-download"
            >
              {downloading ? "…" : "download"}
            </button>
          </div>
        )}
      </div>
    );
  }

  // File kind: name + size + download.
  return (
    <div class="chalk-attachment chalk-attachment--file" data-testid="attachment-file">
      <span class="chalk-attachment-file-icon" aria-hidden="true">📎</span>
      <span class="chalk-attachment-file-name" title={meta.name}>
        {meta.name}
      </span>
      <span class="chalk-attachment-file-size">{humanSize(meta.size)}</span>
      <button
        type="button"
        class="chalk-attachment-download"
        onClick={onDownload}
        disabled={downloading}
        data-testid="attachment-download"
      >
        {downloading ? "…" : "download"}
      </button>
    </div>
  );
}
