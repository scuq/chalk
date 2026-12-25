// AdminReportsTab: the reports tab of the admin moderation panel.
// Phase 162-3.
//
// Three sections:
//   - Toolbar (top): a status filter (open, resolved, all) and refresh.
//   - Report list: one card for each report, not a table row, because
//     the note and the shared text are long.
//   - Pagination (bottom).
//
// A card shows the reason, the sender, the channel, the reporter, the
// note, and the message text. The text is what the reporter's app gave.
// The server cannot check it against the encrypted message, and the card
// says so. An open card has "resolve...", which opens a form for an
// optional resolution (the record of what the admin did).
// The form state is local to this tab, and one card at a time has it.
// "find in users" searches the users tab for the sender. Block,
// soft-delete, and purge stay in that tab.
//
// A deleted account shows as "deleted account", and the card has no
// "find in users" for the sender.
//
// Empty state: shown when the list is loaded and has zero reports.

import { useState } from "preact/hooks";
import type { AdminReport, ReportStatus } from "../auth/admin";
import { REPORT_REASONS } from "../chat/report";
import type { AdminReportsState } from "../state/types";

export const RESOLUTION_MAX = 1000;

interface Props {
  state: AdminReportsState;
  onStatusChange: (status: ReportStatus) => void;
  onPageChange: (offset: number) => void;
  onRefresh: () => void;
  onResolve: (id: string, resolution: string) => Promise<boolean>;
  onResolveErrorDismiss: () => void;
  onFindUser: (username: string) => void;
}

const STATUSES: { status: ReportStatus; label: string }[] = [
  { status: "open", label: "open" },
  { status: "resolved", label: "resolved" },
  { status: "all", label: "all" },
];

export function reasonLabel(reason: string): string {
  return REPORT_REASONS.find((r) => r.reason === reason)?.label ?? reason;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function AdminReportsTab({
  state,
  onStatusChange,
  onPageChange,
  onRefresh,
  onResolve,
  onResolveErrorDismiss,
  onFindUser,
}: Props) {
  const [resolvingID, setResolvingID] = useState<string | null>(null);
  const [resolution, setResolution] = useState("");

  const hasPrev = state.offset > 0;
  const hasNext = state.offset + state.limit < state.total;
  const pageNum = Math.floor(state.offset / state.limit) + 1;
  const totalPages = Math.max(1, Math.ceil(state.total / state.limit));

  const startResolve = (id: string) => {
    setResolvingID(id);
    setResolution("");
  };
  const submitResolve = async (id: string) => {
    if (await onResolve(id, resolution)) {
      setResolvingID(null);
      setResolution("");
    }
  };

  return (
    <div class="chalk-admin-tab" data-testid="admin-reports-tab">
      {state.resolveError && (
        <div class="chalk-admin-action-error" data-testid="admin-reports-resolve-error">
          <span>resolve failed: {state.resolveError}</span>
          <button
            type="button"
            class="chalk-admin-action-error-dismiss"
            onClick={onResolveErrorDismiss}
            aria-label="dismiss"
          >
            ×
          </button>
        </div>
      )}

      <div class="chalk-admin-toolbar">
        <div class="chalk-admin-toolbar-title">reported messages</div>
        <div class="chalk-admin-report-filter" role="group" aria-label="status">
          {STATUSES.map((s) => (
            <button
              key={s.status}
              type="button"
              class={`chalk-admin-tab-btn ${state.status === s.status ? "chalk-admin-tab-btn--active" : ""}`}
              aria-pressed={state.status === s.status}
              onClick={() => onStatusChange(s.status)}
              data-testid={`admin-reports-status-${s.status}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          class="chalk-button chalk-admin-refresh"
          onClick={onRefresh}
          disabled={state.loading}
          data-testid="admin-reports-refresh"
        >
          {state.loading ? "loading..." : "refresh"}
        </button>
      </div>

      {state.loadError && (
        <div class="chalk-auth-error" data-testid="admin-reports-load-error">
          load failed: {state.loadError}
        </div>
      )}

      {state.total === 0 && !state.loading ? (
        <div class="chalk-admin-empty" data-testid="admin-reports-empty">
          {state.status === "open" ? "no open reports" : "no reports"}
        </div>
      ) : (
        <ul class="chalk-admin-reports" data-testid="admin-reports-list">
          {state.reports.map((r) => (
            <ReportCard
              key={r.id}
              report={r}
              pending={state.pendingResolveID === r.id}
              resolving={resolvingID === r.id}
              resolution={resolution}
              onResolutionChange={setResolution}
              onStartResolve={() => startResolve(r.id)}
              onCancelResolve={() => setResolvingID(null)}
              onSubmitResolve={() => void submitResolve(r.id)}
              onFindUser={onFindUser}
            />
          ))}
        </ul>
      )}

      {state.total > 0 && (
        <div class="chalk-admin-pagination" data-testid="admin-reports-pagination">
          <button
            type="button"
            class="chalk-button"
            disabled={!hasPrev || state.loading}
            onClick={() => onPageChange(Math.max(0, state.offset - state.limit))}
            data-testid="admin-reports-prev"
          >
            ← prev
          </button>
          <span class="chalk-admin-pagination-label">
            page {pageNum} of {totalPages}
            {" · "}
            {state.total} {state.total === 1 ? "report" : "reports"}
          </span>
          <button
            type="button"
            class="chalk-button"
            disabled={!hasNext || state.loading}
            onClick={() => onPageChange(state.offset + state.limit)}
            data-testid="admin-reports-next"
          >
            next →
          </button>
        </div>
      )}
    </div>
  );
}

interface CardProps {
  report: AdminReport;
  pending: boolean;
  resolving: boolean;
  resolution: string;
  onResolutionChange: (v: string) => void;
  onStartResolve: () => void;
  onCancelResolve: () => void;
  onSubmitResolve: () => void;
  onFindUser: (username: string) => void;
}

function ReportCard({
  report: r,
  pending,
  resolving,
  resolution,
  onResolutionChange,
  onStartResolve,
  onCancelResolve,
  onSubmitResolve,
  onFindUser,
}: CardProps) {
  const open = r.resolved_at === null;
  const dim = (t: string) => <span class="chalk-fg-dim">{t}</span>;
  return (
    <li
      class={`chalk-admin-report ${open ? "chalk-admin-report--open" : "chalk-admin-report--resolved"}`}
      data-testid="admin-report"
      data-report-id={r.id}
    >
      <div class="chalk-admin-report-head">
        <span class="chalk-admin-report-reason" data-testid="admin-report-reason">
          {reasonLabel(r.reason)}
        </span>
        <span class="chalk-fg-dim">reported {fmtTime(r.created_at)}</span>
        <span class={`chalk-admin-status-pill ${open ? "chalk-admin-status-pill--blocked" : "chalk-admin-status-pill--active"}`}>
          {open ? "open" : "resolved"}
        </span>
      </div>
      <dl class="chalk-admin-report-facts">
        <dt>message by</dt>
        <dd data-testid="admin-report-reported">
          {r.reported_username || dim("deleted account")}
          {r.reported_username && (
            <button
              type="button"
              class="chalk-admin-row-action"
              onClick={() => onFindUser(r.reported_username)}
              data-testid="admin-report-find-user"
              title="open this user in the users tab, to block or delete the account"
            >
              find in users
            </button>
          )}
        </dd>
        <dt>channel</dt>
        <dd>{r.channel_name || dim("deleted channel")}</dd>
        <dt>sent</dt>
        <dd>{fmtTime(r.message_ts)}</dd>
        <dt>reported by</dt>
        <dd data-testid="admin-report-reporter">{r.reporter_username || dim("deleted account")}</dd>
        {r.note && (
          <>
            <dt>note</dt>
            <dd class="chalk-admin-report-text" data-testid="admin-report-note">{r.note}</dd>
          </>
        )}
        <dt>message text</dt>
        <dd>
          {r.excerpt ? (
            <>
              <div class="chalk-admin-report-text chalk-admin-report-excerpt" data-testid="admin-report-excerpt">
                {r.excerpt}
              </div>
              <div class="chalk-field-hint">
                as the reporter's app gave it. The server cannot check it against the encrypted message.
              </div>
            </>
          ) : (
            dim("not shared by the reporter")
          )}
        </dd>
        {!open && (
          <>
            <dt>resolved</dt>
            <dd data-testid="admin-report-resolution">
              {fmtTime(r.resolved_at as string)}
              {r.resolution && <div class="chalk-admin-report-text">{r.resolution}</div>}
            </dd>
          </>
        )}
      </dl>
      {open && (
        <div class="chalk-admin-report-actions">
          {pending ? (
            <span class="chalk-admin-row-pending">…</span>
          ) : resolving ? (
            <div class="chalk-admin-report-resolve">
              <label class="chalk-field">
                <span class="chalk-field-label">what you did (optional, for the record)</span>
                <textarea
                  class="chalk-field-input chalk-field-input--textarea"
                  maxLength={RESOLUTION_MAX}
                  value={resolution}
                  onInput={(e) => onResolutionChange((e.target as HTMLTextAreaElement).value)}
                  data-testid="admin-report-resolution-input"
                />
              </label>
              <div class="chalk-admin-report-resolve-buttons">
                <button type="button" class="chalk-button" onClick={onCancelResolve} data-testid="admin-report-resolve-cancel">
                  cancel
                </button>
                <button
                  type="button"
                  class="chalk-button chalk-button--primary"
                  onClick={onSubmitResolve}
                  data-testid="admin-report-resolve-submit"
                >
                  mark resolved
                </button>
              </div>
            </div>
          ) : (
            <button type="button" class="chalk-button" onClick={onStartResolve} data-testid="admin-report-resolve">
              resolve...
            </button>
          )}
        </div>
      )}
    </li>
  );
}
