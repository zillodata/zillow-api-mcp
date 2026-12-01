#!/bin/sh
# Local server (13 tools), key from https://zillodata.com/signup:
claude mcp add zillodata -e ZILLODATA_KEY=zdk_YOUR_KEY -- npx -y github:zillodata/zillow-api-mcp

# Or the hosted server with OAuth sign-in, no key:
# claude mcp add --transport http zillodata https://api.zillodata.com/mcp
