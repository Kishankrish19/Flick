FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts && mkdir /data && chown node:node /data
COPY public ./public
COPY engine.js server.js ./
USER node
ENV HOST=0.0.0.0 PORT=3031 FLICK_DB=/data/flick.sqlite
VOLUME ["/data"]
EXPOSE 3031
CMD ["node","server.js"]
