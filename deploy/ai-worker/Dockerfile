FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY docs ./docs
COPY scripts ./scripts
COPY tests/shims ./tests/shims
RUN npm run ai:worker:build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/.ai-worker ./.ai-worker
COPY --from=build /app/docs ./docs
USER node
CMD ["node", ".ai-worker/worker.cjs"]
