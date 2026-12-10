FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev && addgroup -S appgroup && adduser -S appuser -G appgroup

COPY src ./src

USER appuser
EXPOSE 5000

CMD ["node", "src/server.js"]
