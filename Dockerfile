FROM node:20-slim
RUN apt-get update && apt-get install -y curl python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY blockchain/package*.json blockchain/
COPY backend/package*.json backend/
RUN npm ci --prefix blockchain && npm ci --prefix backend
COPY blockchain blockchain
COPY backend backend
RUN npm run compile --prefix blockchain
COPY start.sh /app/start.sh
RUN chmod +x /app/start.sh
ENV NODE_ENV=production PORT=4001 DB_DRIVER=pglite
CMD ["/app/start.sh"]
