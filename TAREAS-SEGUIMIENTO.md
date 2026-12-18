# Mejoras a la vista de seguimiento del cliente

Pantalla pública: `/seguimiento/<token>`
Archivos: `frontend/src/pages/public/tracking-page.tsx` · `backend/src/modules/public/public.service.ts`

Estado: pendiente de revisión con el cliente.

---

## 1. Poner el logo de la empresa en la cabecera

**Hoy:** la cabecera muestra un ícono genérico de llave inglesa (`Wrench`) y el texto del nombre de la empresa.
**Propuesta:** usar el logo ya configurado en Ajustes → Marca (`branding-card.tsx` / `use-branding.ts`) y el favicon en la pestaña del navegador.
**Nota:** el logo ya existe en el CRM interno; falta exponerlo en el endpoint público, porque esta pantalla no requiere sesión.

**Preguntar:** ¿logo a color o monocromo? ¿Lo mostramos también al pie?

---

## 2. Acortar el número de orden

**Hoy:** `ORD-2026-000045` (6 dígitos, `counter.service.ts`).
**Propuesta:** `ORD-2026-0045` (4 dígitos).
**Impacto:** afecta órdenes nuevas, no las ya creadas. Hay que decidir qué pasa con las existentes.

**Preguntar:** ¿4 dígitos es suficiente (máx. 9 999 órdenes/año)? ¿Renumeramos las existentes o conviven los dos formatos?

---

## 3. Fecha de recibido: mostrar hora y reubicar

**Hoy:** "Recibido" muestra solo la fecha, sin hora, y está mezclado en la misma rejilla que el equipo y la entrega estimada.
**Propuesta:** mostrar fecha **y hora** (como ya se hace en "Entregado"), y agrupar las fechas en un bloque propio, separado de los datos del equipo.

**Preguntar:** ¿formato 12 h ("14 ene 2026, 3:40 p. m.") o 24 h?

---

## 4. Completar la información del equipo

**Hoy:** solo se muestra `marca + modelo` en una línea.
**Propuesta:** mostrar **tipo de equipo, marca, modelo y número de serie** como campos separados. Los tres primeros ya existen; el serial (`serialNumber`) también está en la base, solo falta publicarlo.

**Preguntar:** ¿el serial completo o enmascarado (últimos 4)? Es un dato que identifica el equipo; conviene decidirlo a conciencia.

---

## 5. Unificar el nombre de la marca (CRM Tecnológico → 4Tech)

**Hoy:** el título de la pestaña dice "CRM Tecnológico" (`frontend/index.html`) y la cabecera muestra el nombre de empresa configurado.
**Propuesta:** que el cliente final nunca vea "CRM Tecnológico" (nombre interno del sistema). Todo debe decir **4Tech**: pestaña, cabecera, correos y PDFs.

**Preguntar:** ¿cuál es el nombre comercial exacto y definitivo? ¿Lleva razón social o NIT en algún punto?

---

## 6. Quitar el "+57" del teléfono

**Hoy:** el teléfono del taller se muestra tal como está guardado en configuración; si incluye el indicativo, aparece "+57…".
**Propuesta:** mostrarlo en formato local legible (p. ej. `300 123 4567`) y mantener el `+57` únicamente dentro del enlace `tel:` para que la llamada funcione.

**Preguntar (pendiente de confirmar):** ¿la nota "quitar el t57" se refiere a esto, o a otro texto de la pantalla?

---

## 7. Agregar desglose del total

**Hoy:** solo se ve "Total del servicio" con una cifra.
**Propuesta:** mostrar el desglose que ya existe en la base: **mano de obra, repuestos, descuento y total**. También aclarar si ya está pagado o se paga al retirar.

**Preguntar:** ¿mostramos el desglose siempre o solo cuando hay repuestos? ¿Se muestra IVA por separado?

---

## 8. Renombrar "Falla que reportaste" → "Motivo de ingreso"

**Hoy:** etiqueta "Falla que reportaste" en el bloque "Lo que registramos al recibirlo".
**Propuesta:** "Motivo de ingreso". Es más neutro y cubre mantenimientos y revisiones, no solo fallas.

---

## 9. Reorganizar el bloque de contacto ("¿Dudas?")

**Hoy:** al pie, en gris, mezclado con la garantía del servicio y el botón de consultar otra orden.
**Propuesta:** darle jerarquía propia: teléfono, WhatsApp, horario y dirección del taller, con botones de acción claros.

**Preguntar:** ¿qué canales incluimos (WhatsApp, correo, dirección)? ¿Qué horario publicamos?

---

## 10. Revisar los textos de toda la pantalla

Textos a ajustar junto con el cliente:

| Actual | Dónde |
|---|---|
| "Seguimiento de tu equipo" | cabecera cuando aún no hay orden cargada |
| "Consulta el estado de tu equipo" | formulario de consulta |
| "Avance de tu orden" | línea de tiempo |
| "Mensajes del taller" | avisos |
| "Qué se hizo con tu equipo" | solución y recomendaciones |
| "Lo que registramos al recibirlo" | datos de ingreso |
| "Tus indicaciones" | notas del cliente |
| "Pendiente de pago al retirar" | total |
| "Tu equipo está listo / Puedes pasar a retirarlo…" | aviso de orden lista |

**Preguntar:** ¿tuteo ("tu equipo") o trato formal ("su equipo")? Hoy la pantalla tutea.

---

## Orden de ejecución sugerido

1. **Rápidas y sin riesgo:** 8, 5, 10, 1
2. **Requieren exponer datos nuevos al público:** 3, 4, 7, 6
3. **Decisión de negocio primero:** 2 (numeración), 9 (canales de contacto)

## Pendiente de aclarar con el cliente

- Punto 6: confirmar a qué se refiere exactamente "t57".
- Punto 2: qué hacer con las órdenes ya numeradas con 6 dígitos.
- Punto 4: serial completo o enmascarado.

---

# Respuestas del cliente y estado de implementación

Rama: `mejoras/seguimiento-y-consecutivos`

| # | Decisión del cliente | Estado |
|---|---|---|
| 1 | El mismo logo de siempre | Hecho: cabecera del seguimiento + favicon |
| 2 | Consecutivo configurable (no renumerar lo viejo) | Hecho: Configuración → Numeración |
| 3 | Hora incluida, formato 12 h | Hecho |
| 4 | Serial completo | Hecho: tipo, marca, modelo y serial |
| 5 | Solo "4Tech" | Hecho: pestaña, acceso y menú |
| 6 | Quitar el +57, WhatsApp bonito | Hecho: bloque "¿Tienes dudas?" |
| 7 | Desglose, sin IVA (no responsables) | Hecho: mano de obra, repuestos, descuento |
| 8 | "Motivo de ingreso" | Hecho — ver nota |
| 9 | Contacto + horarios (por definir) | Hecho: ajuste `taller.horarios` vacío |
| 10 | Textos nuevos | Hecho |

## Nota del punto 8 / 10

En el punto 8 el cliente aceptó **"Motivo de ingreso"**, pero en la lista del punto 10
escribió **"Falla / trabajo solicitado"** para esa misma etiqueta. Quedó implementado
"Motivo de ingreso". Cambiarlo es una línea en
`frontend/src/pages/public/tracking-page.tsx`.

## Pendiente del cliente

- **Horario de atención**: el ajuste existe (`taller.horarios`, Configuración → General)
  pero está vacío; mientras lo esté, el bloque no se muestra.
- **WhatsApp**: ajuste `taller.whatsapp`. Si se deja vacío se usa el teléfono de la
  empresa.
