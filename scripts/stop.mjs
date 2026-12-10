/*
 * Frees the ports the dev servers use. Windows cannot guarantee that killing
 * a terminal also kills everything it started, so an orphaned server holding
 * port 3000 or 4000 is the most common way `npm run dev` fails confusingly.
 */
import { execSync } from "node:child_process";

const PORTS = [3000, 4000];
const isWindows = process.platform === "win32";

/** Process ids listening on a port, as reported by the OS. */
export function listenersOn(port) {
  try {
    if (isWindows) {
      const out = execSync("netstat -ano -p tcp", { encoding: "utf8" });
      // Columns are: Proto, Local Address, Foreign Address, State, PID.
      // The state word is localised on some Windows builds, so it is only
      // used when the output actually contains the English one.
      const hasEnglishState = out.includes("LISTENING");
      const pids = out
        .split("\n")
        .map((line) => line.trim().split(/\s+/))
        .filter(
          (cols) =>
            cols.length >= 5 &&
            cols[1]?.endsWith(`:${port}`) &&
            (!hasEnglishState || cols[3] === "LISTENING"),
        )
        .map((cols) => cols[4])
        .filter((pid) => pid && pid !== "0");
      return [...new Set(pids)];
    }
    const out = execSync(`lsof -t -i tcp:${port} -s tcp:LISTEN`, { encoding: "utf8" });
    return [...new Set(out.split("\n").map((s) => s.trim()).filter(Boolean))];
  } catch {
    // Nothing listening, or the tool is unavailable; either way, nothing to kill.
    return [];
  }
}

function kill(pid) {
  try {
    // /T takes the whole tree, because npm sits between the shell and the server.
    if (isWindows) execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" });
    else process.kill(Number(pid), "SIGTERM");
  } catch {
    // Killing the tree often reports a failure for a child that the parent's
    // exit already took with it, so the port itself is the thing to trust.
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.argv[1]?.endsWith("stop.mjs")) {
  let acted = false;

  for (const port of PORTS) {
    const pids = listenersOn(port);
    if (!pids.length) continue;
    acted = true;
    for (const pid of pids) kill(pid);
  }

  if (!acted) {
    console.log(`Nothing was listening on port ${PORTS.join(" or ")}.`);
  } else {
    // A port can take a moment to be released after the process goes.
    let remaining = [];
    for (let attempt = 0; attempt < 10; attempt++) {
      await wait(300);
      remaining = PORTS.filter((port) => listenersOn(port).length > 0);
      if (!remaining.length) break;
    }
    if (remaining.length) {
      for (const port of remaining) {
        console.error(
          `Port ${port} is still held by pid ${listenersOn(port).join(", ")}. Stop it yourself.`,
        );
      }
      process.exitCode = 1;
    } else {
      console.log(`Ports ${PORTS.join(" and ")} are free.`);
    }
  }
}
