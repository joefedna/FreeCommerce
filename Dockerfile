# Runs the store outside Cloudflare, on workerd, the open-source runtime of Cloudflare Workers.
# See "Railway or your own server" in README.md.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && node docker/config.mjs \
  && cp "$(node -p "require('workerd').default")" /usr/local/bin/workerd

FROM debian:bookworm-slim
# workerd checks the certificates of payment gateways with these.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/workerd /usr/local/bin/workerd
COPY --from=build /app/dist /store
COPY LICENSE NOTICE.md /usr/share/doc/freecommerce/
COPY docker/start.sh /usr/local/bin/start-store
# Everything the store keeps is here: the database, photos and files.
RUN mkdir /data
EXPOSE 8080
CMD ["start-store"]
