FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY TaskFlow-web/package.json TaskFlow-web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1 --fetch-timeout=20000
COPY TaskFlow-web/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4000 HOST=0.0.0.0 WEB_DIST=/app/web ATTACHMENT_DIR=/data/attachments
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --fetch-retries=1 --fetch-timeout=20000
COPY backend/src ./src
COPY backend/migrations ./migrations
COPY --from=web /build/dist ./web
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
