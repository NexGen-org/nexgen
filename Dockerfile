# Local only. No runtime secret or cloud deployment.
FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack pnpm install --prod --frozen-lockfile
COPY apps/engine-worker ./apps/engine-worker
COPY packages ./packages
USER node
EXPOSE 8787
CMD ["node", "--experimental-strip-types", "apps/engine-worker/src/local/main.ts"]
