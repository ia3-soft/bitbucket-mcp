// Quick smoke test: spawn the MCP, send initialize + tools/list, print response.
import { spawn } from "node:child_process";

const proc = spawn(process.execPath, ["dist/index.js"], {
  env: {
    ...process.env,
    BITBUCKET_EMAIL: process.env.BITBUCKET_EMAIL ?? "smoke@example.com",
    BITBUCKET_API_TOKEN: process.env.BITBUCKET_API_TOKEN ?? "fake-token",
    BITBUCKET_WORKSPACE: process.env.BITBUCKET_WORKSPACE ?? "smoke",
  },
  stdio: ["pipe", "pipe", "pipe"],
});

let buf = "";
proc.stdout.on("data", (chunk) => {
  buf += chunk.toString();
  for (const line of buf.split("\n")) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id === 2) {
        const names = (msg.result?.tools ?? []).map((t) => t.name);
        console.log(`Registered ${names.length} tools:`);
        for (const n of names) console.log(`  - ${n}`);
        proc.kill();
        process.exit(0);
      }
    } catch {
      /* partial line, keep buffering */
    }
  }
});
proc.stderr.on("data", (c) => process.stderr.write(c));

const send = (msg) => proc.stdin.write(JSON.stringify(msg) + "\n");
send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "smoke", version: "0.0.0" } },
});
send({ jsonrpc: "2.0", method: "notifications/initialized" });
send({ jsonrpc: "2.0", id: 2, method: "tools/list" });

setTimeout(() => {
  console.error("timeout — no tools/list response");
  proc.kill();
  process.exit(1);
}, 5000);
