# Despliegue en Dokploy

Guía del despliegue del CRM Tecnológico en un servidor con Dokploy.
Backend, frontend e infraestructura viven en un único repositorio y se
levantan con un solo archivo: `docker-compose.prod.yml`.

---

## Cómo encaja todo

```
Internet ──▶ Traefik (Dokploy) ──▶ frontend (nginx :80)
                                      │
                                      ├── /     → React (archivos estáticos)
                                      └── /api/ → backend (NestJS :4000)
                                                     │
                                                     ├── postgres    :5432
                                                     ├── redis       :6379
                                                     └── meilisearch :7700
```

El navegador solo habla con **un** origen: el dominio público. nginx
reenvía internamente lo que empieza por `/api/`. Por eso no hay CORS que
negociar, las cookies no son de terceros y la imagen del frontend sirve
para cualquier dominio sin recompilar.

Postgres, Redis y Meilisearch **no publican puertos en el host**: solo
existen dentro de la red `crm-net`.

---

## Archivos que intervienen

| Archivo | Qué hace |
|---|---|
| `docker-compose.prod.yml` | Define los cinco servicios, los volúmenes y la red |
| `.env.production.example` | Plantilla de variables; los valores reales van en Dokploy |
| `backend/Dockerfile` | Compila NestJS y genera el cliente de Prisma |
| `backend/docker-entrypoint.sh` | Espera la base, aplica migraciones y arranca la API |
| `frontend/Dockerfile` | Compila con Vite y sirve el resultado con nginx |
| `frontend/nginx.conf` | Rutas de la SPA, proxy a `/api/`, compresión y caché |

El `docker-compose.yml` de la raíz sigue siendo el de **desarrollo** (con
puertos abiertos y pgAdmin); el despliegue no lo usa.

---

## 1. Subir el repositorio

Un solo repositorio **privado** con las dos carpetas dentro:

```bash
git init -b main && git add -A && git status --short | grep "\.env$"
```

Ese `grep` no debe devolver nada: confirma que los tres `.env` reales
(raíz, `backend/`, `frontend/`) se quedan fuera. Si está limpio:

```bash
git commit -m "Commit inicial: CRM Tecnologico"
```

```bash
git remote add origin git@github.com:TU_USUARIO/crm-tecnologico.git && git push -u origin main
```

---

## 2. Generar los secretos

En Git Bash, en el servidor o en cualquier máquina con `openssl`:

```bash
for v in JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do echo "$v=$(openssl rand -base64 48)"; done; for v in PUBLIC_LINK_SECRET MEILI_MASTER_KEY; do echo "$v=$(openssl rand -base64 32)"; done; echo "ENCRYPTION_KEY=$(openssl rand -hex 32)"; echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"; echo "REDIS_PASSWORD=$(openssl rand -hex 24)"
```

Tres detalles que el backend valida al arrancar y que tumban el
contenedor si no se cumplen:

- `ENCRYPTION_KEY` debe ser **64 caracteres hexadecimales** exactos.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` y `PUBLIC_LINK_SECRET` tienen
  que ser **distintos entre sí**.
- Ningún secreto puede empezar por `reemplazar`: el esquema de validación
  rechaza a propósito los valores de ejemplo del `.env.example`.

`POSTGRES_PASSWORD` se genera en hexadecimal y no en base64 porque entra
dentro de `DATABASE_URL`: así se evitan `@`, `/`, `?` y `&`, que habría
que codificar.

---

## 3. Crear la aplicación en Dokploy

1. **Create Application** → tipo **Docker Compose**.
2. Proveedor **GitHub**, el repositorio recién subido, rama `main`.
3. **Compose Path**: `docker-compose.prod.yml`
4. En **Environment**, pegar el contenido de `.env.production.example`
   con los valores reales. Imprescindibles:

   ```
   PUBLIC_URL=https://crm.tudominio.com
   POSTGRES_PASSWORD=...
   REDIS_PASSWORD=...
   MEILI_MASTER_KEY=...
   JWT_ACCESS_SECRET=...
   JWT_REFRESH_SECRET=...
   PUBLIC_LINK_SECRET=...
   ENCRYPTION_KEY=...
   ```

   `PUBLIC_URL` **sin barra final**: de ahí se derivan `CORS_ORIGINS`,
   `FRONTEND_URL`, el enlace de seguimiento del cliente y la base de las
   descargas de archivos.

5. **Domains** → añadir el dominio apuntando al servicio **`frontend`**,
   puerto **80**, con HTTPS y Let's Encrypt activados. El backend no
   necesita dominio propio.
6. **Deploy**.

---

## 4. Primer arranque: crear el administrador

Las migraciones se aplican solas en cada despliegue, pero la base queda
vacía. Para crear el usuario administrador y los catálogos base, antes
del primer despliegue añade en Environment:

```
RUN_SEED=true
SEED_ADMIN_EMAIL=admin@tudominio.com
SEED_ADMIN_PASSWORD=UnaClaveLargaQueVasACambiar1!
SEED_DEMO_DATA=false
```

Despliega, entra en la aplicación, cambia la contraseña y **vuelve a
poner `RUN_SEED=false`**. La semilla es idempotente —no duplica nada—,
pero no tiene sentido ejecutarla en cada reinicio.

Con `SEED_DEMO_DATA=true` además carga clientes, inventario y órdenes de
ejemplo; útil para enseñar la aplicación, no para producción.

---

## 5. Comprobaciones

```bash
curl -i https://crm.tudominio.com/api/v1/health
```

Y dentro del servidor, el estado completo de las dependencias:

```bash
docker compose -f docker-compose.prod.yml exec backend node -e "fetch('http://127.0.0.1:4000/health/ready').then(r=>r.text()).then(console.log)"
```

`/health` solo dice si el proceso vive; `/health/ready` comprueba
Postgres, Redis, Meilisearch y la memoria. El `HEALTHCHECK` de la imagen
apunta al primero a propósito: si Postgres tarda en responder, no
interesa que el orquestador reinicie la API en bucle.

---

## Probar el stack de producción en local

Con Docker Desktop encendido:

```bash
cp .env.production.example .env.production
```

Rellena los secretos y pon `PUBLIC_URL=http://localhost:8080`. La red
externa de Dokploy no existe en local, así que se crea una vez a mano:

```bash
docker network create dokploy-network
```

En producción el puerto del frontend deliberadamente no se abre, porque
es Traefik quien enruta el tráfico. Para alcanzarlo desde el navegador en
local está `docker-compose.local-prod.yml`, que solo añade ese puerto. No
se llama `docker-compose.override.yml` a propósito: con ese nombre Docker
lo aplicaría también al compose de desarrollo.

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.local-prod.yml --env-file .env.production up -d --build
```

La aplicación queda en `http://localhost:8080`.

---

## Operación

**Volúmenes con datos** (sobreviven a los redespliegues; son lo que hay
que respaldar):

| Volumen | Contenido |
|---|---|
| `pgdata` | Base de datos completa |
| `storage` | Evidencias y documentos subidos |
| `redisdata` | Colas BullMQ pendientes |
| `meilidata` | Índices de búsqueda (reconstruibles) |

**Copia de seguridad de la base:**

```bash
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U crm_admin crm_tecnologico | gzip > "crm-$(date +%F).sql.gz"
```

**Registros de la API:**

```bash
docker compose -f docker-compose.prod.yml logs -f --tail=100 backend
```

---

## Notas y límites conocidos

- **Swagger está desactivado en producción** (`main.ts` solo lo monta
  cuando `NODE_ENV` no es `production`). Es intencionado: la
  documentación describe toda la superficie de la API.
- **Las variables `VITE_` se incrustan al compilar**, no al arrancar.
  Cambiar `VITE_APP_NAME` o `DEFAULT_CURRENCY` obliga a reconstruir la
  imagen del frontend; reiniciar el contenedor no basta.
- **`MAX_UPLOAD_MB` tiene dos límites**: el del backend y el
  `client_max_body_size` de `frontend/nginx.conf`. Si subes uno, sube el
  otro, o nginx cortará la petición antes de que la API la vea.
- **El almacenamiento es local** (`STORAGE_DRIVER=local`, volumen
  `storage`). Funciona con una sola instancia del backend; para escalar a
  varias réplicas habría que pasar a S3.
- **Imágenes basadas en Debian slim, no Alpine**: `argon2` y los motores
  de Prisma distribuyen binarios para glibc, y con musl habría que
  compilarlos en cada despliegue.
- **Las imágenes no se han construido todavía**: Docker Desktop no estaba
  en marcha al preparar estos archivos. Lo que sí está verificado es que
  `npm run build` del backend y del frontend pasan, y que la semilla
  compila sin errores de tipos.
