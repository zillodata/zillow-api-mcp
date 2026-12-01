# Zillow API MCP Server: property data, Zestimates and listings for AI agents

A hosted MCP server and REST API for U.S. residential property data. Ask Claude, ChatGPT, Cursor, VS Code, Gemini CLI or any MCP client for a home's price, Zestimate, rent Zestimate, facts, price history and listing status, or search for-sale, rental and sold listings on a map. Nothing to install or host.

```
https://api.zillodata.com/mcp
```

Sign in with OAuth from your client, or send a `zdk_` API key. New accounts get **100 free credits, no card**. One credit returns one record.

[Website](https://zillodata.com/?utm_source=github-mcp) · [Agents guide](https://zillodata.com/ai-agents/) · [REST quickstart](https://zillodata.com/quickstart/) · [OpenAPI](https://zillodata.com/openapi.json) · [Pricing](https://zillodata.com/pricing/) · [Is there a Zillow API?](https://zillodata.com/zillow-api/)

> ZilloData is an independent service. It is not affiliated with, endorsed by, or sponsored by Zillow Group, Inc. "Zillow" and "Zestimate" are trademarks of Zillow Group, Inc., used here only to describe the data.

## Contents

- [What it does](#what-it-does)
- [Connect in one minute](#connect-in-one-minute)
- [Prompts to try](#prompts-to-try)
- [Tools](#tools)
- [Which tool to use](#which-tool-to-use)
- [Errors and edge cases](#errors-and-edge-cases)
- [Credits, plans and limits](#credits-plans-and-limits)
- [Use the same data from code (REST API)](#use-the-same-data-from-code-rest-api)
- [How this compares to Zillow's own APIs](#how-this-compares-to-zillows-own-apis)
- [FAQ](#faq)
- [Support](#support)

## What it does

| You ask for | The server returns |
|---|---|
| One home by street address or zpid | Price, Zestimate, rent Zestimate, beds, baths, size, lot, year built, status, days on Zillow, HOA, tax rate, last sale and recent price history. Ask for `fields: "all"` to add photos, schools, tax history and the listing agent |
| A home's value | Zestimate, rent Zestimate, tax assessed value and last sold price |
| Homes in an area | For-sale, for-rent or sold listings inside a map bounding box, filtered by bedrooms and price |

All four tools are read-only. They never change anything, so clients that respect MCP tool hints can run them without asking you every time.

## Connect in one minute

| Setting | Value |
|---|---|
| URL | `https://api.zillodata.com/mcp` |
| Transport | Streamable HTTP (no SSE stream) |
| Auth | OAuth 2.1 sign-in, or `Authorization: Bearer zdk_...` |
| Protocol versions | 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26 |

OAuth is the easy path: add the URL, approve the sign-in in your browser, and there is no key to copy. Use a key when your client only reads config files, or for scripts and CI. Create a key at [zillodata.com/signup](https://zillodata.com/signup?utm_source=github-mcp). Keys start with `zdk_`.

### Claude (claude.ai, Claude Desktop, mobile)

Settings → Connectors → Add custom connector → paste `https://api.zillodata.com/mcp` → sign in.

### Claude Code

```bash
claude mcp add --transport http zillodata https://api.zillodata.com/mcp
```

Claude Code opens the sign-in on first use. To use a key instead:

```bash
claude mcp add --transport http zillodata https://api.zillodata.com/mcp \
  --header "Authorization: Bearer $ZILLODATA_KEY"
```

You can also install the [Claude Code plugin](https://github.com/zillodata/zillow-mcp-server), which adds this server plus four skills for the REST API.

### ChatGPT

Add a custom connector with the URL and choose OAuth. Custom connectors depend on your plan and workspace settings.

### Cursor

`~/.cursor/mcp.json` for every project, or `.cursor/mcp.json` for one ([example](examples/cursor.json)):

```json
{
  "mcpServers": {
    "zillodata": {
      "url": "https://api.zillodata.com/mcp"
    }
  }
}
```

Cursor starts the OAuth sign-in. To pin a key, add `"headers": { "Authorization": "Bearer zdk_..." }`. Or use the [one-click install link](https://cursor.com/en/install-mcp?name=zillodata&config=eyJ1cmwiOiJodHRwczovL2FwaS56aWxsb2RhdGEuY29tL21jcCJ9).

### VS Code (GitHub Copilot agent mode)

`.vscode/mcp.json` in the workspace ([example](examples/vscode.json)):

```json
{
  "servers": {
    "zillodata": {
      "type": "http",
      "url": "https://api.zillodata.com/mcp"
    }
  }
}
```

### Windsurf

`~/.codeium/windsurf/mcp_config.json`. Windsurf names the field `serverUrl` ([example](examples/windsurf.json)):

```json
{
  "mcpServers": {
    "zillodata": {
      "serverUrl": "https://api.zillodata.com/mcp",
      "headers": { "Authorization": "Bearer zdk_YOUR_KEY" }
    }
  }
}
```

### Gemini CLI

```bash
gemini extensions install https://github.com/zillodata/zillow-mcp-server
```

Or add it to `~/.gemini/settings.json` with `httpUrl` ([example](examples/gemini-settings.json)).

### Codex

`~/.codex/config.toml` ([example](examples/codex-config.toml)):

```toml
[mcp_servers.zillodata]
url = "https://api.zillodata.com/mcp"
bearer_token_env_var = "ZILLODATA_KEY"
```

### Any other client

Point it at the URL with Streamable HTTP. If it supports OAuth discovery it will find the authorization server from the `401` response. Otherwise send the Bearer header on every request.

### Clients that only run local (stdio) servers

Some clients, and Claude Desktop's config file, only start local servers. This repo includes a small stdio launcher, [`index.js`](index.js), that forwards every message to the hosted endpoint. It has no dependencies and needs Node.js 18 or newer.

`claude_desktop_config.json` ([example](examples/claude-desktop.json)):

```json
{
  "mcpServers": {
    "zillodata": {
      "command": "npx",
      "args": ["-y", "github:zillodata/zillow-api-mcp"],
      "env": { "ZILLODATA_KEY": "zdk_YOUR_KEY" }
    }
  }
}
```

Or run it yourself:

```bash
git clone https://github.com/zillodata/zillow-api-mcp
ZILLODATA_KEY=zdk_YOUR_KEY node zillow-api-mcp/index.js
```

With Docker:

```bash
docker build -t zillow-api-mcp https://github.com/zillodata/zillow-api-mcp.git
docker run -i --rm -e ZILLODATA_KEY=zdk_YOUR_KEY zillow-api-mcp
```

Without `ZILLODATA_KEY`, the launcher still connects and lists the tools, and each tool call returns a message explaining how to get a key. `ZILLODATA_MCP_URL` overrides the endpoint.

## Prompts to try

Paste one into your client. The agent picks the tools. Each prompt shows the calls it makes and what it costs.

**"What's the Zestimate and rent Zestimate for zpid 124840695?"**
One `get_home_value` call, 1 credit.

**"Look up 3524 Gonzales St #1B, Austin, TX 78702. How long has it been listed and what's the price per square foot?"**
One `get_home_by_address` call, 3 credits. With the zpid instead, `get_home_by_zpid` costs 1.

**"Find up to 10 homes for sale in south Austin with at least 3 bedrooms under $700k, then give me the full record for the two cheapest."**
One `find_homes` call with `max_results: 10` (up to 10 credits), then two `get_home_by_zpid` calls with `fields: "all"` (2 credits). About 12 credits.

**"Show me condos that sold recently near downtown Austin and compare each one's Zestimate with its tax assessed value."**
One `find_homes` call with `status: "sold"`. Sold listings already include the Zestimate and assessed value, so no follow-up calls are needed.

**"For zpid 465901896, list the schools and the last three price changes."**
One `get_home_by_zpid` call with `fields: "zpid,schools,priceHistory"`, 1 credit.

## Tools

| Tool | What it returns | Credits |
|---|---|---|
| `get_home_by_address` | Summary or full record for a U.S. street address | 3 |
| `get_home_by_zpid` | Summary or full record for a Zillow property id | 1 |
| `get_home_value` | Zestimate, rent Zestimate, tax assessed value, last sold price | 1 |
| `find_homes` | Listings inside a bounding box, by status, beds and price | 1 per listing |

Every response is JSON. Clients that read `structuredContent` get the object directly, and the same JSON is repeated as a text block for clients that don't. The samples below are trimmed from real calls on 2026-12-01. Prices and estimates change with the market.

### get_home_by_address

Resolves a street address to a property, then returns it.

| Parameter | Type | Required | Notes |
|---|---|---|---|
| `address` | string | yes | Street, city, state and ZIP. Example: `1418 Kestrel Run, Austin, TX 78704` |
| `fields` | string | no | Omit for the summary. `all` for the full record. Or a comma-separated list of paths, such as `zpid,price,schools,taxHistory` |

### get_home_by_zpid

Same output as `get_home_by_address`, for a zpid. It costs 1 credit instead of 3, so use it whenever you already have the id.

| Parameter | Type | Required | Notes |
|---|---|---|---|
| `zpid` | string | yes | Numeric Zillow property id, e.g. `465901896` |
| `fields` | string | no | Same as above |

The summary keeps the fields most questions need, so a single home doesn't flood the agent's context. A full record has several hundred fields.

```json
{
  "data": {
    "zpid": 465901896,
    "address": {
      "streetAddress": "3524 Gonzales St #1B",
      "city": "Austin",
      "state": "TX",
      "zipcode": "78702",
      "neighborhood": "Govalle",
      "county": "Travis County"
    },
    "homeStatus": "FOR_SALE",
    "homeType": "TOWNHOUSE",
    "price": 270200,
    "bedrooms": 4,
    "bathrooms": 4,
    "livingArea": 1925,
    "yearBuilt": 2026,
    "pricePerSquareFoot": 140,
    "daysOnZillow": 51,
    "propertyTaxRate": 1.46,
    "latitude": 30.257547,
    "longitude": -97.70137,
    "photoCount": 21,
    "priceHistory[0]": {
      "date": "2026-10-09T00:00:00.000Z",
      "event": "Listed for sale",
      "price": 270200
    }
  },
  "request_id": "65311c31-8ae6-44a9-b6ef-4853e6892096"
}
```

Fields with no value are left out rather than sent as `null`. This new-construction townhouse has no Zestimate or sale history yet, so those keys are missing. The three most recent price-history entries come back as `priceHistory[0]` to `priceHistory[2]`. Ask for `fields: "priceHistory"` to get the whole history as one array.

### get_home_value

| Parameter | Type | Required | Notes |
|---|---|---|---|
| `zpid` | string | yes | Numeric Zillow property id |

```json
{
  "data": {
    "zestimate": 572300,
    "rent_zestimate": 5444,
    "tax_assessed_value": null,
    "last_sold_price": null,
    "currency": "USD"
  },
  "request_id": "9fd548e5-14b0-4be0-b8cf-ef9ee50450d8"
}
```

This tool always returns all four keys, with `null` where Zillow shows no value. New listings often have no Zestimate yet. A Zestimate is Zillow's automated estimate, not an appraisal.

### find_homes

| Parameter | Type | Required | Notes |
|---|---|---|---|
| `bbox` | string | yes | `west,south,east,north` in decimal degrees. Example: `-97.80,30.22,-97.70,30.30` |
| `status` | string | yes | `for_sale`, `for_rent` or `sold` |
| `beds_min` | integer | no | Minimum bedrooms |
| `price_max` | integer | no | Price ceiling in USD |
| `max_results` | integer | no | 1 to 200, default 20. Each listing returned costs 1 credit, so set this to control cost |
| `fields` | string | no | Omit for compact listings. `all` adds photos and broker details, or pass a list of paths |

```json
{
  "data": [
    {
      "zpid": "124840695",
      "address": {
        "streetAddress": "2300 S 5th St APT E",
        "city": "Austin",
        "state": "TX",
        "zipcode": "78704"
      },
      "homeStatus": "SOLD",
      "homeType": "CONDO",
      "bedrooms": 2,
      "bathrooms": 2.5,
      "livingArea": 1859,
      "daysOnZillow": 7,
      "zestimate": 572300,
      "rentZestimate": 5444,
      "taxAssessedValue": 557521,
      "hdpUrl": "https://www.zillow.com/homedetails/2300-S-5th-St-APT-E-Austin-TX-78704/124840695_zpid/",
      "latitude": 30.244759,
      "longitude": -97.76451
    }
  ],
  "meta": { "count": 1 },
  "request_id": "bc23269d-d277-4ce3-9d08-b9426d3a29a6"
}
```

Listings carry `zpid` as a string, while property records carry it as a number. Compare them as strings.

Need a bounding box for a city? Each page under [zillodata.com/markets](https://zillodata.com/markets/?utm_source=github-mcp) lists one for that city.

## Which tool to use

- **You have a zpid:** `get_home_by_zpid` (1 credit). Don't pay 3 credits to look it up by address again.
- **You only need the value:** `get_home_value`. It's the smallest response.
- **You have an address and no zpid:** `get_home_by_address`. Keep the `zpid` from the answer for follow-up questions.
- **You want candidates in an area:** `find_homes`, then follow up on the few that matter with `get_home_by_zpid`. Search results already include price, beds, baths, size and, for sold homes, the Zestimate, so you often don't need the follow-up.
- **You need photos, schools or tax history:** pass `fields: "all"`, or name just the parts you want to keep the response small.

## Errors and edge cases

Tool failures come back as a normal MCP result with `isError: true` and a one-line reason in the text block, so the agent can read it and react. Only a missing token fails at the HTTP level.

| What happened | What you see | Credits |
|---|---|---|
| No `Authorization` header | HTTP `401` with `WWW-Authenticate`, which starts the OAuth flow in clients that support it | 0 |
| Wrong or revoked key | The connection and `tools/list` still work, because tool metadata is public. The first tool call returns `isError: true` with the key error | 0 |
| Missing argument | `isError: true`, e.g. `Missing required argument: zpid` | 0 |
| Unknown tool name | JSON-RPC error `-32602` | 0 |
| Bad bounding box or status | `isError: true` with the reason (`invalid_bbox`, `invalid_status`) | 0 |
| Address or zpid not found | `isError: true`, `property_not_found` | 1 |
| Search with no results | A normal result with an empty `data` array and a `meta.hint` suggesting how to widen the search | 1 |
| Out of credits | `isError: true` with a link that opens a page to pick a plan or credit pack, no login needed. Show that link to the user | 0 |
| Too many requests | `isError: true`, `rate_limited`. Back off and retry | 0 |
| Upstream lookup failed or timed out | `isError: true`, `property_lookup_failed` or `lookup_timeout`. Retry once | 0 |

The REST API uses the same codes in `{ "error": { "code", "message", "request_id" } }`. The full list is in the [OpenAPI spec](https://zillodata.com/openapi.json).

## Credits, plans and limits

| Plan | Price | Credits | Requests per minute |
|---|---|---|---|
| Free | $0 | 100, once | 20 |
| Monthly | $5 a month | 1,000 a month | 200 |
| Annual | $49 a year | 12,000 up front | 300 |

- 1 credit per record returned. A lookup by street address costs 3, because the address is resolved first.
- Paid credits roll over while the plan is active, and you can buy extra credit packs.
- Rejected requests, rate-limited calls, timeouts and upstream errors are free.
- The same key and the same credits work for MCP and REST.

Current prices are on the [pricing page](https://zillodata.com/pricing/?utm_source=github-mcp).

## Use the same data from code (REST API)

The MCP tools are thin wrappers over the REST API at `https://api.zillodata.com`, which has more endpoints: lookup by Zillow URL, photos, schools, tax history, nearby homes, multi-unit buildings, batch jobs, CSV and NDJSON output, and signed webhooks.

```bash
curl -G https://api.zillodata.com/v1/properties/by-address \
  -H "Authorization: Bearer $ZILLODATA_KEY" \
  --data-urlencode "address=3524 Gonzales St #1B, Austin, TX 78702"
```

```python
import os, requests

r = requests.get(
    "https://api.zillodata.com/v1/properties/124840695/zestimate",
    headers={"Authorization": f"Bearer {os.environ['ZILLODATA_KEY']}"},
    timeout=30,
)
r.raise_for_status()
print(r.json()["data"]["zestimate"])
```

```javascript
const res = await fetch(
  "https://api.zillodata.com/v1/listings?" +
    new URLSearchParams({ bbox: "-97.80,30.22,-97.70,30.30", status: "for_sale", beds_min: "3", max_items: "10" }),
  { headers: { Authorization: `Bearer ${process.env.ZILLODATA_KEY}` } },
);
const { data } = await res.json();
console.log(data.map((h) => `${h.address.streetAddress}: $${h.price}`));
```

More languages and no-code tools: [code guides](https://zillodata.com/guides/?utm_source=github-mcp) for Python, JavaScript, Google Sheets, n8n and more.

## How this compares to Zillow's own APIs

| | Zillow's original public API | Zillow Group APIs today | ZilloData |
|---|---|---|---|
| Status | Retired on 30 September 2021 | Active | Active |
| Who can use it | Anyone with a ZWSID key | Approved businesses and MLS partners, by request or invitation | Anyone. Sign up and get a key |
| MCP server for agents | No | No developer MCP server | Yes, with OAuth |
| Cost to start | Was free | Contract | 100 free credits, no card |

Zillow's connector inside ChatGPT, Claude and Gemini is a consumer app, not a developer API. If you were using the old ZWSID endpoints, the [migration guide](https://zillodata.com/blog/migrate-from-zillow-api/?utm_source=github-mcp) maps each old call and XML field to a ZilloData endpoint and JSON field.

## FAQ

**Is there an official Zillow API?**
Zillow retired its original public API in 2021. Its current APIs are for approved partners. ZilloData is an independent, self-serve way to get the same kind of U.S. home data. More detail: [Is there a Zillow API?](https://zillodata.com/zillow-api/?utm_source=github-mcp)

**Do I need an API key for the MCP server?**
Not with OAuth. Clients like Claude, ChatGPT, Cursor and Claude Code open a sign-in page and handle the token. Use a `zdk_` key for config-file setups, scripts and CI.

**Does it cover homes that aren't for sale?**
Yes. Any U.S. home with a Zillow page can be looked up by address or zpid, listed or not.

**Can it get Zestimates in bulk?**
Through the REST API, yes. Send up to 200 Zillow URLs or addresses to `POST /v1/properties/batch` and collect the results by polling the job or with a signed webhook.

**What isn't covered?**
Non-U.S. property, commercial real estate, MLS-licensed IDX display and owner contact details.

**How long does an OAuth sign-in last?**
About a year. The token works like an API key, shows up in your dashboard key list, and can be revoked there at any time.

**Does it work with LangChain, n8n or other agent frameworks?**
Anything that speaks MCP over Streamable HTTP works. For frameworks without MCP, call the REST API directly.

## Support

- Email: support@zillodata.com
- Docs: [zillodata.com/ai-agents](https://zillodata.com/ai-agents/?utm_source=github-mcp)
- Machine-readable docs for agents: [llms.txt](https://zillodata.com/llms.txt) · [agents.md](https://zillodata.com/agents.md)
- Issues and suggestions: open an issue in this repo

## License

The documentation and examples in this repository are MIT licensed. Using the hosted API is subject to the [ZilloData terms](https://zillodata.com/legal/terms/).
