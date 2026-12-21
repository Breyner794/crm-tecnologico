import PDFDocument from 'pdfkit';

/**
 * Formatos impresos de 4Tech: el de ingreso (recepción) y el de salida
 * (orden para el cliente).
 *
 * Calcan la plantilla aprobada por el taller —logo a la izquierda, datos
 * del formato a la derecha, secciones en azul con etiquetas en negrita y
 * el texto legal centrado al pie—, por eso no usan el `PdfBuilder`
 * genérico, que tiene otra composición.
 */

const AZUL = '#2e74b5';
const GRIS = '#a6a6a6';

// Medidas tomadas de la plantilla (carta). El bloque de contenido no
// está centrado en la hoja: así viene en la plantilla del taller.
const MARGEN_IZQ = 80;
const MARGEN_DER = 127;
const MARGEN_SUP = 58;
const MARGEN_INF = 50;
/** La segunda columna arranca donde lo hace en la plantilla. */
const OFFSET_COLUMNA = 196;

const TAM_TITULO_SECCION = 9.5;
const TAM_ETIQUETA = 7;
const ALTO_LINEA = 10.5;

export type Fila = [etiqueta: string, valor: string | null | undefined];

export class Formato4Tech {
  private readonly doc: PDFKit.PDFDocument;
  private readonly fragmentos: Buffer[] = [];
  private readonly ancho: number;

  constructor(opciones: { title: string; subject: string; author: string }) {
    this.doc = new PDFDocument({
      size: 'LETTER',
      margins: {
        top: MARGEN_SUP,
        bottom: MARGEN_INF,
        left: MARGEN_IZQ,
        right: MARGEN_DER,
      },
      info: {
        Title: opciones.title,
        Author: opciones.author,
        Subject: opciones.subject,
        CreationDate: new Date(),
      },
      font: 'Helvetica',
    });

    this.ancho = this.doc.page.width - MARGEN_IZQ - MARGEN_DER;
    this.doc.on('data', (fragmento: Buffer) => this.fragmentos.push(fragmento));
  }

  /** Logo a la izquierda; título y líneas del formato a la derecha. */
  encabezado(opciones: {
    logoPath?: string | null;
    nombreTaller: string;
    titulo: string;
    lineas: string[];
  }): this {
    const y = MARGEN_SUP;
    let altoLogo = 0;

    if (opciones.logoPath) {
      try {
        this.doc.image(opciones.logoPath, MARGEN_IZQ + 22, y + 5, { fit: [152, 32] });
        altoLogo = 37;
      } catch {
        altoLogo = 0;
      }
    }

    if (!altoLogo) {
      this.doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor(AZUL)
        .text(opciones.nombreTaller, MARGEN_IZQ + 22, y + 8, { width: 180 });
      altoLogo = 30;
    }

    this.doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(AZUL)
      .text(opciones.titulo, MARGEN_IZQ, y, { width: this.ancho, align: 'right' });

    this.doc.fontSize(7.5);
    for (const linea of opciones.lineas) {
      this.doc.text(linea, { width: this.ancho, align: 'right', lineGap: 1.5 });
    }

    this.doc.y = Math.max(this.doc.y, y + altoLogo) + 30;
    return this;
  }

  /** Título de sección en azul. */
  seccion(titulo: string): this {
    this.espacio(40);

    this.doc
      .font('Helvetica-Bold')
      .fontSize(TAM_TITULO_SECCION)
      .fillColor(AZUL)
      .text(titulo, MARGEN_IZQ, this.doc.y, { width: this.ancho });

    this.doc.y += 2;
    return this;
  }

  /** Etiquetas una debajo de otra: «Nombre completo: …». */
  lista(filas: Fila[]): this {
    for (const fila of filas) {
      this.par(fila, MARGEN_IZQ, this.ancho);
    }

    this.doc.y += 10;
    return this;
  }

  /** Dos columnas de etiquetas, como «Información sobre el equipo». */
  columnas(izquierda: Fila[], derecha: Fila[]): this {
    const inicioY = this.doc.y;
    const anchoIzq = OFFSET_COLUMNA - 10;
    const anchoDer = this.ancho - OFFSET_COLUMNA;

    for (const fila of izquierda) this.par(fila, MARGEN_IZQ, anchoIzq);
    const finIzq = this.doc.y;

    this.doc.y = inicioY;
    for (const fila of derecha) this.par(fila, MARGEN_IZQ + OFFSET_COLUMNA, anchoDer);
    const finDer = this.doc.y;

    this.doc.y = Math.max(finIzq, finDer) + 10;
    return this;
  }

  /** Texto libre bajo un título: falla, trabajo realizado, recomendaciones. */
  parrafo(texto: string | null | undefined, vacio = 'Sin registrar.'): this {
    const contenido = texto?.trim();

    this.doc
      .font('Helvetica')
      .fontSize(TAM_ETIQUETA + 0.5)
      .fillColor(contenido ? AZUL : GRIS)
      .text(contenido || vacio, MARGEN_IZQ, this.doc.y, {
        width: this.ancho,
        lineGap: 1.5,
      });

    this.doc.y += 10;
    return this;
  }

  /** «Técnico a cargo: …», con el valor en gris cuando está pendiente. */
  linea(etiqueta: string, valor: string, pendiente = false): this {
    this.espacio(20);

    this.doc
      .font('Helvetica-Bold')
      .fontSize(TAM_ETIQUETA)
      .fillColor(AZUL)
      .text(`${etiqueta}: `, MARGEN_IZQ, this.doc.y, {
        width: this.ancho,
        continued: true,
      })
      .font('Helvetica')
      .fillColor(pendiente ? GRIS : AZUL)
      .text(valor);

    this.doc.y += 12;
    return this;
  }

  /** «Total a pagar» en grande y «Método de pago» en la segunda columna. */
  total(total: string, metodoPago: string): this {
    this.espacio(30);
    const y = this.doc.y;

    this.doc
      .font('Helvetica-Bold')
      .fontSize(TAM_TITULO_SECCION)
      .fillColor(AZUL)
      .text('Total a pagar: ', MARGEN_IZQ, y, {
        width: OFFSET_COLUMNA - 10,
        continued: true,
      })
      .text(total);

    this.doc
      .font('Helvetica-Bold')
      .fontSize(TAM_ETIQUETA)
      .text('Método de pago: ', MARGEN_IZQ + OFFSET_COLUMNA, y + 2, {
        width: this.ancho - OFFSET_COLUMNA,
        continued: true,
      })
      .font('Helvetica')
      .text(metodoPago);

    this.doc.y = y + 22;
    return this;
  }

  /** Bloque centrado en negrita: términos, garantía, dirección. */
  centrado(parrafos: string[], separacion = 14): this {
    const alto = parrafos.reduce(
      (suma, p) =>
        suma +
        this.doc
          .font('Helvetica-Bold')
          .fontSize(TAM_ETIQUETA)
          .heightOfString(p, { width: this.ancho, align: 'center', lineGap: 1.5 }),
      0,
    );
    this.espacio(alto + separacion);

    this.doc.font('Helvetica-Bold').fontSize(TAM_ETIQUETA).fillColor(AZUL);

    for (const parrafo of parrafos) {
      this.doc.text(parrafo, MARGEN_IZQ, this.doc.y, {
        width: this.ancho,
        align: 'center',
        lineGap: 1.5,
      });
    }

    this.doc.y += separacion;
    return this;
  }

  async build(): Promise<Buffer> {
    return new Promise((resolver, rechazar) => {
      this.doc.on('end', () => resolver(Buffer.concat(this.fragmentos)));
      this.doc.on('error', rechazar);
      this.doc.end();
    });
  }

  // ------------------------------------------------------------------

  private par([etiqueta, valor]: Fila, x: number, ancho: number): void {
    this.espacio(ALTO_LINEA + 4);
    const y = this.doc.y;

    this.doc
      .font('Helvetica-Bold')
      .fontSize(TAM_ETIQUETA)
      .fillColor(AZUL)
      .text(`${etiqueta}: `, x, y, { width: ancho, continued: true, lineGap: 1 })
      .font('Helvetica')
      .text(valor?.trim() || '—');

    this.doc.y = Math.max(this.doc.y, y + ALTO_LINEA);
  }

  private espacio(alto: number): void {
    if (this.doc.y + alto > this.doc.page.height - MARGEN_INF) {
      this.doc.addPage();
    }
  }
}

// ---------------------------------------------------------------------
//  Textos fijos de la plantilla
// ---------------------------------------------------------------------

export const TERMINOS_INGRESO =
  'Términos y condiciones de ingreso: El servicio técnico de 4Tech realizará la ' +
  'revisión del equipo y, en caso de detectar trabajos previos o fallas no ' +
  'relacionadas con el servicio solicitado, lo notificará oportunamente al cliente, ' +
  'sin asumir responsabilidad por daños, modificaciones o desperfectos derivados de ' +
  'intervenciones anteriores o realizadas por terceros. Asimismo, el taller no ' +
  'responde por la pérdida, daño o alteración de la información almacenada en el ' +
  'equipo, siendo responsabilidad exclusiva del cliente contar con una copia de ' +
  'respaldo antes del ingreso. Finalmente, una vez notificada la finalización del ' +
  'servicio, el cliente dispondrá de un plazo máximo de seis (6) meses para reclamar ' +
  'su equipo; transcurrido este tiempo, 4Tech no asumirá responsabilidad alguna por ' +
  'los equipos dejados en el local.';

export const GARANTIA_SALIDA = [
  'La garantía cubre únicamente fallas derivadas del servicio de reparación y/o ' +
    'de las piezas reemplazadas.',
  '- Se excluyen daños por golpes, rayones, humedad, sobrecarga eléctrica, ' +
    'manipulación inadecuada, desgaste natural o intervenciones de terceros.',
];

export const DIRECCION_4TECH =
  'Avenida 5 N° 23DN - 68, Barrio: San Vicente _ Centro Comercial La Pasarela _ ' +
  'Local 2-53 _ Telefono: 3175684157 _ Email: 4tech.saje@gmail.com_ Cali - Valle ' +
  'del Cauca';
