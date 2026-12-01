#!/usr/bin/env node
// Zillow API MCP server (ZilloData), stdio launcher.
//
// Some MCP clients only start local servers over stdio. This launcher is that
// local server: it reads JSON-RPC messages from stdin, forwards each one to the
// hosted ZilloData MCP endpoint over Streamable HTTP, and writes the replies to
// stdout. It has no dependencies and needs Node.js 18 or newer.
//
//   ZILLODATA_KEY   your zdk_ API key (required for tool calls)
//   ZILLODATA_MCP_URL  optional, defaults to https://api.zillodata.com/mcp
//
// Tool metadata is public, so `initialize`, `tools/list` and `ping` work
// without a key. A tool call without a key returns a clear error instead of
// failing the whole connection.

import { createInterface } from "node:readline";

const ENDPOINT = process.env.ZILLODATA_MCP_URL || "https://api.zillodata.com/mcp";
const KEY = (process.env.ZILLODATA_KEY || process.env.ZILLODATA_API_KEY || "").trim();
const VERSION = "1.0.0";
const SIGNUP_URL = "https://zillodata.com/signup?utm_source=mcp-stdio";

// Methods that only read public server metadata.
const DISCOVERY = new Set(["initialize", "ping", "tools/list", "server/discover"]);

let protocolVersion = null; // set from the initialize reply, sent on later requests

function write(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function log(text) {
  process.stderr.write(`[zillow-api-mcp] ${text}\n`);
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function toolError(id, text) {
  return {
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text }], isError: true },
  };
}

async function forward(message) {
  const method = typeof message.method === "string" ? message.method : "";
  const isRequest = message.id !== undefined && message.id !== null && method !== "";
  const isNotification = message.id === undefined && method !== "";

  if (!KEY && isRequest && !DISCOVERY.has(method)) {
    if (method === "tools/call") {
      write(
        toolError(
          message.id,
          `ZILLODATA_KEY is not set. Create a free key (100 credits, no card) at ${SIGNUP_URL}, then add it to this server's environment as ZILLODATA_KEY.`,
        ),
      );
    } else {
      write(rpcError(message.id, -32001, "ZILLODATA_KEY is not set"));
    }
    return;
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    // Without a key, discovery calls still need a Bearer header to pass the
    // endpoint's auth gate. The server only checks the token on tool calls.
    Authorization: `Bearer ${KEY || "anonymous-stdio-discovery"}`,
    "User-Agent": `zillow-api-mcp-stdio/${VERSION}`,
  };
  if (protocolVersion && method !== "initialize") headers["MCP-Protocol-Version"] = protocolVersion;

  let res;
  try {
    res = await fetch(ENDPOINT, { method: "POST", headers, body: JSON.stringify(message) });
  } catch (err) {
    log(`network error: ${err.message}`);
    if (isRequest) write(rpcError(message.id, -32603, `Could not reach ${ENDPOINT}: ${err.message}`));
    return;
  }

  if (res.status === 202 || isNotification) return; // notifications get no reply

  const body = await res.text();
  const type = res.headers.get("content-type") || "";

  if (type.includes("text/event-stream")) {
    // Not used by the hosted server today, but handled in case it streams.
    for (const line of body.split("\n")) {
      if (line.startsWith("data:")) {
        const data = line.slice(5).trim();
        if (data) emit(data, message);
      }
    }
    return;
  }

  if (!body) {
    if (isRequest) write(rpcError(message.id, -32603, `Empty response (HTTP ${res.status})`));
    return;
  }

  if (!res.ok && !body.trim().startsWith('{"jsonrpc"')) {
    // HTTP-level errors (for example 401 with a revoked key) come back as
    // {"error":{"code","message"}}. Turn them into a JSON-RPC error.
    let detail = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(body);
      detail = parsed?.error?.message || parsed?.error?.code || detail;
    } catch {}
    if (isRequest) {
      if (method === "tools/call") write(toolError(message.id, `Error: ${detail}`));
      else write(rpcError(message.id, -32603, detail));
    }
    return;
  }

  emit(body, message);
}

function emit(text, request) {
  let reply;
  try {
    reply = JSON.parse(text);
  } catch {
    log(`unparseable reply: ${text.slice(0, 200)}`);
    if (request.id !== undefined) write(rpcError(request.id, -32700, "Unparseable reply from server"));
    return;
  }
  if (request.method === "initialize" && reply?.result?.protocolVersion) {
    protocolVersion = reply.result.protocolVersion;
  }
  write(reply);
}

// Messages are handled one at a time, in order, so replies keep request order.
let queue = Promise.resolve();
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    queue = queue.then(() => write(rpcError(null, -32700, "Parse error")));
    return;
  }
  const batch = Array.isArray(message) ? message : [message];
  for (const item of batch) queue = queue.then(() => forward(item)).catch((err) => log(err.stack || String(err)));
});

rl.on("close", () => {
  queue.finally(() => process.exit(0));
});

if (!KEY) log(`ZILLODATA_KEY is not set: tools are listed but calls will ask for a key (${SIGNUP_URL}).`);
