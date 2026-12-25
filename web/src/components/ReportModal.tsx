// ReportModal: the dialog that reports one message to the operator.
// Phase 162-2.
//
// Opens from the row menu item "report...". The reporter chooses a reason,
// can write a note, and can choose to share the text of the message. The
// share check box is off by default, and it is not shown for a row with no
// text. The dialog sends the report itself. If the server refuses, the error
// shows and the dialog stays open. If the server accepts, the dialog shows a
// "report sent" view, because chalk has no toast.
//
// Props:
//   target  -- the message to report, or null. When null, nothing renders.
//   onClose -- called on cancel, close, escape, and click-outside. None of
//              these closes the dialog while a send is in flight.
import { useEffect, useRef, useState } from "preact/hooks";
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  buildReport,
  reportErrorMessage,
  reportMessage,
  type ReportReason,
} from "../chat/report";

// What the dialog needs from the row. The text is what the reporter can share:
// App takes it with clipboardText, so a gif or a snippet shares what "copy"
// copies. Attachments are never shared. The sender label is the name that the
// reader sees for the sender.
export interface ReportTarget {
  channelID: string;
  id: string;
  ts: Date;
  senderLabel: string;
  text: string;
}

interface Props {
  target: ReportTarget | null;
  onClose: () => void;
}

export function ReportModal({ target, onClose }: Props) {
  if (!target) return null;
  // The key is the message ID, so the state starts new at each open.
  return <ReportModalBody key={target.id} target={target} onClose={onClose} />;
}

function ReportModalBody({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // Escape closes the dialog, unless a send is in flight. The listener reads
  // busy through a ref. A listener that closes over busy is registered again
  // only after the next paint, so an Escape right after an error still saw
  // busy as true and the dialog did not close.
  const busyRef = useRef(false);
  busyRef.current = busy;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busyRef.current) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const hasText = target.text.trim().length > 0;

  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      await reportMessage(buildReport(target, reason, note, share && hasText, target.text));
      setSent(true);
    } catch (e) {
      setError(reportErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="chalk-modal-backdrop"
      data-testid="report-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        class="chalk-modal chalk-modal--report"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        data-testid="report-modal"
      >
        <header class="chalk-modal-header">
          <h2 id="report-modal-title">{sent ? "report sent" : "report this message"}</h2>
        </header>
        {sent ? (
          <div class="chalk-modal-body">
            <p data-testid="report-sent">
              The operator of this server received your report. chalk does not tell{" "}
              {target.senderLabel} about it.
            </p>
          </div>
        ) : (
          <div class="chalk-modal-body">
            <p class="chalk-field-hint">
              The report goes to the operator of this server, not to the channel. It names you,
              the channel and the message by {target.senderLabel}.
            </p>
            <div class="chalk-field" role="radiogroup" aria-label="reason">
              <span class="chalk-field-label">reason</span>
              {REPORT_REASONS.map((r) => (
                <label key={r.reason} class="chalk-field chalk-field--checkbox">
                  <input
                    type="radio"
                    name="report-reason"
                    value={r.reason}
                    checked={reason === r.reason}
                    disabled={busy}
                    onChange={() => setReason(r.reason)}
                    data-testid={`report-reason-${r.reason}`}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
            <label class="chalk-field">
              <span class="chalk-field-label">note (optional)</span>
              <textarea
                class="chalk-field-input chalk-field-input--textarea"
                maxLength={REPORT_NOTE_MAX}
                value={note}
                disabled={busy}
                onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)}
                data-testid="report-note"
              />
            </label>
            {hasText && (
              <label class="chalk-field chalk-field--checkbox">
                <input
                  type="checkbox"
                  checked={share}
                  disabled={busy}
                  onChange={(e) => setShare((e.target as HTMLInputElement).checked)}
                  data-testid="report-share"
                />
                <span>
                  share the text of the message with the operator. The server cannot read it
                  otherwise. Attachments are not shared.
                </span>
              </label>
            )}
            {error && (
              <div class="chalk-modal-error" data-testid="report-modal-error">
                {error}
              </div>
            )}
          </div>
        )}
        <footer class="chalk-modal-footer">
          {sent ? (
            <button
              type="button"
              class="chalk-button chalk-button--primary"
              onClick={onClose}
              data-testid="report-modal-close"
            >
              close
            </button>
          ) : (
            <>
              <button
                type="button"
                class="chalk-button"
                disabled={busy}
                onClick={onClose}
                data-testid="report-modal-cancel"
              >
                cancel
              </button>
              <button
                type="button"
                class="chalk-button chalk-button--primary"
                disabled={!reason || busy}
                onClick={() => void submit()}
                data-testid="report-modal-submit"
              >
                {busy ? "sending..." : "send report"}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
