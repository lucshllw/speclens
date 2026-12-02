FROM node:22-bookworm-slim AS node-runtime
FROM mcr.microsoft.com/playwright:v1.64.1-noble
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /workspace
RUN npm install --global pnpm@12.14.0
COPY --chown=pwuser:pwuser . .
RUN chown pwuser:pwuser /workspace && mkdir -p /data/screenshots && touch /data/screenshots/.keep && chown -R pwuser:pwuser /data
USER pwuser
RUN pnpm --filter @speclens/api... install --frozen-lockfile
RUN pnpm --filter @speclens/api... build
WORKDIR /workspace/apps/api
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=4310 CHROMIUM_SANDBOX=1
EXPOSE 4310
CMD ["node", "dist/main.js"]
