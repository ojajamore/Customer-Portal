FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS admin-build
WORKDIR /app
COPY admin/package.json admin/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY admin/ ./
COPY contracts/ /contracts/
RUN npm run build \
    && rm -rf /out \
    && cp -r dist /out

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
# The official image renders /etc/nginx/templates/*.template through envsubst
# using NGINX_ENVSUBST_FILTER, so origins come from the environment.
COPY gateway/templates/ /etc/nginx/templates/
COPY gateway/snippets/ /etc/nginx/snippets/
COPY --from=admin-build /out /usr/share/nginx/html
