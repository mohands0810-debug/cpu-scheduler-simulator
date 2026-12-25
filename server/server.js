/*
 * Optional Node.js (Express) fallback server.
 * Use this only if you cannot compile to WebAssembly with Emscripten.
 *
 * Setup:
 *   cd server
 *   npm init -y && npm install express
 *   # Make sure ../scheduler_cli (or ../scheduler_cli.exe) is compiled via `make cli`
 *   node server.js
 */

const express = require("express");
const path = require("path");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const BIN_NAME = process.platform === "win32" ? "scheduler_cli.exe" : "scheduler_cli";
const CLI_PATH = path.join(__dirname, "..", BIN_NAME);

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "..", "web")));

app.post("/api/simulate", (req, res) => {
  const proc = spawn(CLI_PATH, ["-"]);
  let stdout = "";
  let stderr = "";

  proc.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  proc.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

  proc.on("error", (err) => {
    res.status(500).json({
      ok: false,
      error: `Could not execute ${BIN_NAME}: ${err.message}. Compile it first with 'make cli'.`
    });
  });

  proc.on("close", (code) => {
    if (code !== 0 && !stdout.trim()) {
      return res.status(500).json({ ok: false, error: stderr.trim() || "CLI exited with error." });
    }
    try {
      res.json(JSON.parse(stdout));
    } catch {
      res.status(500).json({ ok: false, error: "Invalid JSON returned by C backend." });
    }
  });

  proc.stdin.write(JSON.stringify(req.body || {}));
  proc.stdin.end();
});

app.listen(PORT, () => {
  console.log(`CPU Scheduler Simulator fallback server running at http://localhost:${PORT}`);
});
