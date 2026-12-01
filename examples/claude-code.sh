#!/bin/sh
# OAuth sign-in on first use:
claude mcp add --transport http zillodata https://api.zillodata.com/mcp

# Or with an API key from https://zillodata.com/signup:
# claude mcp add --transport http zillodata https://api.zillodata.com/mcp \
#   --header "Authorization: Bearer $ZILLODATA_KEY"
