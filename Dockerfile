# --------- Maison Consciente — Dockerfile for Coolify (contexte build) ---------
#
# IMPORTANT — utilise le CONTEXTE DE BUILD fourni par Coolify (le dépôt cloné)
# au lieu d'un `RUN git clone` interne : une couche `RUN git clone` est mise en
# cache par Docker pour toujours — les redéploiements reconstruisaient l'ANCIEN
# code (bug constaté le 21/12 : déploiement "finished" servant l'ancien build).
# `COPY . .` est invalidé à chaque changement de fichier → build toujours à jour.
#
FROM node:20-alpine

RUN apk add --no-cache git libc6-compat sqlite wget curl
RUN npm install -g bun

WORKDIR /app

# Dépendances d'abord — couche cachée tant que package.json/bun.lock/prisma sont inchangés
# (le postinstall de package.json lance `prisma generate` → le schéma doit être présent)
COPY package.json bun.lock ./
COPY prisma ./prisma/
RUN bun install --frozen-lockfile

# Sources du dépôt (contexte de build Coolify) — recalculées à chaque déploiement
COPY . .

RUN npx prisma generate

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV DATABASE_URL=file:/app/data/custom.db
# Skip TypeScript checking at build (validated locally — avoids Docker OOM)
ENV NEXT_IGNORE_TS_ERRORS=true

RUN bun run build

# Copier les assets statiques dans le standalone (sinon Bad Gateway)
RUN cp -r .next/static .next/standalone/.next/static && \
    cp -r public .next/standalone/public && \
    mkdir -p /app/data

# Copier Prisma + entrypoint dans le standalone
RUN cp -r prisma .next/standalone/prisma && \
    cp -r node_modules/.prisma .next/standalone/node_modules/.prisma && \
    cp -r node_modules/@prisma .next/standalone/node_modules/@prisma && \
    cp -r node_modules/prisma .next/standalone/node_modules/prisma && \
    mkdir -p .next/standalone/node_modules/.bin && \
    cp node_modules/.bin/prisma .next/standalone/node_modules/.bin/ 2>/dev/null; \
    cp docker-entrypoint.sh .next/standalone/docker-entrypoint.sh && \
    chmod +x .next/standalone/docker-entrypoint.sh

EXPOSE 3000

WORKDIR /app/.next/standalone
CMD ["sh", "./docker-entrypoint.sh"]
