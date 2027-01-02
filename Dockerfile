# syntax=docker/dockerfile:1

# CityLens is a fully client-side app: the browser reads and parses the CityGML
# files, nothing is uploaded. The container only has to serve the built static
# site, so the runtime image is a small nginx.

# ---- Build stage: turn the Vite + Three.js sources into a static site ----
# node:22 matches the "engines" range in package.json.
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first so a code-only change reuses this cached layer.
# Dev dependencies are kept on purpose: the build tool (vite) is a devDependency.
COPY package.json package-lock.json ./
RUN npm ci

# Build into dist/. No SITE_URL / CF_BEACON_TOKEN here, so the image ships the
# plain build (canonical links and the analytics beacon are added only when
# those are set — see the "Publishing" section of the README).
COPY . .
RUN npm run build

# ---- Runtime stage: a small nginx serving the static site ----
FROM nginx:1.27-alpine

# Static-site tuning: gzip text assets, cache the hashed bundles, no long cache
# for the HTML pages.
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
