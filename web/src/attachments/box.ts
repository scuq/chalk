// 153-1: the size of a picture or video box in the feed, from the dimensions
// the sender sealed in enc_meta. The box has its final size before any byte
// arrives, so the feed does not move when the content loads.

/** 153-1: widest box in the feed, in pixels. */
export const MEDIA_MAX_WIDTH_PX = 720;
/** 153-1: tallest box in the feed, in svh units. svh does not change when the browser bar moves. */
export const MEDIA_MAX_HEIGHT_SVH = 70;

/** MediaBoxStyle is the inline style of a media box. */
export type MediaBoxStyle = {
  width?: string;
  maxWidth: string;
  aspectRatio?: string;
};

/**
 * mediaBoxStyle returns the inline style of a media box, or undefined if the
 * width is unknown or not positive.
 *
 * If the height is unknown, the style limits the width only. Otherwise the
 * style also sets the aspect ratio. The last term of `maxWidth` makes the box
 * narrower when the height limit applies, so the box and its content always
 * have the same size.
 */
export function mediaBoxStyle(
  width: number | undefined,
  height: number | undefined,
): MediaBoxStyle | undefined {
  if (!width || width <= 0) return undefined;
  if (!height || height <= 0) {
    return { maxWidth: `min(${width}px, ${MEDIA_MAX_WIDTH_PX}px, 100%)` };
  }
  const ratio = width / height;
  return {
    width: "100%",
    maxWidth: `min(${width}px, ${MEDIA_MAX_WIDTH_PX}px, 100%, calc(${MEDIA_MAX_HEIGHT_SVH}svh * ${trim(ratio)}))`,
    aspectRatio: `${width} / ${height}`,
  };
}

function trim(n: number): string {
  return String(Math.round(n * 10000) / 10000);
}
