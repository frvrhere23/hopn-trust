# --- build the React app ---
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

# --- serve it with nginx (runs as a non-root user, port 8080) and proxy /api to the API service ---
FROM nginxinc/nginx-unprivileged:stable-alpine
ENV API_UPSTREAM=http://server:5000
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
