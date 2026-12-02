/**
 * Plantillas de correo en HTML plano con estilos en línea: los clientes
 * de correo ignoran las hojas de estilo externas, así que todo va
 * embebido. Sin imágenes remotas para que no se bloqueen por defecto.
 */

interface LayoutOptions {
  title: string;
  preheader?: string;
  companyName: string;
  body: string;
  footerNote?: string;
}

const COLORES = {
  texto: '#0f172a',
  suave: '#64748b',
  borde: '#e2e8f0',
  fondo: '#f8fafc',
  acento: '#1d4ed8',
  alerta: '#b91c1c',
  exito: '#15803d',
};

/** Escapa el texto que viene de la base de datos antes de inyectarlo. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout({
  title,
  preheader,
  companyName,
  body,
  footerNote,
}: LayoutOptions): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORES.fondo};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${COLORES.texto};">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORES.fondo};padding:24px 12px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${COLORES.borde};border-radius:12px;overflow:hidden;">
      <tr><td style="padding:20px 28px;border-bottom:1px solid ${COLORES.borde};">
        <span style="font-size:15px;font-weight:600;letter-spacing:-0.01em;">${escapeHtml(companyName)}</span>
      </td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:19px;line-height:1.35;font-weight:650;letter-spacing:-0.01em;">${escapeHtml(title)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:18px 28px;background:${COLORES.fondo};border-top:1px solid ${COLORES.borde};">
        <p style="margin:0;font-size:12px;line-height:1.5;color:${COLORES.suave};">
          ${footerNote ? escapeHtml(footerNote) + '<br>' : ''}
          Este mensaje se generó automáticamente. No respondas a este correo.
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const parrafo = (texto: string) =>
  `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;">${texto}</p>`;

const boton = (url: string, etiqueta: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0;">
     <tr><td style="background:${COLORES.acento};border-radius:8px;">
       <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(etiqueta)}</a>
     </td></tr>
   </table>`;

const codigoGrande = (codigo: string) =>
  `<div style="margin:20px 0;padding:18px;background:${COLORES.fondo};border:1px solid ${COLORES.borde};border-radius:10px;text-align:center;">
     <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:0.22em;">${escapeHtml(codigo)}</span>
   </div>`;

const filaDato = (etiqueta: string, valor: string) =>
  `<tr>
     <td style="padding:7px 0;font-size:13px;color:${COLORES.suave};width:38%;vertical-align:top;">${escapeHtml(etiqueta)}</td>
     <td style="padding:7px 0;font-size:13px;font-weight:550;vertical-align:top;">${escapeHtml(valor)}</td>
   </tr>`;

/**
 * Convierte el texto plano de una plantilla en párrafos HTML. Se escapa
 * antes de enlazar, para que un cuerpo con «<» no rompa el mensaje; los
 * enlaces se detectan después sobre el texto ya escapado.
 */
function parrafosDesdeTexto(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((bloque) => bloque.trim())
    .filter(Boolean)
    .map((bloque) => {
      const escapado = escapeHtml(bloque)
        .replace(
          /(https?:\/\/[^\s<]+)/g,
          `<a href="$1" style="color:${COLORES.acento};">$1</a>`,
        )
        .replace(/\n/g, '<br>');

      return parrafo(escapado);
    })
    .join('');
}

const tabla = (filas: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;border-top:1px solid ${COLORES.borde};">${filas}</table>`;

// ---------------------------------------------------------------------
//  Plantillas
// ---------------------------------------------------------------------

export const plantillas = {
  /** Confirmación de cuenta: sin esto el usuario no puede iniciar sesión. */
  verifyEmail(params: {
    companyName: string;
    fullName: string;
    code: string;
    minutes: number;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo(
        `Hola <strong>${escapeHtml(params.fullName)}</strong>, se creó una cuenta para ti en el sistema de ${escapeHtml(params.companyName)}.`,
      ) +
      parrafo('Para activarla e iniciar sesión por primera vez, usa este código:') +
      codigoGrande(params.code) +
      parrafo(
        `El código vence en ${params.minutes} minutos. Si no reconoces esta solicitud, ignora el mensaje y avisa al administrador.`,
      );

    return {
      subject: `Confirma tu cuenta — código ${params.code}`,
      html: layout({
        title: 'Confirma tu cuenta',
        preheader: `Tu código de confirmación es ${params.code}`,
        companyName: params.companyName,
        body,
      }),
      text: `Hola ${params.fullName}. Tu código de confirmación es ${params.code}. Vence en ${params.minutes} minutos.`,
    };
  },

  /** Recuperación de contraseña por código. */
  passwordReset(params: {
    companyName: string;
    fullName: string;
    code: string;
    minutes: number;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo(
        `Hola <strong>${escapeHtml(params.fullName)}</strong>, recibimos una solicitud para restablecer tu contraseña.`,
      ) +
      parrafo('Ingresa este código en la pantalla de recuperación:') +
      codigoGrande(params.code) +
      parrafo(
        `El código vence en ${params.minutes} minutos y solo puede usarse una vez.`,
      ) +
      parrafo(
        `<strong>Si no fuiste tú</strong>, no hagas nada: tu contraseña actual sigue siendo válida. Avisa al administrador para que revise el acceso a tu cuenta.`,
      );

    return {
      subject: `Código para restablecer tu contraseña: ${params.code}`,
      html: layout({
        title: 'Restablecer contraseña',
        preheader: `Tu código de recuperación es ${params.code}`,
        companyName: params.companyName,
        body,
      }),
      text: `Hola ${params.fullName}. Tu código para restablecer la contraseña es ${params.code}. Vence en ${params.minutes} minutos.`,
    };
  },

  /** Aviso al administrador de que se creó una cuenta nueva. */
  userCreatedAdminNotice(params: {
    companyName: string;
    newUserName: string;
    newUserEmail: string;
    role: string;
    createdBy: string;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo('Se registró un nuevo usuario en la plataforma:') +
      tabla(
        filaDato('Nombre', params.newUserName) +
          filaDato('Correo', params.newUserEmail) +
          filaDato('Rol', params.role) +
          filaDato('Creado por', params.createdBy),
      ) +
      parrafo('El usuario debe confirmar su correo antes de poder iniciar sesión.');

    return {
      subject: `Nuevo usuario: ${params.newUserName} (${params.role})`,
      html: layout({
        title: 'Nuevo usuario registrado',
        companyName: params.companyName,
        body,
      }),
      text: `Nuevo usuario: ${params.newUserName} <${params.newUserEmail}>, rol ${params.role}, creado por ${params.createdBy}.`,
    };
  },

  /** Alerta de error crítico al administrador. */
  criticalError(params: {
    companyName: string;
    incidentId: string;
    module: string;
    message: string;
    occurrences: number;
    path?: string;
    userEmail?: string;
    occurredAt: Date;
  }): { subject: string; html: string; text: string } {
    const body =
      `<p style="margin:0 0 14px;padding:12px 14px;background:#fef2f2;border-left:3px solid ${COLORES.alerta};border-radius:6px;font-size:14px;line-height:1.55;">
         Se detectó un error crítico en el módulo <strong>${escapeHtml(params.module)}</strong>.
       </p>` +
      tabla(
        filaDato('Incidente', params.incidentId) +
          filaDato('Módulo', params.module) +
          filaDato('Ocurrencias', String(params.occurrences)) +
          filaDato('Ruta', params.path ?? 'no aplica') +
          filaDato('Usuario afectado', params.userEmail ?? 'sin sesión') +
          filaDato('Última vez', params.occurredAt.toLocaleString('es')),
      ) +
      `<p style="margin:0 0 6px;font-size:13px;color:${COLORES.suave};">Mensaje</p>
       <pre style="margin:0;padding:12px;background:${COLORES.fondo};border:1px solid ${COLORES.borde};border-radius:8px;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(params.message)}</pre>`;

    return {
      subject: `[Crítico] ${params.module}: ${params.message.slice(0, 80)}`,
      html: layout({
        title: 'Error crítico en la plataforma',
        preheader: `${params.module} — ${params.message.slice(0, 100)}`,
        companyName: params.companyName,
        body,
        footerNote: 'Revisa el detalle completo en la sección de registro de errores.',
      }),
      text: `Error crítico [${params.module}] incidente ${params.incidentId}: ${params.message}. Ocurrencias: ${params.occurrences}.`,
    };
  },

  /** Cambio de estado de una orden, para el administrador. */
  orderStatusChanged(params: {
    companyName: string;
    orderNumber: string;
    customerName: string;
    statusLabel: string;
    equipment?: string;
    technicianName?: string;
    note?: string;
    trackingUrl?: string;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo(
        `La orden <strong>${escapeHtml(params.orderNumber)}</strong> cambió de estado.`,
      ) +
      tabla(
        filaDato('Estado', params.statusLabel) +
          filaDato('Cliente', params.customerName) +
          filaDato('Equipo', params.equipment ?? 'no especificado') +
          filaDato('Responsable', params.technicianName ?? 'sin asignar'),
      ) +
      (params.note ? parrafo(`<em>${escapeHtml(params.note)}</em>`) : '') +
      (params.trackingUrl ? boton(params.trackingUrl, 'Ver la orden') : '');

    return {
      subject: `Orden ${params.orderNumber}: ${params.statusLabel}`,
      html: layout({
        title: `Orden ${params.orderNumber} — ${params.statusLabel}`,
        companyName: params.companyName,
        body,
      }),
      text: `Orden ${params.orderNumber} (${params.customerName}) pasó a: ${params.statusLabel}.`,
    };
  },

  /** Enlace de seguimiento que se entrega al cliente. */
  trackingLink(params: {
    companyName: string;
    customerName: string;
    orderNumber: string;
    trackingUrl: string;
    equipment?: string;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo(
        `Hola <strong>${escapeHtml(params.customerName)}</strong>, recibimos tu equipo y abrimos la orden <strong>${escapeHtml(params.orderNumber)}</strong>.`,
      ) +
      (params.equipment
        ? tabla(
            filaDato('Equipo recibido', params.equipment) +
              filaDato('N.º de orden', params.orderNumber),
          )
        : '') +
      parrafo(
        'Puedes consultar el avance en cualquier momento con este enlace personal:',
      ) +
      boton(params.trackingUrl, 'Consultar mi orden') +
      parrafo(
        `Guarda tu número de orden <strong>${escapeHtml(params.orderNumber)}</strong>: lo necesitarás para reclamar el equipo.`,
      );

    return {
      subject: `Orden ${params.orderNumber} registrada — sigue tu reparación`,
      html: layout({
        title: 'Tu orden quedó registrada',
        preheader: `Orden ${params.orderNumber} — consulta el avance cuando quieras`,
        companyName: params.companyName,
        body,
        footerNote:
          'Si el enlace no funciona, consulta con tu número de orden en nuestra página de seguimiento.',
      }),
      text: `Hola ${params.customerName}. Tu orden ${params.orderNumber} quedó registrada. Consulta el avance en: ${params.trackingUrl}`,
    };
  },

  /**
   * Mensaje al cliente armado con una plantilla editable del panel. El
   * cuerpo llega ya renderizado y en texto plano: aquí solo se maqueta.
   */
  customerMessage(params: {
    companyName: string;
    title: string;
    subject: string;
    body: string;
    footerNote?: string;
  }): { subject: string; html: string; text: string } {
    return {
      subject: params.subject,
      html: layout({
        title: params.title,
        preheader: params.body.slice(0, 120),
        companyName: params.companyName,
        body: parrafosDesdeTexto(params.body),
        footerNote: params.footerNote,
      }),
      text: params.footerNote ? `${params.body}\n\n${params.footerNote}` : params.body,
    };
  },

  /** Resumen periódico para el administrador. */
  periodicReport(params: {
    companyName: string;
    periodLabel: string;
    rows: Array<{ label: string; value: string }>;
    dashboardUrl?: string;
  }): { subject: string; html: string; text: string } {
    const body =
      parrafo(
        `Resumen de actividad — <strong>${escapeHtml(params.periodLabel)}</strong>`,
      ) +
      tabla(params.rows.map((r) => filaDato(r.label, r.value)).join('')) +
      (params.dashboardUrl ? boton(params.dashboardUrl, 'Abrir el panel') : '');

    return {
      subject: `Reporte ${params.periodLabel}`,
      html: layout({
        title: `Reporte ${params.periodLabel}`,
        companyName: params.companyName,
        body,
      }),
      text: `Reporte ${params.periodLabel}:\n${params.rows.map((r) => `${r.label}: ${r.value}`).join('\n')}`,
    };
  },
};
