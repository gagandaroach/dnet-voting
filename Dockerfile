# Zero-dependency Node app — no npm install needed.
FROM node:22-alpine

WORKDIR /app

# Run as the built-in non-root user.
COPY --chown=node:node server.js ./
COPY --chown=node:node public ./public

# Ballots persist here; mounted as a volume in docker-compose.
RUN mkdir -p /app/data && chown node:node /app/data
ENV DATA_DIR=/app/data
ENV PORT=3000

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
