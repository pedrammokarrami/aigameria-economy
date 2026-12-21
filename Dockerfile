FROM node:22-slim

WORKDIR /app
COPY . .
ENV PORT=8080 DATA_DIR=/tmp/aigameria-economy-data
EXPOSE 8080

# Zero npm dependencies: the server runs with Node's own modules.
CMD ["node", "server/index.js"]
