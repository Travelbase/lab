FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY *.mjs ./
COPY public ./public
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
