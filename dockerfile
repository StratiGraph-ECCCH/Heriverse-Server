# ---------- BUILD STAGE ----------
FROM node:20-slim AS builder

WORKDIR /app

# copia solo package.json e package-lock.json
COPY package*.json ./

# installa solo dipendenze di produzione
RUN npm ci --omit=dev \
    && npm cache clean --force \
    && rm -rf /root/.npm

# copia il codice sorgente
COPY . .

# ---------- RUNTIME STAGE ----------
FROM node:20-slim

WORKDIR /app

# copia solo node_modules e sorgenti necessari dallo stage builder
COPY --from=builder /app /app

EXPOSE 3000

CMD ["node", "src/server.js"]