FROM node:22-alpine
ENV NODE_ENV=production TZ=UTC PORT=3000
WORKDIR /app
# Les données sont dans PostgreSQL (variable DATABASE_URL) : l'image ne garde rien sur disque.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server.js db.js sports.js ./
COPY providers ./providers
COPY sms ./sms
COPY public ./public
# Seul le catalogue est copié : les journaux d'exécution et les clés ne doivent jamais entrer dans l'image.
COPY data/evenements.json ./data/
COPY deploy ./deploy
RUN node deploy/fetch-vendor.js || echo 'jsQR non installé : lecteur QR du navigateur seulement'
RUN chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
