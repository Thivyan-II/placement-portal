# ---- Placement Portal API ----
FROM node:22-alpine AS deps
WORKDIR /app
# bcrypt ships prebuilt binaries for musl; build tools are a fallback only.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY scripts ./scripts
RUN mkdir -p uploads/resumes && chown -R node:node /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/health" || exit 1
CMD ["node", "scripts/start-production.js"]
