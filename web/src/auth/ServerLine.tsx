// 141-1: the signed-out screens name the server that the sign-in goes to.
// Inside an app with a server list, the line also opens that list.

import { nativeShellBridge, requestServerSwitch } from "../ios-shell";

/** ServerLine shows the host of the page and, inside the app, a "switch server" link. */
export function ServerLine() {
  const host = typeof window === "undefined" ? "" : window.location.host;
  const bridge = nativeShellBridge();
  return (
    <p class="chalk-auth-footer" data-testid="auth-server">
      server <span class="chalk-auth-server-host">{host}</span>
      {bridge && (
        <>
          {" · "}
          <button
            class="chalk-auth-link"
            type="button"
            onClick={() => void requestServerSwitch(bridge)}
            data-testid="auth-switch-server"
          >
            switch server
          </button>
        </>
      )}
    </p>
  );
}
