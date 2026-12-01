// Run with: node --test
// Uses a fake fetch, so no network access or API key is needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { handle, TOOLS, PROMPTS, RESOURCES } from "../index.js";

const SERVER = fileURLToPath(new URL("../index.js", import.meta.url));

function fakeFetch(status, body, headers = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k) => headers[k.toLowerCase()] ?? null },
      json: async () => body,
    };
  };
  fn.calls = calls;
  return fn;
}

const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, params });

test("initialize advertises tools, prompts and resources", async () => {
  const r = await handle(rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } }));
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.ok(r.result.capabilities.tools && r.result.capabilities.prompts && r.result.capabilities.resources);
  assert.equal(r.result.serverInfo.name, "zillow-api-mcp");
});

test("initialize falls back to a supported version", async () => {
  const r = await handle(rpc("initialize", { protocolVersion: "1999-01-01" }));
  assert.equal(r.result.protocolVersion, "2025-11-25");
});

test("tools/list returns every tool with a schema and read-only hints", async () => {
  const r = await handle(rpc("tools/list"));
  assert.equal(r.result.tools.length, TOOLS.length);
  for (const t of r.result.tools) {
    assert.equal(t.inputSchema.type, "object");
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.run, undefined, "internal run() must not leak");
  }
});

test("tool call without a key explains how to get one", async () => {
  const saved = process.env.ZILLODATA_KEY;
  delete process.env.ZILLODATA_KEY;
  delete process.env.ZILLODATA_API_KEY;
  const fetch = fakeFetch(200, {});
  const r = await handle(rpc("tools/call", { name: "get_home_value", arguments: { zpid: "1" } }), fetch);
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /ZILLODATA_KEY is not set/);
  assert.equal(fetch.calls.length, 0);
  if (saved) process.env.ZILLODATA_KEY = saved;
});

test("property lookup calls the REST API with the summary projection", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const fetch = fakeFetch(200, { data: { zpid: 1, price: 100 }, request_id: "r1" }, { "x-credits-charged": "1", "x-credits-remaining": "99" });
  const r = await handle(rpc("tools/call", { name: "get_property_by_zpid", arguments: { zpid: "124840695" } }), fetch);
  const call = fetch.calls[0];
  assert.equal(call.url.pathname, "/v1/properties/124840695");
  assert.match(call.url.searchParams.get("fields"), /zestimate/);
  assert.equal(call.init.headers.Authorization, "Bearer zdk_test");
  assert.equal(r.result.isError, false);
  assert.deepEqual(r.result.structuredContent.credits, { charged: 1, remaining_estimate: 99 });
});

test("fields: all sends no projection", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const fetch = fakeFetch(200, { data: {} });
  await handle(rpc("tools/call", { name: "get_property_by_address", arguments: { address: "1 Main St, Austin, TX 78701", fields: "all" } }), fetch);
  const url = fetch.calls[0].url;
  assert.equal(url.pathname, "/v1/properties/by-address");
  assert.equal(url.searchParams.get("address"), "1 Main St, Austin, TX 78701");
  assert.equal(url.searchParams.has("fields"), false);
});

test("sub-resource tools map to their REST paths", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const paths = {
    get_home_value: "zestimate",
    get_price_history: "price-history",
    get_tax_history: "tax-history",
    get_schools: "schools",
    get_nearby_homes: "nearby",
    get_photos: "photos",
    get_listing_agent: "agent",
    get_open_houses: "open-houses",
  };
  for (const [name, path] of Object.entries(paths)) {
    const fetch = fakeFetch(200, { data: [] });
    await handle(rpc("tools/call", { name, arguments: { zpid: "42" } }), fetch);
    assert.equal(fetch.calls[0].url.pathname, `/v1/properties/42/${path}`, name);
  }
});

test("search_listings builds the query and trims each row", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const row = { zpid: "1", price: 5, photos: ["a"], brokerName: "x", address: { city: "Austin" } };
  const fetch = fakeFetch(200, { data: [row], meta: { count: 1 } });
  const r = await handle(
    rpc("tools/call", {
      name: "search_listings",
      arguments: { bbox: "-97.8,30.22,-97.7,30.3", beds_min: 3, price_max: 700000, home_types: ["house", "condo"], max_results: 500 },
    }),
    fetch,
  );
  const q = fetch.calls[0].url.searchParams;
  assert.equal(fetch.calls[0].url.pathname, "/v1/listings");
  assert.equal(q.get("status"), "for_sale");
  assert.equal(q.get("beds_min"), "3");
  assert.equal(q.get("home_types"), "house,condo");
  assert.equal(q.get("max_items"), "200");
  assert.deepEqual(r.result.structuredContent.data[0], { zpid: "1", price: 5, address: { city: "Austin" } });
});

test("bad input is rejected before any request", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const fetch = fakeFetch(200, {});
  const a = await handle(rpc("tools/call", { name: "get_schools", arguments: { zpid: "abc" } }), fetch);
  const b = await handle(rpc("tools/call", { name: "search_listings", arguments: { bbox: "1,2,3" } }), fetch);
  const c = await handle(rpc("tools/call", { name: "get_property_by_url", arguments: {} }), fetch);
  for (const r of [a, b, c]) assert.equal(r.result.isError, true);
  assert.equal(fetch.calls.length, 0);
});

test("API errors become readable tool errors, with the checkout link", async () => {
  process.env.ZILLODATA_KEY = "zdk_test";
  const fetch = fakeFetch(402, {
    error: { code: "out_of_credits", message: "No credits left", details: { upgrade_url: "https://zillodata.com/buy/abc" }, request_id: "r9" },
  });
  const r = await handle(rpc("tools/call", { name: "get_home_value", arguments: { zpid: "1" } }), fetch);
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /^out_of_credits: No credits left/);
  assert.match(r.result.content[0].text, /https:\/\/zillodata\.com\/buy\/abc/);
});

test("unknown tool and method return JSON-RPC errors", async () => {
  assert.equal((await handle(rpc("tools/call", { name: "nope" }))).error.code, -32602);
  assert.equal((await handle(rpc("nope/method"))).error.code, -32601);
  assert.equal(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("prompts list and render", async () => {
  const list = await handle(rpc("prompts/list"));
  assert.equal(list.result.prompts.length, PROMPTS.length);
  const got = await handle(rpc("prompts/get", { name: "find_homes", arguments: { area: "East Austin, TX", budget: "500000", beds: "3" } }));
  assert.match(got.result.messages[0].content.text, /East Austin, TX up to \$500000 with at least 3 bedrooms/);
  const missing = await handle(rpc("prompts/get", { name: "value_a_home", arguments: {} }));
  assert.equal(missing.error.code, -32602);
});

test("resources list and read without a key", async () => {
  delete process.env.ZILLODATA_KEY;
  const list = await handle(rpc("resources/list"));
  assert.equal(list.result.resources.length, RESOURCES.length);
  const read = await handle(rpc("resources/read", { uri: "zillodata://reference/search-filters" }));
  const data = JSON.parse(read.result.contents[0].text);
  assert.ok(data.home_types.includes("townhouse"));
  const costs = JSON.parse((await handle(rpc("resources/read", { uri: "zillodata://reference/credit-costs" }))).result.contents[0].text);
  assert.equal(costs.tools.get_property_by_address, 3);
  assert.equal(costs.tools.get_account, 0);
});

test("stdio: the server answers over stdin/stdout in order", async () => {
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, ZILLODATA_KEY: "" } });
  const lines = [];
  child.stdout.setEncoding("utf8");
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      lines.push(JSON.parse(buf.slice(0, i)));
      buf = buf.slice(i + 1);
    }
  });
  const send = (m) => child.stdin.write(JSON.stringify(m) + "\n");
  send(rpc("initialize", { protocolVersion: "2025-06-18" }, 1));
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send(rpc("tools/list", {}, 2));
  child.stdin.write("not json\n");
  send(rpc("ping", {}, 3));
  child.stdin.end();
  await new Promise((resolve) => child.on("exit", resolve));
  assert.deepEqual(lines.map((l) => l.id), [1, 2, null, 3]);
  assert.equal(lines[1].result.tools.length, TOOLS.length);
  assert.equal(lines[2].error.code, -32700);
});
