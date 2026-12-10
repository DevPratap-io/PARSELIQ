/*
 * Runs the API and the web app together, so `npm run dev` works from the
 * repository root. Output from both is interleaved with a prefix, and Ctrl+C
 * stops both. No dependency needed: this is a few lines of child_process.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { listenersOn } from "./stop.mjs";

const isWindows = process.platform === "win32";

const TARGETS = [
  { name: "api", dir: "api", colour: "\u001b[38;5;208m" }, // ParseIQ orange
  { name: "web", dir: "web", colour: "\u001b[38;5;220m" }, // ParseIQ yellow
];
const RESET = "\u001b[0m";
const DIM = "\u001b[2m";

/*
 * A terminal that was force-closed can leave a server holding its port, and
 * the error that follows is unhelpful. Say what is wrong and how to fix it.
 */
const BUSY = [
  { port: 3000, what: "the web app" },
  { port: 4000, what: "the API" },
].filter(({ port }) => listenersOn(port).length > 0);

if (BUSY.length) {
  for (const { port, what } of BUSY) {
    console.error(`Port ${port} is already in use, so ${what} cannot start.`);
  }
  console.error("\nIf that is an old dev server, free the ports with:\n\n  npm run stop\n");
  process.exit(1);
}

const children = [];
let shuttingDown = false;

function prefixed(name, colour, stream, chunk) {
  const label = `${colour}[${name}]${RESET} `;
  for (const line of chunk.toString().split("\n")) {
    // Blank lines are just noise once every line carries a prefix.
    if (line.trim()) stream.write(`${label}${line}\n`);
  }
}

for (const { name, dir, colour } of TARGETS) {
  const options = {
    cwd: fileURLToPath(new URL(`../${dir}/`, import.meta.url)),
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  };
  // Windows cannot spawn npm.cmd without a shell (the 2024 security fix), and
  // a shell wants one command string rather than a separate argument list.
  const child = isWindows
    ? spawn("npm run dev", { ...options, shell: true })
    : spawn("npm", ["run", "dev"], options);

  child.stdout.on("data", (c) => prefixed(name, colour, process.stdout, c));
  child.stderr.on("data", (c) => prefixed(name, colour, process.stderr, c));
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.log(`${DIM}[${name}] exited (${signal ?? code}); stopping the other process.${RESET}`);
    shutdown(typeof code === "number" ? code : 1);
  });
  child.on("error", (err) => {
    console.error(`${DIM}[${name}] could not start: ${err.message}${RESET}`);
    shutdown(1);
  });

  children.push(child);
}

function stop(child) {
  if (child.killed || child.exitCode !== null) return;
  if (isWindows) {
    // The shell is the direct child, so kill the whole tree or npm's own
    // child keeps the port bound.
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  child.kill("SIGTERM");
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) stop(child);
  // Give each child a moment to close before the parent goes.
  setTimeout(() => process.exit(code), 500).unref();
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

console.log(
  `${DIM}ParseIQ — web on http://localhost:3000, api on http://localhost:4000. Ctrl+C stops both.${RESET}`,
);
