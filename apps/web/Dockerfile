FROM node:22-bookworm-slim
WORKDIR /workspace
RUN npm install --global pnpm@12.14.0
COPY --chown=node:node . .
RUN chown node:node /workspace
USER node
RUN pnpm --filter @speclens/web... install --frozen-lockfile
RUN pnpm --filter @speclens/web... build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@speclens/web", "start", "--hostname", "0.0.0.0"]
