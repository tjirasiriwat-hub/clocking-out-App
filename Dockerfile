# syntax=docker/dockerfile:1

# ---- build stage: compile better-sqlite3's native addon ---------------------
FROM node:22-bookworm-slim AS build

WORKDIR /app

# Toolchain needed only if a prebuilt binary is unavailable for this platform.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ---- runtime stage ---------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

# Defaults suit the SQLite driver on a mounted volume. For a managed database
# instead, set DB_DRIVER=postgres and DATABASE_URL at run time; /data is then
# unused and the volume can be dropped.
ENV NODE_ENV=production \
    PORT=3000 \
    DB_DRIVER=sqlite \
    DB_FILE=/data/attendance.db

WORKDIR /app

# dumb-init reaps zombies and forwards SIGTERM so shutdown stays clean.
RUN apt-get update \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/node_modules ./node_modules
COPY package.json server.js ./
COPY src ./src
COPY public ./public

# The SQLite file lives on a volume so data survives container replacement.
RUN mkdir -p /data && chown -R node:node /data /app

USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]
