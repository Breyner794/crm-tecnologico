# Pruebas en producción — usuarios, acceso y permisos

Guía para comprobar en el servidor que la creación de usuarios, la
confirmación de correo y los permisos funcionan. Sustituye
`https://crm.tudominio.com` por tu dominio real.

Todas las rutas van bajo `/api/v1`.

---

## 1. Por qué el código llegaba «caducado»

Cada emisión de código anulaba en el acto todos los anteriores, y el
inicio de sesión de una cuenta sin confirmar emitía uno nuevo. La
secuencia que se da siempre en la práctica era:

1. El administrador crea el usuario → llega el correo con el código **A**.
2. La persona intenta entrar antes de confirmar (lo natural) → el sistema
   emite el código **B** y **anula el A**.
3. Escribe el código **A**, el que tiene delante → «El código no es
   válido o ya venció».
4. Vuelve a intentar entrar → se anula el **B** y llega el **C**. El bucle
   no termina nunca.

Lo corregido:

- Los códigos vigentes ya no se anulan al emitir otro: conviven hasta
  tres y **cualquiera que no haya vencido sirve**.
- El inicio de sesión de una cuenta sin confirmar **solo** envía un
  código nuevo si no queda ninguno vigente.
- Los mensajes ahora distinguen los tres casos: no coincide (con los
  intentos que quedan), venció (diciendo cuántos minutos duraba) y no hay
  ninguno pendiente.
- `VERIFICATION_CODE_TTL_MINUTES` y `VERIFICATION_CODE_LENGTH` quedaron
  explícitas en `docker-compose.prod.yml`, con la duración por omisión
  subida a **60 minutos**. Antes se usaban los 30 por defecto del
  esquema, que con un correo lento se quedan cortos. Si tu Brevo tarda,
  súbela en las variables de entorno de Dokploy.

---

## 2. Prueba de creación de usuario

Entra como administrador y guarda el token:

```powershell
$base = "https://crm.tudominio.com/api/v1"
$login = Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body '{"email":"TU_CORREO_ADMIN","password":"TU_CONTRASENA"}'
$token = $login.accessToken
```

Crea un usuario de prueba con un correo al que tengas acceso:

```powershell
Invoke-RestMethod -Method Post -Uri "$base/usuarios" -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" -Body '{"email":"prueba.tecnico@tudominio.com","fullName":"Tecnico de Prueba","role":"TECHNICIAN","password":"Prueba123$"}'
```

Qué tiene que pasar:

- Respuesta `201` con el usuario y `emailVerifiedAt` en null.
- Llega el correo «Confirma tu cuenta — código ######».
- El asunto trae el código, así se ve sin abrir el mensaje.

Si el correo no llega, mira los registros del contenedor del backend en
Dokploy: el envío va por cola y deja rastro. Con `MAIL_ENABLED=false` los
correos se escriben en el log en vez de enviarse, que es la forma más
rápida de probar sin gastar envíos de Brevo.

---

## 3. Prueba de la confirmación (el caso que fallaba)

Hazla en este orden exacto, que es el que rompía antes:

1. Con el código del primer correo **sin usarlo todavía**, intenta entrar
   con el usuario nuevo:

   ```powershell
   Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body '{"email":"prueba.tecnico@tudominio.com","password":"Prueba123$"}'
   ```

   Tiene que responder `403` con «Debes confirmar tu correo antes de
   iniciar sesión. Usa el código que te enviamos…» y **no debe llegar un
   correo nuevo**, porque el primero sigue vigente.

2. Ahora confirma con el código del **primer** correo:

   ```powershell
   Invoke-RestMethod -Method Post -Uri "$base/auth/verificar-correo/confirmar" -ContentType "application/json" -Body '{"email":"prueba.tecnico@tudominio.com","code":"######"}'
   ```

   Tiene que responder con el mensaje de cuenta confirmada. Antes aquí
   salía «el código no es válido o ya venció».

3. Entra de nuevo: ahora sí devuelve los tokens.

Casos de error que conviene ver una vez cada uno:

| Qué hacer | Respuesta esperada |
|---|---|
| Código mal escrito | «El código no coincide. Te quedan N intentos.» |
| Fallar cinco veces | «Se agotaron los intentos para este código. Solicita uno nuevo.» |
| Código de una cuenta ya confirmada | «Tu correo ya estaba confirmado. Puedes iniciar sesión.» |
| Pedir reenvío desde la pantalla de confirmación | Llega un código nuevo y **el anterior sigue sirviendo** |

Para mirar el estado real de los códigos, desde la consola de Postgres
del servidor:

```sql
select vc.purpose, vc.attempts, vc.expires_at, vc.consumed_at, vc.created_at
from verification_codes vc
join users u on u.id = vc.user_id
where u.email = 'prueba.tecnico@tudominio.com'
order by vc.created_at desc;
```

Lo que debe verse: hasta tres filas con `consumed_at` nulo y
`expires_at` una hora por delante de `created_at`. Si `expires_at` fuera
igual a `created_at`, el problema sería la variable de entorno.

---

## 4. Prueba de permisos

Con el token del técnico de prueba (el que devuelve su login), estas
llamadas tienen que dar `403`, porque son solo de administrador:

```powershell
$tec = (Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body '{"email":"prueba.tecnico@tudominio.com","password":"Prueba123$"}').accessToken
Invoke-RestMethod -Method Get -Uri "$base/usuarios" -Headers @{ Authorization = "Bearer $tec" }
Invoke-RestMethod -Method Get -Uri "$base/reportes/resumen" -Headers @{ Authorization = "Bearer $tec" }
Invoke-RestMethod -Method Get -Uri "$base/auditoria" -Headers @{ Authorization = "Bearer $tec" }
```

Y estas tienen que funcionar con su propio token: `GET /auth/perfil`,
`GET /ordenes`, `GET /inventario`.

En la interfaz, con la sesión del técnico, el menú no debe mostrar
Usuarios, Reportes, Auditoría ni Configuración, y al entrar a esas rutas
escribiéndolas a mano debe salir la pantalla de acceso denegado.

---

## 5. Limpieza

Al terminar, da de baja el usuario de prueba desde Usuarios → eliminar.
Queda como eliminado (no se borra), así que no vuelvas a crear otro con
el mismo correo: restáuralo.
