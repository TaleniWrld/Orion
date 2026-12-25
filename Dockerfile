FROM node:24-slim AS build
WORKDIR /build
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
COPY --from=build /build/dist dist
COPY server server
COPY package.json .
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 STUDYHALL_DATA=/data
EXPOSE 8787
CMD ["node","server/sync.js"]
