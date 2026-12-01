# Runs the stdio launcher. Pass your key at run time:
#   docker run -i --rm -e ZILLODATA_KEY=zdk_... zillow-api-mcp
FROM node:22-alpine
WORKDIR /app
COPY package.json index.js ./
USER node
ENTRYPOINT ["node", "index.js"]
