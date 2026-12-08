// chalk-desktop -- the restart into a prepared version (105-2). The only
// file of the updater that touches Electron.
//
// Linux: release the single-instance lock, spawn the new exe detached, quit.
// The new process finds this one's directory older and removes it next start.
// --install-desktop-entry re-points the launcher entry to the new path when it exists.
//
// macOS (105-3): swap the bundle at its own path (activateMacBundle), then
// `open -n` the new one -- LaunchServices, not a bare spawn, so the Dock and
// the running-app bookkeeping see a normal launch.

import { app } from "electron";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { installDesktopEntry } from "../linux-desktop";
import { activateMacBundle, rollbackMacBundle, type PreviousVersion } from "./updater";

/**
 * restartInto hands over to the prepared version. Returns only on failure
 * to spawn; on success the caller quits.
 */
export function restartInto(exe: string, dir: string, iconSource: string): boolean {
  if (process.platform === "darwin") {
    let bundle: string;
    try {
      bundle = activateMacBundle(dirname(dir));
    } catch {
      return false;
    }
    app.releaseSingleInstanceLock();
    try {
      const child = spawn("open", ["-n", bundle], { detached: true, stdio: "ignore" });
      child.unref();
      return true;
    } catch {
      return false;
    }
  }
  if (process.platform === "linux") {
    const entry = join(process.env.XDG_DATA_HOME || join(app.getPath("home"), ".local", "share"), "applications", "chalk.desktop");
    if (existsSync(entry)) {
      try {
        installDesktopEntry(exe, iconSource);
      } catch {
        // Not fatal; the entry keeps pointing at the old path until re-run.
      }
    }
  }
  app.releaseSingleInstanceLock();
  try {
    const child = spawn(exe, [], { detached: true, stdio: "ignore", cwd: dir });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * rollbackInto (105-5) hands over to the previous version. macOS swaps
 * `chalk.app.old` back to the live path first; elsewhere the older
 * directory is simply started, and the one being left is removed by it at
 * its next start (cleanupOldVersions with `rejected`).
 */
export function rollbackInto(prev: PreviousVersion, iconSource: string): boolean {
  if (process.platform === "darwin") {
    let bundle: string;
    try {
      bundle = rollbackMacBundle(dirname(prev.dir));
    } catch {
      return false;
    }
    app.releaseSingleInstanceLock();
    try {
      const child = spawn("open", ["-n", bundle], { detached: true, stdio: "ignore" });
      child.unref();
      return true;
    } catch {
      return false;
    }
  }
  return restartInto(prev.exe, prev.dir, iconSource);
}
