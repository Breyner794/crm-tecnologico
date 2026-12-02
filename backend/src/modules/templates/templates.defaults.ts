import { TemplateChannel, TemplateKind } from '@prisma/client';

/** Plantilla tal como viene de fábrica. */
export interface PlantillaPorDefecto {
  key: string;
  name: string;
  channel: TemplateChannel;
  kind: TemplateKind;
  subject?: string;
  body: string;
  footerNote?: string;
}

/**
 * Textos de fábrica.
 *
 * Son los mismos que hasta ahora vivían en los ajustes
 * (`documentos.textoGarantia`, `documentos.textoRecepcion`) y en los
 * literales de los documentos y los correos. Aquí quedan en un solo
 * sitio para poder restaurarlos cuando el administrador se arrepienta
 * de una edición.
 */
export const PLANTILLAS_POR_DEFECTO: PlantillaPorDefecto[] = [
  // --- Documentos imprimibles ---
  {
    key: 'orden.recepcion',
    name: 'Comprobante de recepción',
    channel: TemplateChannel.DOCUMENT,
    kind: TemplateKind.ORDER_INTAKE,
    body:
      'El cliente declara haber entregado el equipo en las condiciones aquí ' +
      'descritas y autoriza su revisión. El taller no responde por la pérdida ' +
      'de información: es responsabilidad del cliente contar con respaldo.',
    footerNote:
      'Conserva este comprobante y tu número de orden {{orden.numero}}: lo ' +
      'necesitarás para consultar el avance y para retirar el equipo.',
  },
  {
    key: 'orden.entrega',
    name: 'Documento de orden de servicio',
    channel: TemplateChannel.DOCUMENT,
    kind: TemplateKind.ORDER_DELIVERY,
    body:
      'La garantía cubre exclusivamente la falla reparada y los componentes ' +
      'instalados que se detallan en este documento. Queda sin efecto por ' +
      'golpes, humedad, variaciones de voltaje, sellos violados o ' +
      'intervención de terceros.',
    footerNote:
      'Para cualquier reclamo presenta este documento con el número de orden ' +
      '{{orden.numero}}.',
  },
  {
    key: 'venta.factura',
    name: 'Factura simple de venta',
    channel: TemplateChannel.DOCUMENT,
    kind: TemplateKind.SALE_INVOICE,
    body:
      'La garantía cubre exclusivamente los artículos detallados en este ' +
      'comprobante y por el plazo indicado en cada línea. Queda sin efecto ' +
      'por golpes, humedad, variaciones de voltaje, sellos violados o ' +
      'intervención de terceros.',
    footerNote:
      'Documento de venta {{venta.numero}} emitido por {{empresa.nombre}}. ' +
      'No es una factura electrónica.',
  },

  // --- Correos al cliente ---
  {
    key: 'correo.seguimiento',
    name: 'Correo de orden registrada',
    channel: TemplateChannel.EMAIL,
    kind: TemplateKind.ORDER_INTAKE,
    subject: 'Orden {{orden.numero}} registrada — sigue tu reparación',
    body:
      'Hola {{cliente.nombre}}, recibimos tu equipo {{equipo.marca}} ' +
      '{{equipo.modelo}} y abrimos la orden {{orden.numero}}.\n\n' +
      'Puedes consultar el avance en cualquier momento con este enlace ' +
      'personal:\n{{orden.enlaceSeguimiento}}\n\n' +
      'Guarda tu número de orden {{orden.numero}}: lo necesitarás para ' +
      'retirar el equipo.',
    footerNote:
      'Si el enlace no funciona, consulta con tu número de orden en nuestra ' +
      'página de seguimiento.',
  },
  {
    key: 'correo.avance',
    name: 'Correo de avance del trabajo',
    channel: TemplateChannel.EMAIL,
    kind: TemplateKind.ORDER_PROGRESS,
    subject: 'Orden {{orden.numero}}: {{orden.estado}}',
    body:
      'Hola {{cliente.nombre}}, tu orden {{orden.numero}} está en estado: ' +
      '{{orden.estado}}.\n\n' +
      'Diagnóstico: {{orden.diagnostico}}\n\n' +
      'Puedes ver el detalle aquí:\n{{orden.enlaceSeguimiento}}',
  },
  {
    key: 'correo.entrega',
    name: 'Correo de equipo listo',
    channel: TemplateChannel.EMAIL,
    kind: TemplateKind.ORDER_DELIVERY,
    subject: 'Tu equipo está listo — orden {{orden.numero}}',
    body:
      'Hola {{cliente.nombre}}, terminamos el trabajo de la orden ' +
      '{{orden.numero}} sobre tu {{equipo.marca}} {{equipo.modelo}}.\n\n' +
      'Trabajo realizado: {{orden.solucion}}\n' +
      'Total a pagar: {{orden.total}} {{orden.moneda}}\n\n' +
      'Puedes pasar a retirarlo en {{empresa.direccion}}. Trae tu número de ' +
      'orden {{orden.numero}}.',
    footerNote: 'Si necesitas coordinar la entrega, escríbenos a {{empresa.correo}}.',
  },

  // --- WhatsApp: solo se guarda y se expone; el envío lo arma el frontend ---
  {
    key: 'whatsapp.avance',
    name: 'Mensaje de avance por WhatsApp',
    channel: TemplateChannel.WHATSAPP,
    kind: TemplateKind.ORDER_PROGRESS,
    body:
      'Hola {{cliente.nombre}}, somos {{empresa.nombre}}. Tu orden ' +
      '{{orden.numero}} está en estado: {{orden.estado}}. Consulta el avance ' +
      'aquí: {{orden.enlaceSeguimiento}}',
  },
  {
    key: 'whatsapp.entrega',
    name: 'Mensaje de equipo listo por WhatsApp',
    channel: TemplateChannel.WHATSAPP,
    kind: TemplateKind.ORDER_DELIVERY,
    body:
      'Hola {{cliente.nombre}}, tu equipo de la orden {{orden.numero}} ya está ' +
      'listo. Total a pagar: {{orden.total}} {{orden.moneda}}. Te esperamos en ' +
      '{{empresa.direccion}}.',
  },
];

// ---------------------------------------------------------------------
//  Catálogo de marcadores
// ---------------------------------------------------------------------

export interface Marcador {
  key: string;
  description: string;
  example: string;
}

export interface GrupoMarcadores {
  group: string;
  markers: Marcador[];
}

const EMPRESA: GrupoMarcadores = {
  group: 'Empresa',
  markers: [
    {
      key: 'empresa.nombre',
      description: 'Nombre del taller',
      example: 'Servicio Técnico Andino',
    },
    {
      key: 'empresa.identificacion',
      description: 'NIT o identificación fiscal',
      example: '900123456-7',
    },
    {
      key: 'empresa.direccion',
      description: 'Dirección del local',
      example: 'Calle 10 #4-55, Cali',
    },
    {
      key: 'empresa.telefono',
      description: 'Teléfono de contacto',
      example: '+57 318 555 0199',
    },
    {
      key: 'empresa.correo',
      description: 'Correo de contacto',
      example: 'contacto@taller.test',
    },
    { key: 'fecha.hoy', description: 'Fecha de hoy', example: '29/11/2026' },
  ],
};

const CLIENTE: GrupoMarcadores = {
  group: 'Cliente',
  markers: [
    {
      key: 'cliente.nombre',
      description: 'Nombre o razón social',
      example: 'María Restrepo',
    },
    {
      key: 'cliente.codigo',
      description: 'Código interno del cliente',
      example: 'CLI-000123',
    },
    { key: 'cliente.documento', description: 'Documento o NIT', example: '1098765432' },
    {
      key: 'cliente.telefono',
      description: 'Teléfono principal',
      example: '+57 300 123 4567',
    },
    {
      key: 'cliente.correo',
      description: 'Correo del cliente',
      example: 'maria@correo.test',
    },
    { key: 'cliente.ciudad', description: 'Ciudad del cliente', example: 'Cali' },
  ],
};

const EQUIPO: GrupoMarcadores = {
  group: 'Equipo',
  markers: [
    { key: 'equipo.tipo', description: 'Tipo de equipo', example: 'Portátil' },
    { key: 'equipo.marca', description: 'Marca', example: 'Lenovo' },
    { key: 'equipo.modelo', description: 'Modelo', example: 'ThinkPad T480' },
    { key: 'equipo.serie', description: 'Número de serie', example: 'PF1XJ9K2' },
    {
      key: 'equipo.etiqueta',
      description: 'Etiqueta interna del taller',
      example: 'EQ-0241',
    },
  ],
};

const ORDEN: GrupoMarcadores = {
  group: 'Orden de servicio',
  markers: [
    { key: 'orden.numero', description: 'Número de la orden', example: 'ORD-2026-00142' },
    { key: 'orden.estado', description: 'Estado actual', example: 'En reparación' },
    { key: 'orden.prioridad', description: 'Prioridad', example: 'Normal' },
    { key: 'orden.tipoServicio', description: 'Tipo de servicio', example: 'Hardware' },
    {
      key: 'orden.problema',
      description: 'Falla reportada por el cliente',
      example: 'No enciende',
    },
    {
      key: 'orden.diagnostico',
      description: 'Diagnóstico del técnico',
      example: 'Fuente dañada',
    },
    {
      key: 'orden.solucion',
      description: 'Trabajo realizado',
      example: 'Se reemplazó la fuente',
    },
    {
      key: 'orden.recomendaciones',
      description: 'Recomendaciones al cliente',
      example: 'Usar regulador de voltaje',
    },
    { key: 'orden.tecnico', description: 'Técnico responsable', example: 'Andrés Gómez' },
    {
      key: 'orden.manoDeObra',
      description: 'Importe de la mano de obra',
      example: '120000.00',
    },
    {
      key: 'orden.componentes',
      description: 'Importe de los componentes',
      example: '85000.00',
    },
    { key: 'orden.descuento', description: 'Descuento aplicado', example: '0.00' },
    { key: 'orden.total', description: 'Total de la orden', example: '205000.00' },
    { key: 'orden.moneda', description: 'Moneda de la orden', example: 'COP' },
    {
      key: 'orden.fechaRecepcion',
      description: 'Fecha en que se recibió el equipo',
      example: '20/11/2026',
    },
    {
      key: 'orden.fechaPromesa',
      description: 'Fecha prometida de entrega',
      example: '23/11/2026',
    },
    {
      key: 'orden.fechaEntrega',
      description: 'Fecha de entrega real',
      example: '24/11/2026',
    },
    {
      key: 'orden.diasGarantiaServicio',
      description: 'Días de garantía de la mano de obra',
      example: '30',
    },
    {
      key: 'orden.enlaceSeguimiento',
      description: 'Enlace público para consultar el avance',
      example: 'https://taller.test/seguimiento/abc123',
    },
  ],
};

const VENTA: GrupoMarcadores = {
  group: 'Venta',
  markers: [
    { key: 'venta.numero', description: 'Número de la venta', example: 'VTA-2026-00087' },
    { key: 'venta.fecha', description: 'Fecha de la venta', example: '28/11/2026' },
    {
      key: 'venta.vendedor',
      description: 'Quien atendió la venta',
      example: 'Laura Peña',
    },
    {
      key: 'venta.items',
      description: 'Listado de artículos, uno por línea',
      example: '2 x Memoria RAM 8 GB — 180000.00',
    },
    {
      key: 'venta.subtotal',
      description: 'Subtotal antes de impuesto',
      example: '180000.00',
    },
    { key: 'venta.descuento', description: 'Descuento aplicado', example: '0.00' },
    { key: 'venta.impuesto', description: 'Impuesto', example: '34200.00' },
    { key: 'venta.total', description: 'Total de la venta', example: '214200.00' },
    { key: 'venta.moneda', description: 'Moneda de la venta', example: 'COP' },
    { key: 'venta.metodoPago', description: 'Forma de pago', example: 'Efectivo' },
  ],
};

/**
 * Qué grupos de marcadores ofrece cada tipo de plantilla. Mostrar los de
 * venta al editar un correo de recepción solo invita a equivocarse.
 */
export const MARCADORES_POR_TIPO: Record<TemplateKind, GrupoMarcadores[]> = {
  ORDER_INTAKE: [EMPRESA, CLIENTE, EQUIPO, ORDEN],
  ORDER_PROGRESS: [EMPRESA, CLIENTE, EQUIPO, ORDEN],
  ORDER_DELIVERY: [EMPRESA, CLIENTE, EQUIPO, ORDEN],
  SALE_INVOICE: [EMPRESA, CLIENTE, VENTA],
  WARRANTY: [EMPRESA, CLIENTE, EQUIPO, ORDEN, VENTA],
  GENERIC: [EMPRESA, CLIENTE, EQUIPO, ORDEN, VENTA],
};

/** Datos de ejemplo para la vista previa cuando no se pasa una orden real. */
export function datosDeEjemplo(kind: TemplateKind): Record<string, string> {
  const datos: Record<string, string> = {};

  for (const grupo of MARCADORES_POR_TIPO[kind]) {
    for (const marcador of grupo.markers) {
      datos[marcador.key] = marcador.example;
    }
  }

  return datos;
}
