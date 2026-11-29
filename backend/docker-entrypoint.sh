#!/bin/sh
# =====================================================================
#  Arranque de la API en contenedor
#
#  1) Espera a que la base de datos acepte conexiones
#  2) Aplica las migraciones pendientes (`prisma migrate deploy`)
#  3) Opcionalmente siembra los datos iniciales (RUN_SEED=true)
#  4) Entrega el control al proceso del CMD
#
#  `set -e` es deliberado: si una migración falla, el contenedor debe
#  morir y no arrancar la API contra un esquema a medias.
# =====================================================================
set -e

PRISMA_CLI="/app/node_modules/prisma/build/index.js"

if [ ! -f "$PRISMA_CLI" ]; then
  echo "ERROR: no se encontró el CLI de Prisma en $PRISMA_CLI." >&2
  echo "       La imagen se construyó sin la etapa que lo copia." >&2
  exit 1
fi

if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL no está definida." >&2
  exit 1
fi

# --- 1) Esperar a la base de datos -----------------------------------
# Dokploy arranca los servicios en paralelo: la API puede estar lista
# antes que Postgres. Se reintenta en vez de fallar en el primer intento.
INTENTOS="${DB_WAIT_RETRIES:-30}"
ESPERA="${DB_WAIT_SECONDS:-2}"
intento=1

# Se prueba la conexión con una consulta trivial y no con
# `migrate status`, que también falla cuando hay migraciones pendientes
# —un estado perfectamente válido en este punto—.
while [ "$intento" -le "$INTENTOS" ]; do
  if node -e "
    const { PrismaClient } = require('@prisma/client');
    const p = new PrismaClient();
    p.\$queryRaw\`SELECT 1\`
      .then(() => p.\$disconnect().then(() => process.exit(0)))
      .catch(() => process.exit(1));
  " >/dev/null 2>&1; then
    break
  fi
  echo "Esperando a la base de datos... ($intento/$INTENTOS)"
  intento=$((intento + 1))
  sleep "$ESPERA"
done

if [ "$intento" -gt "$INTENTOS" ]; then
  echo "ERROR: la base de datos no respondió tras $INTENTOS intentos." >&2
  exit 1
fi

# --- 2) Migraciones --------------------------------------------------
echo "Aplicando migraciones pendientes..."
node "$PRISMA_CLI" migrate deploy --schema=/app/prisma/schema.prisma
echo "Esquema al día."

# --- 3) Semilla (opcional) -------------------------------------------
# Es idempotente, pero se deja bajo una variable para no ejecutarla en
# cada reinicio. Ponla en true solo para el primer despliegue.
if [ "$RUN_SEED" = "true" ] || [ "$RUN_SEED" = "1" ]; then
  # La ruta nueva es la que emite la compilación actual; la antigua se
  # conserva para que una imagen construida antes siga arrancando.
  SEED_JS=""
  for candidato in /app/dist-seed/prisma/seed.js /app/dist-seed/seed.js; do
    if [ -f "$candidato" ]; then
      SEED_JS="$candidato"
      break
    fi
  done

  if [ -n "$SEED_JS" ]; then
    echo "Ejecutando la semilla inicial..."
    node "$SEED_JS"
  else
    echo "AVISO: RUN_SEED está activo pero no se encontró la semilla compilada; se omite." >&2
  fi
fi

# --- 4) Arrancar la API ----------------------------------------------
echo "Iniciando la API..."
exec "$@"
