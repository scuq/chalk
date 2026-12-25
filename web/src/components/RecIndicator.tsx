// 131-9: The live indicator. It shows a flat red dot, as the viewfinder of a
// VHS camcorder showed it, and the word LIVE, as the on-air light of a studio
// shows it (131-11). The dot blinks hard, half a cycle on and half off. The
// word stays on. 157-1: The dot blinks only while the `blinking` prop is
// true. The caller sets it false five minutes after the room became occupied.
// The sidebar shows it in front of a voice
// room that has people in it. The header shows it beside the version badge
// while you are in a voice room.

interface Props {
  title?: string;
  testID?: string;
  /** 157-1: If false, the dot does not blink. Default true. */
  blinking?: boolean;
}

export function RecIndicator({ title, testID, blinking = true }: Props) {
  return (
    <span class="chalk-rec" title={title} data-testid={testID} role="img" aria-label="live">
      <span class={blinking ? "chalk-rec-dot" : "chalk-rec-dot chalk-rec-dot--still"} aria-hidden="true" />
      <span class="chalk-rec-text" aria-hidden="true">
        LIVE
      </span>
    </span>
  );
}
