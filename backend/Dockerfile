# =====================================================================
#  CRM Tecnológico — API (NestJS + Prisma)
#
#  Imagen Debian slim en lugar de Alpine a propósito: `argon2` y los
#  motores de Prisma distribuyen binarios precompilados para glibc, y
#  con musl habría que compilarlos en cada despliegue.
# =====================================================================

ARG NODE_VERSION=20-bookworm-slim

# ---------------------------------------------------------------------
#  1) Dependencias completas (incluye dev: se necesitan para compilar)
# ---------------------------------------------------------------------
FROM node:${NODE_VERSION} AS deps

# openssl lo exige el motor de consultas de Prisma; python3/make/g++ solo
# por si alguna dependencia nativa no tiene binario para esta plataforma.
RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 install -y --no-install-recommends openssl ca-certificates python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# ---------------------------------------------------------------------
#  2) Compilación
# ---------------------------------------------------------------------
FROM deps AS builder

WORKDIR /app

COPY prisma ./prisma
# El cliente se genera antes de compilar: el código importa los tipos
# de `@prisma/client`, que no existen hasta que `generate` los escribe.
RUN npx prisma generate

COPY tsconfig*.json nest-cli.json ./
COPY src ./src

RUN npm run build

# La semilla vive en prisma/seed.ts y normalmente se ejecuta con ts-node,
# que es dependencia de desarrollo. Se compila aquí para poder crear el
# usuario administrador desde el propio contenedor en el primer arranque.
# `|| true` porque un aviso de tipos no debe tumbar el despliegue: lo que
# importa es que el archivo se haya emitido, y eso se comprueba después.
#
# El resultado queda en `dist-seed/prisma/seed.js`, no en la raíz: la
# semilla importa las plantillas por omisión desde `src/`, así que el
# directorio raíz que deduce TypeScript es el del proyecto y la
# estructura de carpetas se conserva en la salida.
RUN npx tsc prisma/seed.ts \
      --outDir dist-seed --rootDir . --module commonjs --moduleResolution node \
      --target es2021 --esModuleInterop --skipLibCheck || true \
 && test -f dist-seed/prisma/seed.js

# ---------------------------------------------------------------------
#  3) Dependencias de producción
# ---------------------------------------------------------------------
FROM node:${NODE_VERSION} AS prod-deps

RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Dos piezas que `npm ci --omit=dev` no deja aquí, ambas desde `builder`:
#
#   · El CLI de `prisma` es dependencia de desarrollo, pero el contenedor
#     lo necesita para ejecutar `migrate deploy` al arrancar.
#   · El cliente generado. `prisma generate` lo escribe en
#     node_modules/.prisma y en @prisma/client durante la compilación;
#     sin él, el primer `new PrismaClient()` falla en tiempo de ejecución.
#
# Se traen solo estas rutas en vez de arrastrar todo el árbol de
# desarrollo a la imagen final.
COPY --from=builder /app/node_modules/prisma  ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

# ---------------------------------------------------------------------
#  4) Imagen final
# ---------------------------------------------------------------------
FROM node:${NODE_VERSION} AS runner

RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=4000 \
    STORAGE_LOCAL_PATH=/app/storage

WORKDIR /app

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder   /app/dist         ./dist
COPY --from=builder   /app/dist-seed    ./dist-seed
# El esquema y las migraciones viajan en la imagen: `migrate deploy`
# los lee en cada arranque para poner la base al día.
COPY prisma        ./prisma
COPY package.json  ./
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
 && mkdir -p /app/storage \
 && chown -R node:node /app/storage

# El proceso no corre como root: una escalada dentro del contenedor
# queda limitada al usuario `node`.
USER node

EXPOSE 4000

VOLUME ["/app/storage"]

# Apunta a /health (vida del proceso), no a /health/ready: si Postgres
# tarda en responder no queremos que el orquestador reinicie la API.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# tini reenvía las señales y recoge los procesos zombis, para que
# `enableShutdownHooks()` de Nest alcance a cerrar las conexiones.
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
