# =====================================================================
#  CRM Tecnológico — Frontend (React + Vite servido por nginx)
#
#  Vite incrusta las variables VITE_ en el paquete durante la
#  compilación, no al arrancar: por eso llegan como build args. Cambiar
#  una obliga a reconstruir la imagen.
# =====================================================================

ARG NODE_VERSION=20-bookworm-slim
ARG NGINX_VERSION=1.27-alpine

# ---------------------------------------------------------------------
#  1) Compilación del paquete estático
# ---------------------------------------------------------------------
FROM node:${NODE_VERSION} AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Ruta de la API vista por el navegador. Relativa a propósito: nginx
# hace de pasarela hacia el backend en el mismo origen, de modo que no
# hay que recompilar al cambiar de dominio.
ARG VITE_API_URL=/api/v1
ARG VITE_APP_NAME="CRM Tecnológico"
ARG VITE_CURRENCY=COP
ARG VITE_BOARD_REFRESH_SECONDS=30

ENV VITE_API_URL=${VITE_API_URL} \
    VITE_APP_NAME=${VITE_APP_NAME} \
    VITE_CURRENCY=${VITE_CURRENCY} \
    VITE_BOARD_REFRESH_SECONDS=${VITE_BOARD_REFRESH_SECONDS}

RUN npm run build

# ---------------------------------------------------------------------
#  2) Servidor
# ---------------------------------------------------------------------
FROM nginx:${NGINX_VERSION} AS runner

# Destino del proxy /api/. Lo resuelve la red interna de Docker, así que
# basta el nombre del servicio del backend y su puerto.
ENV BACKEND_HOST=backend:4000

# Solo se sustituyen las variables BACKEND_*: si envsubst actuara sobre
# todas, se comería $uri, $host y $remote_addr de la configuración.
ENV NGINX_ENVSUBST_FILTER="^BACKEND_"

# La imagen oficial procesa con envsubst todo lo que encuentre en
# /etc/nginx/templates y escribe el resultado en /etc/nginx/conf.d.
COPY nginx.conf /etc/nginx/templates/default.conf.template

COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/nginx-health >/dev/null 2>&1 || exit 1
