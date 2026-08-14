# Optional — only needed if you want synthetic checks (ENABLE_SYNTHETIC_CHECKS=true)
# to actually work. Render's native Node buildpack can't grant root access
# needed for Playwright's system dependencies, so `npx playwright install
# --with-deps` fails there (it needs apt-get, which needs root).
#
# This builds from a plain Node image instead of Microsoft's pre-built
# Playwright image — that avoids depending on mcr.microsoft.com's registry
# being reachable at all (it failed to resolve during a real build attempt:
# "connection reset by peer"). A Docker build runs as root by default, so
# --with-deps' own apt-get install works fine here without needing a
# specialized base image.
#
# To use this: in Render, change this service's Environment from "Node" to
# "Docker" (Settings → Environment), point it at this Dockerfile, keep
# everything else (env vars, database) the same.

FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm install
RUN npx playwright install --with-deps chromium

COPY . .
RUN npm run build

EXPOSE 10000
ENV PORT=10000

CMD ["sh", "-c", "npm run migrate && npm start"]
