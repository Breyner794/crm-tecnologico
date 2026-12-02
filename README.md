# CRM Tecnológico

Sistema de gestión para talleres de tecnología: órdenes de servicio, inventario
multipropósito, ventas, garantías y seguimiento público para el cliente.

Resuelve el problema concreto de un taller que atiende equipos pero no deja
registro: qué equipo entró, qué falla tenía, cómo se resolvió, qué componentes se
instalaron, qué tiene garantía y qué no.

---

## Qué incluye

### Órdenes de servicio

- Recepción con constancia de **estado físico, accesorios entregados y
  observaciones del cliente** — el respaldo de ambas partes al entregar.
- Flujo de estados validado: pendiente, diagnóstico, cotizando componentes,
  esperando aprobación, esperando componentes, en reparación, en pruebas,
  mantenimiento, completada, entregada, cancelada.
- **Una orden no se cierra sin técnico responsable**, ni sin diagnóstico y
  solución registrados. Es la regla central del sistema.
- Evidencias del antes y el después, notas internas o visibles al cliente,
  componentes instalados con garantía propia e historial de quién movió qué.

### Inventario multipropósito

Un solo catálogo para mercancía nueva y de segunda mano, con **cuatro niveles de
precio** que define el administrador por artículo:

| Nivel | Para qué sirve |
| --- | --- |
| Venta a distribuidor | Precio de lista para revendedores |
| Mínimo distribuidor | Piso autorizado; por debajo solo un administrador |
| Venta a cliente final | Precio de lista de mostrador |
| Mínimo cliente final | Margen disponible para negociar |

El servidor rechaza cualquier venta por debajo del mínimo del nivel aplicado
salvo que la autorice un administrador, y el caso queda en auditoría. Cada
entrada y salida se registra en el kardex con su responsable.

### Ventas y garantías

- Ventas a distribuidor y a cliente final, con el **vendedor acreditado
  manualmente** — es lo que alimenta su métrica individual.
- Garantías emitidas automáticamente al completar una orden o confirmar una
  venta, por componente y por mano de obra, incluidos los artículos entregados
  **sin** garantía (queda constancia explícita).

### Reportes

- Semanales y mensuales, enviados por correo al administrador.
- Ingreso y utilidad separando reparaciones de ventas, por nivel de precio y por
  condición de la mercancía.
- Métricas por persona: reparaciones cerradas, unidades nuevas y usadas
  vendidas, y carga de trabajo abierta.
- Exportación a Excel.

### Vistas públicas, sin iniciar sesión

- **Tablero del local** para proyectar en una pantalla: número de orden,
  descripción del problema y estado. Sin nombres, teléfonos ni correos.
- **Seguimiento del cliente** por enlace firmado, o por número de orden más su
  teléfono o documento si pierde el enlace.

### Control y seguridad

- Auditoría de solo lectura: quién hizo qué, sobre qué registro y con qué
  valores antes y después.
- Registro de errores críticos con el módulo afectado y el usuario, agrupando
  ocurrencias idénticas y avisando al administrador por correo.
- Centro de documentación con enlaces y archivos (controladores, manuales,
  herramientas), que es la segunda y última sección a la que accede un técnico.

---

## Roles

| | Técnico | Administrador |
| --- | --- | --- |
| Órdenes de servicio | Ve todas, se las asigna, mueve el estado, registra diagnóstico, solución, recomendaciones, componentes y evidencias | Todo, más recepción, costos, cobro, entrega y cancelación |
| Datos del cliente | Solo lectura dentro de la orden que trabaja | Crear, editar, enlazar equipos |
| Documentación | Consultar y aportar recursos | Todo, más categorías |
| Inventario | Solo búsqueda de componentes desde la orden, sin ver costos ni mínimos | Catálogo, precios y kardex |
| Ventas, garantías, reportes, usuarios, auditoría, errores | Sin acceso | Acceso completo |

Los clientes **no** tienen cuenta: consultan por enlace de seguimiento.

---

## Tecnologías

**Frontend** — React 18, TypeScript, Tailwind CSS, componentes shadcn/ui sobre
Radix, TanStack Query, React Router, Zustand, Recharts, Vite.

**Backend** — NestJS, TypeScript, PostgreSQL con Prisma, Redis con BullMQ para
colas, Meilisearch para búsqueda global, Brevo para correo transaccional,
PDFKit y ExcelJS para documentos.

```
[Cliente web]
     │
     ▼
[API NestJS] ──► [Redis — colas y caché]
     ├──► [PostgreSQL — datos relacionales + JSONB]
     ├──► [Meilisearch — búsqueda global]
     └──► [Workers — correos, reportes, reindexado]
```

---

## Puesta en marcha

### Requisitos

- Node.js 20.11 o superior
- Docker y Docker Compose (para PostgreSQL, Redis y Meilisearch)

### 1. Levantar la infraestructura

```bash
cp .env.example .env
```

Edita `.env` y pon contraseñas reales en `POSTGRES_PASSWORD`, `REDIS_PASSWORD` y
`MEILI_MASTER_KEY`. Después:

```bash
docker compose up -d
```

Comprueba que los tres contenedores quedaron saludables:

```bash
docker compose ps
```

### 2. Configurar el backend

```bash
cd backend
cp .env.example .env
```

Hay cuatro valores que **debes generar** — la API no arranca con los de ejemplo:

```bash
openssl rand -base64 48   # JWT_ACCESS_SECRET
openssl rand -base64 48   # JWT_REFRESH_SECRET (distinto del anterior)
openssl rand -base64 32   # PUBLIC_LINK_SECRET
openssl rand -hex 32      # ENCRYPTION_KEY (64 caracteres hexadecimales)
```

En Windows sin OpenSSL:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Max 256 }))
```

Ajusta también `DATABASE_URL` con la contraseña que pusiste en el `.env` de la
raíz, y los datos de la empresa (`COMPANY_*`), que se imprimen en los documentos.

### 3. Base de datos y datos iniciales

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
npm run db:seed
```

La semilla crea el administrador con las credenciales de `SEED_ADMIN_EMAIL` y
`SEED_ADMIN_PASSWORD`, las categorías y los textos de los documentos. Con
`SEED_DEMO_DATA=true` añade además clientes, inventario y órdenes de ejemplo,
más dos técnicos de prueba.

### 4. Arrancar

```bash
# Terminal 1 — API
cd backend && npm run start:dev

# Terminal 2 — interfaz
cd frontend && cp .env.example .env && npm install && npm run dev
```

| | |
| --- | --- |
| Interfaz | http://localhost:5173 |
| API | http://localhost:4000/api/v1 |
| Documentación de la API | http://localhost:4000/api/docs |
| Estado del servicio | http://localhost:4000/health/ready |
| Tablero del local | http://localhost:5173/tablero-publico |
| Seguimiento del cliente | http://localhost:5173/seguimiento |

Entra con el correo y la contraseña de `SEED_ADMIN_*`. **Cámbiala en el primer
acceso**, desde Mi perfil.

---

## Encender y apagar el sistema

La instalación de arriba se hace **una sola vez**. Después, el día a día son
tres pasos.

### Para trabajar o enseñárselo a un cliente

```bash
docker compose up -d
```

Espera a que los tres contenedores digan `healthy` (unos 15 segundos):

```bash
docker compose ps
```

Luego, en dos terminales separadas:

```bash
cd backend && npm run start:dev
```

```bash
cd frontend && npm run dev
```

Abre http://localhost:5173. La API tarda unos 20 segundos en levantar la primera
vez; si el navegador muestra un error de conexión, dale un momento y recarga.

### Para apagar

Cierra las dos terminales con `Ctrl+C` y después:

```bash
docker compose stop
```

`stop` apaga los contenedores pero **conserva los datos**. La próxima vez que
hagas `docker compose up -d` todo sigue como lo dejaste.

### Si quieres borrarlo todo y empezar de cero

```bash
docker compose down -v
```

La bandera `-v` elimina los volúmenes, es decir, **toda la base de datos y las
evidencias subidas**. Después hay que volver a correr `npm run prisma:migrate` y
`npm run db:seed` desde `backend/`. Úsalo solo cuando quieras una demostración
limpia.

### Demostración a un cliente

Tres cosas vale la pena enseñar, en este orden:

1. **El tablero del local** (http://localhost:5173/tablero-publico) proyectado en
   una pantalla. Se actualiza solo y tiene botón de pantalla completa. Es la
   pieza que más impresiona porque muestra la privacidad en acción: números de
   orden y estados, cero nombres y cero teléfonos.
2. **El seguimiento del cliente** (http://localhost:5173/seguimiento). Entra con
   un número de orden de la demostración y el teléfono del cliente ficticio, o
   copia el enlace firmado desde el detalle de la orden.
3. **La diferencia entre roles.** Entra como `tecnico1@local.test` y enseña que
   el menú solo tiene Órdenes y Documentación. Es la respuesta visual a «¿y mis
   técnicos pueden ver los precios de costo?».

Si vas a enseñarlo desde otro equipo de la misma red, arranca el frontend con
`npm run dev -- --host` y añade esa dirección a `CORS_ORIGINS` en
`backend/.env`.

---

## Correo (Brevo)

En desarrollo, `MAIL_ENABLED=false` escribe los correos en el log en lugar de
enviarlos — incluidos los códigos de verificación, que aparecen en la consola de
la API. Para enviar de verdad:

1. Crea una clave en el panel de Brevo y ponla en `BREVO_API_KEY`.
2. Define `BREVO_SENDER_EMAIL` con un remitente verificado en tu dominio.
3. Pon `ADMIN_NOTIFICATION_EMAIL`, que recibe los avisos de errores críticos,
   los reportes periódicos y las notificaciones de usuarios nuevos.
4. Cambia `MAIL_ENABLED=true`.

Los envíos pasan por una cola de Redis: si Brevo falla, se reintenta con espera
creciente sin bloquear la operación del usuario. Si Redis tampoco responde, se
intenta el envío directo antes de darlo por perdido.

---

## Búsqueda global

Con `SEARCH_ENABLED=true` la búsqueda usa Meilisearch y tolera errores de
escritura ("portatil" encuentra "portátil"). Si el servicio no está disponible,
la API **sigue funcionando** y cae automáticamente al buscador de PostgreSQL; la
interfaz lo indica al pie del buscador. Para reconstruir los índices:

```bash
cd backend && npm run search:reindex
```

También está disponible desde Configuración → Mantenimiento.

---

## Decisiones de seguridad

- **Tokens firmados con secretos distintos** para acceso y refresco, con el
  claim `typ` para que no puedan intercambiarse. El token de acceso vive solo en
  memoria del navegador; el de refresco, en una cookie `httpOnly` que el
  JavaScript de la página no puede leer.
- **Rotación con detección de reutilización**: si aparece un refresh token ya
  usado, se cierran todas las sesiones de ese usuario.
- **Versión de token por usuario**: desactivar una cuenta, cambiarle el rol o la
  contraseña invalida sus sesiones al instante, sin esperar a que expiren.
- **Confirmación de correo obligatoria** antes del primer acceso. Contraseñas con
  Argon2id; códigos de un solo uso con límite de intentos.
- **Bloqueo temporal** tras varios intentos fallidos, y respuestas uniformes en
  login y recuperación para no revelar qué correos están registrados.
- **Cifrado en reposo** (AES-256-GCM) de las claves de desbloqueo de equipos y de
  las credenciales compartidas de portales de fabricante.
- **Enlaces públicos firmados con HMAC**: la firma se valida antes de consultar la
  base de datos, así un token inventado se rechaza sin tocar los datos.
- El tablero público **no selecciona** los datos del cliente en la consulta, de
  modo que no hay forma de que un dato personal llegue a esa pantalla.
- La validación rechaza campos no declarados en los DTO: inyectar `role` desde
  fuera de la aplicación hace fallar la petición.

---

## Estructura

```
.
├── docker-compose.yml          PostgreSQL, Redis, Meilisearch
├── .env.example                Infraestructura
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma       Esquema de datos
│   │   └── seed.ts             Datos iniciales
│   └── src/
│       ├── config/             Entorno validado al arrancar
│       ├── common/             Criptografía, contadores, precios, guards
│       ├── prisma/
│       └── modules/
│           ├── auth/           Tokens, verificación, recuperación
│           ├── users/          Personal y roles
│           ├── customers/      Clientes
│           ├── equipment/      Equipos y su historial
│           ├── orders/         Órdenes de servicio
│           ├── inventory/      Catálogo, precios y kardex
│           ├── sales/          Ventas
│           ├── warranties/     Garantías
│           ├── reports/        Reportes y tareas programadas
│           ├── audit/          Bitácora de actividad
│           ├── error-logs/     Errores críticos
│           ├── help/           Documentación técnica
│           ├── public/         Tablero y seguimiento del cliente
│           ├── documents/      PDF imprimibles
│           ├── files/          Subida y entrega de archivos
│           ├── mail/           Brevo y plantillas
│           ├── search/         Meilisearch
│           └── settings/
│
└── frontend/
    └── src/
        ├── api/                Capa de acceso a la API
        ├── components/
        │   ├── ui/             Primitivas shadcn
        │   ├── shared/
        │   └── {orders,inventory,customers,users,help}/
        ├── pages/
        ├── layouts/
        ├── routes/             Rutas y guards por rol
        ├── stores/
        ├── hooks/
        ├── lib/
        └── types/
```

---

## Comandos útiles

```bash
# Backend
npm run start:dev          # API con recarga automática
npm run prisma:studio      # Explorar la base de datos
npm run prisma:migrate     # Crear y aplicar una migración
npm run db:seed            # Recargar datos iniciales
npm run db:reset-data      # Vaciar los datos conservando los usuarios
npm run search:reindex     # Reconstruir los índices de búsqueda
npm run lint               # Revisar el código

# Frontend
npm run dev                # Servidor de desarrollo
npm run build              # Compilar para producción
npm run typecheck          # Verificar tipos sin compilar
```

### Dejar la base limpia para empezar a trabajar

Hay dos caminos: la pantalla del panel y el comando de consola.

**Desde el panel** (lo habitual): *Configuración → Respaldo y limpieza*, solo
para el administrador. Muestra cuántos registros hay en cada grupo de tablas y
permite tres cosas:

1. **Descargar un respaldo** — un `.json` con todo, cuentas incluidas. Es lo
   único que permite volver atrás, así que conviene hacerlo antes de limpiar.
2. **Limpiar los datos** — borra clientes, equipos, órdenes, inventario,
   ventas, garantías y registros, y conserva las cuentas de usuario. Pide
   escribir `LIMPIAR`.
3. **Restaurar un respaldo** — reemplaza todo el contenido de la base por el
   del archivo, en una sola transacción: si algo falla, nada cambia.

Las tres operaciones quedan en la bitácora de auditoría. El respaldo no
incluye los archivos subidos (fotos de evidencia y firmas), y trae datos de
contacto de los clientes: trátalo como información confidencial.

**Desde la consola**: `npm run db:reset-data` en `backend/` hace la misma
limpieza que el botón del panel —**conserva las cuentas de usuario** (si se
borraran, nadie podría entrar)— y vacía los índices de búsqueda. Pide
confirmación escribiendo `LIMPIAR`. Es la vía cuando la API no está arriba.

| Opción | Qué hace |
| --- | --- |
| `--dry-run` | Solo muestra qué se borraría |
| `--si` | No pide confirmación |
| `--todo` | Borra también la configuración (ajustes, plantillas, categorías, ayuda). Después hay que ejecutar `npm run db:seed` |
| `--conservar-auditoria` | Mantiene `audit_logs` y `error_logs` |
| `--cerrar-sesiones` | Borra los refresh tokens (obliga a volver a iniciar sesión) |
| `--archivos` | Borra también los archivos subidos del disco |
| `--forzar-produccion` | Obligatoria si `NODE_ENV=production` |

```bash
cd backend
npm run db:reset-data -- --dry-run   # ver qué se borraría
npm run db:reset-data                # limpiar
```

---

## Tareas programadas

| Cuándo | Qué hace |
| --- | --- |
| Lunes 07:00 | Envía el reporte de la semana anterior al administrador |
| Día 1, 07:00 | Envía el reporte del mes anterior |
| Cada día 01:00 | Marca como vencidas las garantías cuya fecha pasó |
| Cada día 03:00 | Depura sesiones caducadas y errores resueltos antiguos |

Si una tarea falla, el fallo queda registrado como error crítico y se avisa al
administrador: una tarea que revienta en silencio es peor que no tenerla.

---

## Antes de usarlo en producción

- [ ] Secretos generados y distintos entre sí; `NODE_ENV=production`
- [ ] Contraseña del administrador inicial cambiada; técnicos de ejemplo
      eliminados
- [ ] `SEED_DEMO_DATA=false`
- [ ] `MAIL_ENABLED=true` con remitente verificado
- [ ] `CORS_ORIGINS` limitado al dominio real
- [ ] HTTPS obligatorio (las cookies se marcan `secure` en producción)
- [ ] Respaldos automáticos de PostgreSQL verificados con una restauración real
- [ ] Datos de la empresa (`COMPANY_*`) revisados: se imprimen en los documentos
      que firma el cliente
- [ ] Volumen de `STORAGE_LOCAL_PATH` respaldado — ahí viven las evidencias
