# Gateway image. Build context is the repo root (see docker-compose.yml) so the
# admin SPA can be built from admin/ in a later sprint.
#
# Skeleton note (T067): admin/ exists but has no package.json yet, so the build
# stage emits a placeholder index.html. Once the Vite + Refine app lands, remove
# the fallback branch and run `npm ci && npm run build` unconditionally.

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS admin-build
WORKDIR /app
COPY admin/ ./
RUN if [ -f package.json ]; then \
      npm ci --no-audit --no-fund \
      && npm run build \
      && rm -rf /out && cp -r dist /out; \
    else \
      echo "admin/ has no package.json yet - emitting placeholder build" \
      && mkdir -p /out \
      && printf '%s\n' \
        '<!doctype html>' \
        '<html lang="en"><head><meta charset="utf-8"><title>Your Voice, Our Shelves</title></head>' \
        '<body><p>Admin console placeholder - the SPA is not built yet.</p></body></html>' \
        > /out/index.html; \
    fi

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
# The official image renders /etc/nginx/templates/*.template through envsubst
# using NGINX_ENVSUBST_FILTER, so origins come from the environment.
COPY gateway/templates/ /etc/nginx/templates/
COPY gateway/snippets/ /etc/nginx/snippets/
COPY --from=admin-build /out /usr/share/nginx/html
