#!/usr/bin/env node
// Zillow API MCP server (ZilloData)
//
// An MCP server that runs on your machine over stdio. Each tool is defined
// here and calls the ZilloData REST API (https://api.zillodata.com/v1) with
// your API key. No dependencies; needs Node.js 18 or newer.
//
//   ZILLODATA_KEY      your zdk_ API key (needed for tool calls only)
//   ZILLODATA_API_URL  optional, defaults to https://api.zillodata.com
//
// tools/list, prompts and resources work without a key, so a client can see
// what the server offers before you sign up.

import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";

export const VERSION = "2.0.0";
const API_URL = (process.env.ZILLODATA_API_URL || "https://api.zillodata.com").replace(/\/+$/, "");
const SIGNUP_URL = "https://zillodata.com/signup?utm_source=mcp-stdio";
const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

function apiKey() {
  return (process.env.ZILLODATA_KEY || process.env.ZILLODATA_API_KEY || "").trim();
}

// ---------------------------------------------------------------------------
// Reference values, shared by tool schemas and resources
// ---------------------------------------------------------------------------

export const LISTING_STATUS = ["for_sale", "for_rent", "sold"];
export const PROPERTY_STATUS = ["FOR_SALE", "RECENTLY_SOLD", "FOR_RENT"];
export const HOME_TYPES = ["house", "condo", "townhouse", "multi_family", "manufactured", "lot", "apartment"];
export const DAYS_ON_ZILLOW = ["1", "7", "14", "30", "90", "6m", "12m", "24m", "36m"];

// Fields returned for a property when `fields` is omitted. A full record has
// several hundred fields; this keeps what most questions need.
export const PROPERTY_SUMMARY_FIELDS = [
  "zpid", "address", "hdpUrl", "homeStatus", "homeType", "price", "zestimate",
  "rentZestimate", "bedrooms", "bathrooms", "livingArea", "lotSize", "lotArea", "yearBuilt",
  "pricePerSquareFoot", "daysOnZillow", "monthlyHoaFee", "propertyTaxRate",
  "taxAnnualAmount", "taxAssessedValue", "lastSoldPrice", "dateSold",
  "latitude", "longitude", "photoCount",
];

// Fields kept for each search result when `fields` is omitted.
export const LISTING_SUMMARY_FIELDS = [
  "zpid", "address", "price", "homeStatus", "homeType", "bedrooms", "bathrooms",
  "livingArea", "daysOnZillow", "zestimate", "rentZestimate", "taxAssessedValue",
  "hdpUrl", "latitude", "longitude",
];

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const ZPID = { type: "string", description: "Numeric Zillow property id (zpid), e.g. \"124840695\". Every property result includes it." };
const FIELDS = {
  type: "string",
  description:
    "Optional. Omit for a compact summary (address, price, Zestimate, rent Zestimate, beds, baths, size, lot, year built, status, HOA, taxes, last sale). " +
    "\"all\" returns the full record (photos, schools, price and tax history, agent and every fact). " +
    "Or a comma-separated list of paths: dots reach into objects and [n] picks an array item, e.g. \"zpid,price,address.city,schools\".",
};

const readOnly = (title) => ({ title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });

function subResource(name, title, path, description) {
  return {
    name,
    title,
    description: `${description} Costs 1 credit.`,
    inputSchema: { type: "object", properties: { zpid: ZPID }, required: ["zpid"], additionalProperties: false },
    annotations: readOnly(title),
    run: (a) => ({ path: `/v1/properties/${zpidOf(a)}/${path}` }),
  };
}

export const TOOLS = [
  {
    name: "get_property_by_address",
    title: "Home details from a street address",
    description:
      "Find a U.S. home from its street address and return its details: price, Zestimate, rent Zestimate, beds, baths, size, year built, status, taxes and last sale by default, or the full record with `fields`. Costs 3 credits because the address is resolved first; use get_property_by_zpid when you already have the zpid.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Street, city, state and ZIP, e.g. \"2300 S 5th St APT E, Austin, TX 78704\"." },
        status: { type: "string", enum: PROPERTY_STATUS, description: "Optional hint when an address has several listings. Default FOR_SALE." },
        fields: FIELDS,
      },
      required: ["address"],
      additionalProperties: false,
    },
    annotations: readOnly("Home details from a street address"),
    run: (a) => ({
      path: "/v1/properties/by-address",
      query: { address: req(a, "address"), status: a.status, fields: fieldsParam(a.fields) },
    }),
  },
  {
    name: "get_property_by_zpid",
    title: "Home details from a zpid",
    description:
      "Return a U.S. home's details from its Zillow property id. Same output as get_property_by_address for a third of the cost. Costs 1 credit.",
    inputSchema: { type: "object", properties: { zpid: ZPID, fields: FIELDS }, required: ["zpid"], additionalProperties: false },
    annotations: readOnly("Home details from a zpid"),
    run: (a) => ({ path: `/v1/properties/${zpidOf(a)}`, query: { fields: fieldsParam(a.fields) } }),
  },
  {
    name: "get_property_by_url",
    title: "Home details from a Zillow link",
    description:
      "Return a home's details from a zillow.com home page link (/homedetails/...). Handy when a user pastes a link. Costs 1 credit.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "A zillow.com property link, e.g. \"https://www.zillow.com/homedetails/2300-S-5th-St-APT-E-Austin-TX-78704/124840695_zpid/\"." },
        status: { type: "string", enum: PROPERTY_STATUS, description: "Optional. Default FOR_SALE." },
        fields: FIELDS,
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: readOnly("Home details from a Zillow link"),
    run: (a) => ({ path: "/v1/properties/by-url", query: { url: req(a, "url"), status: a.status, fields: fieldsParam(a.fields) } }),
  },
  subResource(
    "get_home_value",
    "Zestimate and rent estimate",
    "zestimate",
    "Return the Zestimate (Zillow's automated value estimate, not an appraisal), rent Zestimate, tax assessed value and last sold price. Values Zillow doesn't show come back as null.",
  ),
  subResource("get_price_history", "Price history", "price-history", "Return every price event Zillow shows for the home: listings, price cuts, sales and rentals, with dates."),
  subResource("get_tax_history", "Property tax history", "tax-history", "Return the yearly tax paid and assessed value."),
  subResource("get_schools", "Assigned and nearby schools", "schools", "Return nearby schools with grades, distance in miles and GreatSchools rating."),
  subResource("get_nearby_homes", "Nearby homes", "nearby", "Return homes near this one, for quick comparisons."),
  subResource("get_photos", "Listing photos", "photos", "Return the listing's photo URLs, with counts and whether it has a 3D tour or video."),
  subResource("get_listing_agent", "Listing agent and broker", "agent", "Return the listing agent and broker shown on the listing, with the MLS attribution."),
  subResource("get_open_houses", "Open house schedule", "open-houses", "Return upcoming open houses and tour options."),
  {
    name: "search_listings",
    title: "Search homes in a map area",
    description:
      "Search for-sale, for-rent or recently sold homes inside a map bounding box, with filters for price, beds, baths, size, year built, home type and days listed. Returns compact rows unless you pass `fields`. Costs 1 credit per home returned, so set max_results. Follow up on a result with its zpid.",
    inputSchema: {
      type: "object",
      properties: {
        bbox: { type: "string", description: "Map area as \"west,south,east,north\" in decimal degrees, e.g. \"-97.80,30.22,-97.70,30.30\" for central Austin." },
        status: { type: "string", enum: LISTING_STATUS, description: "Which homes to search. Default for_sale." },
        price_min: { type: "integer", minimum: 0, description: "Minimum price in USD (monthly rent for for_rent)." },
        price_max: { type: "integer", minimum: 0, description: "Maximum price in USD (monthly rent for for_rent)." },
        beds_min: { type: "integer", minimum: 0 },
        beds_max: { type: "integer", minimum: 0 },
        baths_min: { type: "number", minimum: 0 },
        sqft_min: { type: "integer", minimum: 0 },
        sqft_max: { type: "integer", minimum: 0 },
        year_built_min: { type: "integer" },
        home_types: { type: "array", items: { type: "string", enum: HOME_TYPES }, description: "Limit to these home types." },
        days_on_zillow: { type: "string", enum: DAYS_ON_ZILLOW, description: "Only homes listed within this window (days, or months with m)." },
        max_results: { type: "integer", minimum: 1, maximum: 200, description: "Most homes to return, 1 to 200. Default 20. Each costs 1 credit." },
        fields: {
          type: "string",
          description: "Optional. Omit for compact rows (zpid, address, price, status, type, beds, baths, size, days on Zillow, Zestimate, rent Zestimate, assessed value, link, coordinates). \"all\" keeps everything, including photos. Or a comma-separated list of top-level fields.",
        },
      },
      required: ["bbox"],
      additionalProperties: false,
    },
    annotations: readOnly("Search homes in a map area"),
    run: (a) => {
      const bbox = req(a, "bbox");
      if (bbox.split(",").length !== 4 || bbox.split(",").some((n) => Number.isNaN(Number(n)))) {
        throw new ToolInputError("bbox must be four numbers: west,south,east,north");
      }
      const max = Math.min(200, Math.max(1, Math.trunc(Number(a.max_results ?? 20)) || 20));
      return {
        path: "/v1/listings",
        query: {
          bbox,
          status: a.status || "for_sale",
          price_min: a.price_min,
          price_max: a.price_max,
          beds_min: a.beds_min,
          beds_max: a.beds_max,
          baths_min: a.baths_min,
          sqft_min: a.sqft_min,
          sqft_max: a.sqft_max,
          year_built_min: a.year_built_min,
          home_types: Array.isArray(a.home_types) && a.home_types.length ? a.home_types.join(",") : undefined,
          days_on_zillow: a.days_on_zillow,
          max_items: max,
        },
        project: typeof a.fields === "string" ? a.fields.trim() : "",
      };
    },
  },
  {
    name: "get_account",
    title: "Your plan and credits",
    description: "Return your ZilloData plan, credit balance and rate limit. Free.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: readOnly("Your plan and credits"),
    run: () => ({ path: "/v1/me" }),
  },
];

class ToolInputError extends Error {}

function req(args, name) {
  const v = args[name];
  if (v === undefined || v === null || String(v).trim() === "") throw new ToolInputError(`Missing required argument: ${name}`);
  return String(v).trim();
}

function zpidOf(args) {
  const z = req(args, "zpid");
  if (!/^\d+$/.test(z)) throw new ToolInputError("zpid must be numeric, e.g. \"124840695\"");
  return z;
}

function fieldsParam(fields) {
  const f = typeof fields === "string" ? fields.trim() : "";
  if (f.toLowerCase() === "all") return undefined;
  return f || PROPERTY_SUMMARY_FIELDS.join(",");
}

export function pick(item, fields) {
  if (!item || typeof item !== "object") return item;
  const out = {};
  for (const f of fields) if (item[f] !== undefined) out[f] = item[f];
  return out;
}

// ---------------------------------------------------------------------------
// REST calls
// ---------------------------------------------------------------------------

export async function callTool(name, args = {}, fetchImpl = fetch) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { unknown: true };

  let spec;
  try {
    spec = tool.run(args || {});
  } catch (err) {
    if (err instanceof ToolInputError) return toolError(err.message);
    throw err;
  }

  const key = apiKey();
  if (!key) {
    return toolError(
      `ZILLODATA_KEY is not set. Create a free key (100 credits, no card) at ${SIGNUP_URL}, then add it to this server's environment as ZILLODATA_KEY.`,
    );
  }

  const url = new URL(API_URL + spec.path);
  for (const [k, v] of Object.entries(spec.query || {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }

  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "User-Agent": `zillow-api-mcp/${VERSION}`,
        "X-ZD-Tool": name,
        "X-ZD-Client": "zillow-api-mcp-stdio",
      },
    });
  } catch (err) {
    return toolError(`Could not reach ${API_URL}: ${err.message}. Check your connection and try again.`);
  }

  let body;
  try {
    body = await res.json();
  } catch {
    return toolError(`Unexpected response from the API (HTTP ${res.status}).`);
  }

  if (!res.ok || body?.error) {
    const e = body?.error || {};
    let text = `${e.code || `http_${res.status}`}: ${e.message || "Request failed"}`;
    const upgrade = e.details?.upgrade_url;
    if (upgrade) text += ` Add credits here (no login needed): ${upgrade}`;
    if (e.request_id || body?.request_id) text += ` (request_id ${e.request_id || body.request_id})`;
    return toolError(text);
  }

  if (spec.project !== undefined && Array.isArray(body.data) && spec.project.toLowerCase() !== "all") {
    const fields = spec.project ? spec.project.split(",").map((s) => s.trim()).filter(Boolean) : LISTING_SUMMARY_FIELDS;
    body.data = body.data.map((item) => pick(item, fields));
  }

  const charged = res.headers.get("x-credits-charged");
  const remaining = res.headers.get("x-credits-remaining");
  if (charged !== null || remaining !== null) {
    body.credits = {
      ...(charged !== null ? { charged: Number(charged) } : {}),
      ...(remaining !== null ? { remaining_estimate: Number(remaining) } : {}),
    };
  }

  return { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body, isError: false };
}

function toolError(text) {
  return { content: [{ type: "text", text }], isError: true };
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

export const PROMPTS = [
  {
    name: "value_a_home",
    title: "Value a home",
    description: "Look up a home and summarize its value, rent estimate and recent price changes.",
    arguments: [{ name: "home", description: "A street address, zpid or zillow.com link", required: true }],
    render: ({ home }) =>
      `Look up this home: ${home}\n\n` +
      "Use get_property_by_zpid if it is a number, get_property_by_url if it is a zillow.com link, otherwise get_property_by_address. " +
      "Then call get_home_value and get_price_history with its zpid. Report the list price (if listed), Zestimate, rent Zestimate, " +
      "price per square foot, and the last three price events. Say plainly that a Zestimate is an estimate, not an appraisal.",
  },
  {
    name: "find_homes",
    title: "Find homes in an area",
    description: "Search an area for homes that match a budget and size, then shortlist the best few.",
    arguments: [
      { name: "area", description: "A neighborhood, city or ZIP, e.g. \"East Austin, TX\"", required: true },
      { name: "budget", description: "Maximum price in USD", required: false },
      { name: "beds", description: "Minimum bedrooms", required: false },
      { name: "status", description: "for_sale, for_rent or sold (default for_sale)", required: false },
    ],
    render: ({ area, budget, beds, status }) =>
      `Find ${status || "for_sale"} homes in ${area}` +
      (budget ? ` up to $${budget}` : "") +
      (beds ? ` with at least ${beds} bedrooms` : "") +
      ".\n\nWork out a tight bounding box (west,south,east,north) for the area, then call search_listings with max_results 15. " +
      "Shortlist the five best matches in a table with address, price, beds, baths, square feet, days on Zillow and the Zillow link. " +
      "Only call get_property_by_zpid for a home the user asks about.",
  },
  {
    name: "compare_homes",
    title: "Compare homes",
    description: "Compare two to five homes side by side on price, value, size, schools and taxes.",
    arguments: [{ name: "homes", description: "Comma-separated zpids, addresses or zillow.com links", required: true }],
    render: ({ homes }) =>
      `Compare these homes: ${homes}\n\n` +
      "Fetch each one (by zpid when you have it, since addresses cost 3 credits), then get_schools for each. " +
      "Show one table with price, Zestimate, rent Zestimate, price per square foot, beds, baths, size, year built, annual tax and the best-rated nearby school. " +
      "Finish with two sentences on which looks like the better value and why.",
  },
];

// ---------------------------------------------------------------------------
// Resources (static reference data, free and readable without a key)
// ---------------------------------------------------------------------------

export const RESOURCES = [
  {
    uri: "zillodata://reference/credit-costs",
    name: "credit-costs",
    title: "Credit cost of each tool",
    mimeType: "application/json",
    data: () => ({
      note: "1 credit returns 1 record. Rejected requests, rate-limited calls, timeouts and upstream errors are free. A property lookup that finds nothing costs 1 credit.",
      tools: Object.fromEntries(
        TOOLS.map((t) => [t.name, t.name === "get_property_by_address" ? 3 : t.name === "search_listings" ? "1 per home returned" : t.name === "get_account" ? 0 : 1]),
      ),
      plans: [
        { plan: "Free", price_usd: 0, credits: "100 once", requests_per_minute: 20 },
        { plan: "Monthly", price_usd: 5, credits: "1,000 a month", requests_per_minute: 200 },
        { plan: "Annual", price_usd: 49, credits: "12,000 up front", requests_per_minute: 300 },
      ],
      pricing_page: "https://zillodata.com/pricing/",
    }),
  },
  {
    uri: "zillodata://reference/search-filters",
    name: "search-filters",
    title: "Accepted values for search_listings",
    mimeType: "application/json",
    data: () => ({ status: LISTING_STATUS, home_types: HOME_TYPES, days_on_zillow: DAYS_ON_ZILLOW, max_results: { min: 1, max: 200, default: 20 } }),
  },
  {
    uri: "zillodata://reference/property-fields",
    name: "property-fields",
    title: "Fields in a property summary, and how to ask for more",
    mimeType: "application/json",
    data: () => ({
      summary_fields: PROPERTY_SUMMARY_FIELDS,
      search_row_fields: LISTING_SUMMARY_FIELDS,
      full_record: "Pass fields: \"all\" for the full record (several hundred fields).",
      custom: "Pass a comma-separated list of paths. Dots reach into objects and [n] picks an array item, e.g. \"zpid,price,address.city,priceHistory[0].price\".",
      property_status: PROPERTY_STATUS,
    }),
  },
  {
    uri: "zillodata://reference/error-codes",
    name: "error-codes",
    title: "Error codes and what to do",
    mimeType: "application/json",
    data: () => ({
      format: "Tool errors come back with isError: true and text \"<code>: <message>\".",
      codes: {
        missing_api_key: "Set ZILLODATA_KEY.",
        invalid_api_key: "The key is wrong or revoked. Create a new one in the dashboard.",
        out_of_credits: "Show the user the link in the message. It opens a page to buy credits or a plan, no login needed.",
        property_not_found: "No home matched. Check the address or zpid. Costs 1 credit.",
        invalid_bbox: "Use west,south,east,north with west < east and south < north.",
        invalid_zpid: "zpid must be numeric.",
        invalid_address: "Include street, city, state and ZIP.",
        rate_limited: "Wait a few seconds and retry.",
        property_lookup_failed: "Upstream lookup failed. Retry once.",
        lookup_timeout: "Upstream lookup timed out. Retry once.",
      },
      reference: "https://zillodata.com/openapi.json",
    }),
  },
];

// ---------------------------------------------------------------------------
// JSON-RPC over stdio
// ---------------------------------------------------------------------------

const INSTRUCTIONS =
  "Zillow property data for U.S. homes. Prefer get_property_by_zpid (1 credit) over get_property_by_address (3 credits) once you have a zpid. " +
  "Use get_home_value for valuation only. Use search_listings with a bounding box to find homes and set max_results, because each home returned costs 1 credit. " +
  "Read zillodata://reference/search-filters for accepted filter values. A Zestimate is an estimate, not an appraisal.";

export async function handle(message, fetchImpl = fetch) {
  const { id, method, params = {} } = message || {};
  const isNotification = id === undefined || id === null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, msg) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message: msg } });

  if (typeof method !== "string") return isNotification ? null : fail(-32600, "Invalid request");
  if (method.startsWith("notifications/")) return null;

  switch (method) {
    case "initialize": {
      const requested = params.protocolVersion;
      return ok({
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        serverInfo: { name: "zillow-api-mcp", title: "Zillow API MCP Server (ZilloData)", version: VERSION, websiteUrl: "https://zillodata.com" },
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
    case "tools/call": {
      const result = await callTool(String(params.name ?? ""), params.arguments || {}, fetchImpl);
      if (result.unknown) return fail(-32602, `Unknown tool: ${params.name}`);
      return ok(result);
    }
    case "prompts/list":
      return ok({ prompts: PROMPTS.map(({ render, ...p }) => p) });
    case "prompts/get": {
      const p = PROMPTS.find((x) => x.name === params.name);
      if (!p) return fail(-32602, `Unknown prompt: ${params.name}`);
      const args = params.arguments || {};
      for (const a of p.arguments) if (a.required && !args[a.name]) return fail(-32602, `Missing required argument: ${a.name}`);
      return ok({ description: p.description, messages: [{ role: "user", content: { type: "text", text: p.render(args) } }] });
    }
    case "resources/list":
      return ok({ resources: RESOURCES.map(({ data, ...r }) => r) });
    case "resources/templates/list":
      return ok({ resourceTemplates: [] });
    case "resources/read": {
      const r = RESOURCES.find((x) => x.uri === params.uri);
      if (!r) return fail(-32002, `Resource not found: ${params.uri}`);
      return ok({ contents: [{ uri: r.uri, mimeType: r.mimeType, text: JSON.stringify(r.data(), null, 2) }] });
    }
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${method}`);
  }
}

function serve() {
  const write = (m) => process.stdout.write(JSON.stringify(m) + "\n");
  let queue = Promise.resolve();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on("line", (line) => {
    const text = line.trim();
    if (!text) return;
    queue = queue.then(async () => {
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
        return;
      }
      const batch = Array.isArray(msg) ? msg : [msg];
      for (const m of batch) {
        try {
          const reply = await handle(m);
          if (reply) write(reply);
        } catch (err) {
          process.stderr.write(`[zillow-api-mcp] ${err.stack || err}\n`);
          if (m && m.id !== undefined && m.id !== null) write({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "Internal error" } });
        }
      }
    });
  });
  rl.on("close", () => queue.finally(() => process.exit(0)));

  if (!apiKey()) process.stderr.write(`[zillow-api-mcp] ZILLODATA_KEY is not set: tools are listed, and calls will ask for a key (${SIGNUP_URL}).\n`);
}

// Run when executed directly (including through npx or a symlinked bin).
const isMain = (() => {
  try {
    return process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) serve();
