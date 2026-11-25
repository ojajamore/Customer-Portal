# syntax=docker/dockerfile:1
# Two stages: build the admin panel and compile TypeScript with dev dependencies,
# then ship a runtime image that only contains production dependencies and runs as node.

FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee AS build
WORKDIR /opt/app
ENV NODE_ENV=production \
    STRAPI_TELEMETRY_DISABLED=true \
    NODE_OPTIONS=--max-old-space-size=2048

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee AS runtime
WORKDIR /opt/app
ENV NODE_ENV=production \
    STRAPI_TELEMETRY_DISABLED=true \
    NODE_OPTIONS=--max-old-space-size=1024

COPY --from=build --chown=node:node /opt/app/package.json /opt/app/package-lock.json ./
COPY --from=build --chown=node:node /opt/app/tsconfig.json ./
COPY --from=build --chown=node:node /opt/app/node_modules ./node_modules
# Strapi 5.62 writes the compiled admin panel to dist/build, not build/ (Spike 2).
COPY --from=build --chown=node:node /opt/app/dist ./dist
# Trap (measured): in this production layout `strapi.dirs.dist.root` resolves to the
# app root, so the admin SPA route opens `${dist.root}/build/index.html`. Without
# ./build the route returns 404 (and logs ENOENT on the @strapi/admin fallback).
COPY --from=build --chown=node:node /opt/app/dist/build ./build
# Trap (measured): `strapi start` loads ./config and only accepts .js/.json. If the TS
# sources sit there, it logs "Config file not loaded" and boots with no database config.
# So the compiled copies become ./config, and ./dist keeps the compiled src.
COPY --from=build --chown=node:node /opt/app/dist/config ./config
COPY --from=build --chown=node:node /opt/app/database ./database
COPY --from=build --chown=node:node /opt/app/src ./src
COPY --from=build --chown=node:node /opt/app/public ./public

# Images live outside the image so a rebuild never destroys shopper uploads.
# Strapi must be able to write both this directory and its .strapi cache.
# Only chown what is created here: a recursive chown of /opt/app re-walks
# node_modules and costs ~10 minutes per rebuild on Windows.
RUN mkdir -p /opt/app/private-uploads /opt/app/public/uploads /opt/app/.strapi /opt/app/database/migrations \
    && chown -R node:node /opt/app/private-uploads /opt/app/public/uploads /opt/app/.strapi /opt/app/database

USER node
EXPOSE 1337
CMD ["npm", "run", "start"]
