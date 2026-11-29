import type { TemplateChannel, TemplateKind } from '@/types';

/** Nombres en español de los canales y los tipos de plantilla. */
export const ETIQUETAS_CANAL: Record<TemplateChannel, string> = {
  EMAIL: 'Correo',
  DOCUMENT: 'Documento',
  WHATSAPP: 'WhatsApp',
};

export const DESCRIPCIONES_CANAL: Record<TemplateChannel, string> = {
  EMAIL: 'Mensajes que se envían al cliente por correo.',
  DOCUMENT: 'Textos narrativos y pies legales de los PDF que se imprimen.',
  WHATSAPP: 'Mensajes para enviar por WhatsApp.',
};

export const ETIQUETAS_TIPO_PLANTILLA: Record<TemplateKind, string> = {
  ORDER_INTAKE: 'Recepción del equipo',
  ORDER_PROGRESS: 'Avance del trabajo',
  ORDER_DELIVERY: 'Entrega del equipo',
  SALE_INVOICE: 'Venta o factura',
  WARRANTY: 'Garantía',
  GENERIC: 'Genérica',
};

/** Orden en que se muestran los canales en la pantalla. */
export const ORDEN_CANALES: TemplateChannel[] = ['DOCUMENT', 'EMAIL', 'WHATSAPP'];
