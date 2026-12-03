// AddPasskeyAfterRecoveryScreen (md-6): offered right after a recovery
// login. The user signed in with their one-time recovery code because
// this device had no passkey; this lets them enroll one immediately so
// the next sign-in uses the passkey directly instead of consuming another
// recovery code. The offer is skippable, and a passkey can also be added
// later from Profile.
//
// The add-passkey endpoints (md-4-1) are session-gated, and the recovery
// ceremony already set the chalk_session cookie, so the ceremony works
// here before the WS opens. Reuses the md-4-2 client primitives.
//
// 81-2: enrolling a credential is step-up gated, so the offer now opens on a
// confirm-it's-you form. The user set that password moments ago on the reset
// screen; their authenticator is enrolled by the time they reach this screen
// either way, so a live code is needed regardless and there is nothing worth
// carrying over from the previous step.

import { useState } from "preact/hooks";

import { addPasskeyBegin, addPasskeyFinish, ApiError } from "./api";
import type { StepUpProof } from "./stepup";
import { StepUpPrompt } from "../components/StepUpPrompt";
import { performRegistration, WebAuthnError } from "../webauthn";
import { nativeAppPresent, NATIVE_PASSKEY_NOTE } from "../ios-shell";

interface Props {
  // The account's username, for the prelogin the step-up proof needs.
  username: string;
  // Signaled when the user has either enrolled a passkey or chosen to
  // skip; the reducer then flips authStage to "authed".
  onDone: () => void;
}

export function AddPasskeyAfterRecoveryScreen({ username, onDone }: Props) {
  const [phase, setPhase] = useState<"offer" | "confirm" | "running" | "added">("offer");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const onAdd = async (stepUp: StepUpProof) => {
    setError("");
    setPhase("running");
    try {
      const options = await addPasskeyBegin(stepUp);
      const att = await performRegistration(options);
      await addPasskeyFinish(att, name.trim());
      setPhase("added");
    } catch (e) {
      if (e instanceof WebAuthnError) {
        setError(
          e.kind === "user_cancelled"
            ? "passkey creation was cancelled."
            : e.kind === "constraint"
              ? "this device has no authenticator that meets the requirements."
              : e.message,
        );
      } else if (e instanceof ApiError) {
        setError(
          e.code === "no_session" || e.code === "invalid_session"
            ? "your session expired. please sign in again."
            : e.message || "couldn't add a passkey; please try again.",
        );
      } else {
        console.error("add passkey after recovery failed:", e);
        setError("couldn't add a passkey; see browser console.");
      }
      setPhase("confirm");
    }
  };

  if (phase === "added") {
    return (
      <div class="chalk-auth" data-testid="recovery-passkey-added">
        <div class="chalk-auth-card">
          <header class="chalk-auth-header">
            <h1>passkey added</h1>
            <p class="chalk-auth-subtitle">
              this device now has its own passkey. next time you can sign in
              directly — no recovery code needed.
            </p>
          </header>
          <button
            class="chalk-button chalk-button--primary"
            onClick={onDone}
            data-testid="recovery-passkey-continue"
          >
            continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="chalk-auth" data-testid="recovery-passkey-offer">
      <div class="chalk-auth-card">
        <header class="chalk-auth-header">
          <h1>add a passkey to this device</h1>
          <p class="chalk-auth-subtitle">
            you signed in with your recovery code because this device had no
            passkey. add one now and you'll sign in directly next time, without
            using a recovery code. this is account sign-in only — separate from
            your 24-word decryption phrase.
          </p>
        </header>
        {error && (
          <div class="chalk-auth-error" data-testid="recovery-passkey-error">{error}</div>
        )}
        {nativeAppPresent() ? (
          <p class="chalk-field-hint" data-testid="recovery-passkey-app-note">{NATIVE_PASSKEY_NOTE}</p>
        ) : (<>
        <div class="chalk-field">
          <label class="chalk-field-label" for="recovery-passkey-name">
            name (optional)
          </label>
          <input
            id="recovery-passkey-name"
            class="chalk-field-input"
            type="text"
            maxLength={64}
            placeholder="e.g. work laptop"
            autoComplete="off"
            value={name}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            disabled={phase === "running"}
            data-testid="recovery-passkey-name"
          />
        </div>
        {phase === "offer" ? (
          <button
            class="chalk-button chalk-button--primary"
            onClick={() => { setError(""); setPhase("confirm"); }}
            data-testid="recovery-passkey-add"
          >
            add a passkey to this device
          </button>
        ) : (
          <StepUpPrompt
            username={username}
            action="add a passkey"
            busy={phase === "running"}
            onConfirm={onAdd}
            onCancel={() => setPhase("offer")}
            testid="recovery-passkey-stepup"
          />
        )}
        </>)}
        <button
          class="chalk-button chalk-button--secondary"
          onClick={onDone}
          disabled={phase === "running"}
          data-testid="recovery-passkey-skip"
        >
          skip for now
        </button>
        {!nativeAppPresent() && (
          <p class="chalk-field-hint">
            you can add a passkey later from your profile.
          </p>
        )}
      </div>
    </div>
  );
}
