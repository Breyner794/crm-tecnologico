import PDFDocument from 'pdfkit';

export interface DatosEmpresa {
  name: string;
  documentId?: string;
  address?: string;
  phone?: string;
  email?: string;
  logoPath?: string;
}

const COLORES = {
  texto: '#0f172a',
  suave: '#64748b',
  borde: '#cbd5e1',
  bordeSuave: '#e2e8f0',
  acento: '#1d4ed8',
  fondo: '#f1f5f9',
};

const MARGEN = 45;

/**
 * Constructor de documentos PDF.
 *
 * Envuelve pdfkit en operaciones del dominio —encabezado, tabla de
 * datos, bloque de texto, firma— para que los servicios no tengan que
 * calcular coordenadas a mano. Se eligió pdfkit en lugar de un
 * generador basado en navegador para no arrastrar Chromium al servidor.
 */
export class PdfBuilder {
  private readonly doc: PDFKit.PDFDocument;
  private readonly fragmentos: Buffer[] = [];
  private readonly anchoUtil: number;

  constructor(
    private readonly empresa: DatosEmpresa,
    opciones?: { title?: string; subject?: string },
  ) {
    this.doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: MARGEN, bottom: MARGEN, left: MARGEN, right: MARGEN },
      // Necesario para poder volver sobre las páginas ya escritas y
      // estampar el pie con la paginación una vez se sabe el total.
      bufferPages: true,
      info: {
        Title: opciones?.title ?? 'Documento',
        Author: empresa.name,
        Subject: opciones?.subject,
        CreationDate: new Date(),
      },
      // Las fuentes estándar cubren los acentos y la ñ sin tener que
      // empaquetar un archivo de fuente.
      font: 'Helvetica',
    });

    this.anchoUtil = this.doc.page.width - MARGEN * 2;
    this.doc.on('data', (fragmento: Buffer) => this.fragmentos.push(fragmento));
  }

  // ------------------------------------------------------------------
  //  Estructura
  // ------------------------------------------------------------------

  /** Encabezado con los datos de la empresa y el título del documento. */
  header(titulo: string, referencia: string, subtitulo?: string): this {
    const inicioY = this.doc.y;

    if (this.empresa.logoPath) {
      try {
        // Sin `align`: pdfkit solo admite centrar o alinear a la derecha
        // en imágenes, y aquí el logo ya va en el margen izquierdo.
        this.doc.image(this.empresa.logoPath, MARGEN, inicioY, { fit: [120, 44] });
        this.doc.y = inicioY + 52;
      } catch {
        // Un logo ilegible no debe impedir emitir el documento.
        this.companyBlock(inicioY);
      }
    } else {
      this.companyBlock(inicioY);
    }

    // Título y referencia, alineados a la derecha del encabezado.
    this.doc
      .fontSize(16)
      .fillColor(COLORES.texto)
      .font('Helvetica-Bold')
      .text(titulo.toUpperCase(), MARGEN, inicioY, {
        width: this.anchoUtil,
        align: 'right',
      });

    this.doc
      .fontSize(11)
      .font('Helvetica-Bold')
      .fillColor(COLORES.acento)
      .text(referencia, { width: this.anchoUtil, align: 'right' });

    if (subtitulo) {
      this.doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor(COLORES.suave)
        .text(subtitulo, { width: this.anchoUtil, align: 'right' });
    }

    this.doc
      .fontSize(8.5)
      .font('Helvetica')
      .fillColor(COLORES.suave)
      .text(`Emitido el ${new Date().toLocaleString('es')}`, {
        width: this.anchoUtil,
        align: 'right',
      });

    this.doc.moveDown(0.8);
    return this.divider();
  }

  private companyBlock(inicioY: number): void {
    this.doc
      .fontSize(13)
      .font('Helvetica-Bold')
      .fillColor(COLORES.texto)
      .text(this.empresa.name, MARGEN, inicioY, { width: this.anchoUtil * 0.55 });

    const lineas = [
      this.empresa.documentId ? `NIT/ID: ${this.empresa.documentId}` : null,
      this.empresa.address,
      [this.empresa.phone, this.empresa.email].filter(Boolean).join(' · '),
    ].filter((l): l is string => !!l && l.trim() !== '');

    this.doc.fontSize(8.5).font('Helvetica').fillColor(COLORES.suave);

    for (const linea of lineas) {
      this.doc.text(linea, { width: this.anchoUtil * 0.55 });
    }
  }

  divider(espacio = 0.6): this {
    const y = this.doc.y + 2;

    this.doc
      .moveTo(MARGEN, y)
      .lineTo(this.doc.page.width - MARGEN, y)
      .lineWidth(0.8)
      .strokeColor(COLORES.borde)
      .stroke();

    this.doc.moveDown(espacio);
    return this;
  }

  /** Título de sección. */
  section(titulo: string): this {
    this.ensureSpace(60);

    this.doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor(COLORES.acento)
      .text(titulo.toUpperCase(), MARGEN, this.doc.y);

    this.doc.moveDown(0.3);
    return this;
  }

  /**
   * Pares etiqueta/valor en dos columnas. Es el formato de casi todos
   * los bloques: datos del cliente, del equipo, fechas.
   */
  dataGrid(filas: Array<[string, string | null | undefined]>, columnas = 2): this {
    const visibles = filas.filter(([, valor]) => valor !== null && valor !== undefined);
    if (visibles.length === 0) return this;

    const anchoColumna = this.anchoUtil / columnas;
    const altoFila = 15;

    for (let i = 0; i < visibles.length; i += columnas) {
      this.ensureSpace(altoFila + 10);
      const y = this.doc.y;

      for (let c = 0; c < columnas; c += 1) {
        const fila = visibles[i + c];
        if (!fila) continue;

        const [etiqueta, valor] = fila;
        const x = MARGEN + c * anchoColumna;

        this.doc
          .fontSize(7.5)
          .font('Helvetica')
          .fillColor(COLORES.suave)
          .text(etiqueta.toUpperCase(), x, y, { width: anchoColumna - 10 });

        this.doc
          .fontSize(9.5)
          .font('Helvetica-Bold')
          .fillColor(COLORES.texto)
          .text(String(valor ?? '—'), x, y + 8.5, { width: anchoColumna - 10 });
      }

      this.doc.y = y + altoFila + 8;
    }

    this.doc.moveDown(0.3);
    return this;
  }

  /** Bloque de texto largo: diagnóstico, solución, recomendaciones. */
  paragraph(texto: string | null | undefined, opciones?: { placeholder?: string }): this {
    const contenido = texto?.trim() || opciones?.placeholder;
    if (!contenido) return this;

    this.ensureSpace(40);

    this.doc
      .fontSize(9.5)
      .font('Helvetica')
      .fillColor(texto?.trim() ? COLORES.texto : COLORES.suave)
      .text(contenido, MARGEN, this.doc.y, {
        width: this.anchoUtil,
        align: 'left',
        lineGap: 2,
      });

    this.doc.moveDown(0.6);
    return this;
  }

  /** Texto destacado sobre fondo gris: avisos legales, condiciones. */
  notice(texto: string): this {
    this.ensureSpace(60);

    const padding = 9;
    const alto =
      this.doc
        .fontSize(8)
        .font('Helvetica')
        .heightOfString(texto, {
          width: this.anchoUtil - padding * 2,
          lineGap: 1.5,
        }) +
      padding * 2;

    this.doc
      .roundedRect(MARGEN, this.doc.y, this.anchoUtil, alto, 4)
      .fillColor(COLORES.fondo)
      .fill();

    this.doc
      .fillColor(COLORES.suave)
      .fontSize(8)
      .font('Helvetica')
      .text(texto, MARGEN + padding, this.doc.y + padding, {
        width: this.anchoUtil - padding * 2,
        lineGap: 1.5,
      });

    this.doc.y += padding;
    this.doc.moveDown(0.8);
    return this;
  }

  /**
   * Tabla con anchos relativos. `align` permite alinear a la derecha las
   * columnas de importes, que es como se leen las cifras.
   */
  table(
    encabezados: string[],
    filas: Array<Array<string | number>>,
    opciones?: {
      widths?: number[];
      align?: Array<'left' | 'right' | 'center'>;
      emptyMessage?: string;
    },
  ): this {
    if (filas.length === 0) {
      if (opciones?.emptyMessage) {
        this.doc
          .fontSize(9)
          .font('Helvetica-Oblique')
          .fillColor(COLORES.suave)
          .text(opciones.emptyMessage, MARGEN, this.doc.y, { width: this.anchoUtil });
        this.doc.moveDown(0.7);
      }
      return this;
    }

    const pesos = opciones?.widths ?? encabezados.map(() => 1 / encabezados.length);
    const anchos = pesos.map((p) => this.anchoUtil * p);
    const alineaciones = opciones?.align ?? encabezados.map(() => 'left' as const);

    this.ensureSpace(50);

    // --- Encabezado ---
    const yEncabezado = this.doc.y;

    this.doc
      .rect(MARGEN, yEncabezado, this.anchoUtil, 19)
      .fillColor(COLORES.fondo)
      .fill();

    this.doc.fontSize(8).font('Helvetica-Bold').fillColor(COLORES.suave);

    let x = MARGEN;
    encabezados.forEach((titulo, i) => {
      this.doc.text(titulo.toUpperCase(), x + 5, yEncabezado + 6, {
        width: anchos[i] - 10,
        align: alineaciones[i],
      });
      x += anchos[i];
    });

    this.doc.y = yEncabezado + 19;

    // --- Filas ---
    for (const fila of filas) {
      const altoNecesario =
        Math.max(
          ...fila.map((celda, i) =>
            this.doc
              .fontSize(9)
              .font('Helvetica')
              .heightOfString(String(celda), {
                width: anchos[i] - 10,
              }),
          ),
        ) + 10;

      this.ensureSpace(altoNecesario + 6);

      const y = this.doc.y;
      x = MARGEN;

      this.doc.fontSize(9).font('Helvetica').fillColor(COLORES.texto);

      fila.forEach((celda, i) => {
        this.doc.text(String(celda), x + 5, y + 5, {
          width: anchos[i] - 10,
          align: alineaciones[i],
        });
        x += anchos[i];
      });

      this.doc.y = y + altoNecesario;

      this.doc
        .moveTo(MARGEN, this.doc.y)
        .lineTo(this.doc.page.width - MARGEN, this.doc.y)
        .lineWidth(0.5)
        .strokeColor(COLORES.bordeSuave)
        .stroke();
    }

    this.doc.moveDown(0.7);
    return this;
  }

  /** Bloque de totales alineado a la derecha. */
  totals(filas: Array<[string, string]>, opciones?: { destacarUltima?: boolean }): this {
    this.ensureSpace(filas.length * 16 + 20);

    const anchoBloque = 230;
    const x = this.doc.page.width - MARGEN - anchoBloque;

    filas.forEach(([etiqueta, valor], indice) => {
      const esUltima = indice === filas.length - 1;
      const destacar = esUltima && opciones?.destacarUltima !== false;
      const y = this.doc.y;

      if (destacar) {
        this.doc
          .moveTo(x, y - 3)
          .lineTo(this.doc.page.width - MARGEN, y - 3)
          .lineWidth(0.8)
          .strokeColor(COLORES.borde)
          .stroke();
      }

      this.doc
        .fontSize(destacar ? 11 : 9.5)
        .font(destacar ? 'Helvetica-Bold' : 'Helvetica')
        .fillColor(destacar ? COLORES.texto : COLORES.suave)
        .text(etiqueta, x, y + (destacar ? 3 : 0), {
          width: anchoBloque * 0.55,
          align: 'left',
        });

      this.doc
        .font('Helvetica-Bold')
        .fillColor(COLORES.texto)
        .text(valor, x + anchoBloque * 0.55, y + (destacar ? 3 : 0), {
          width: anchoBloque * 0.45,
          align: 'right',
        });

      this.doc.y = y + (destacar ? 20 : 15);
    });

    this.doc.moveDown(0.6);
    return this;
  }

  /** Líneas de firma al pie del documento. */
  signatures(etiquetas: string[]): this {
    // Las firmas van al final: si no cabe el bloque completo, página nueva.
    this.ensureSpace(90);
    this.doc.moveDown(1.8);

    const ancho = this.anchoUtil / etiquetas.length;
    const y = this.doc.y;

    etiquetas.forEach((etiqueta, i) => {
      const x = MARGEN + i * ancho;
      const inicioLinea = x + 12;
      const finLinea = x + ancho - 12;

      this.doc
        .moveTo(inicioLinea, y)
        .lineTo(finLinea, y)
        .lineWidth(0.8)
        .strokeColor(COLORES.texto)
        .stroke();

      this.doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor(COLORES.suave)
        .text(etiqueta, inicioLinea, y + 5, {
          width: finLinea - inicioLinea,
          align: 'center',
        });
    });

    this.doc.y = y + 26;
    return this;
  }

  /** Pie de página con la paginación, en todas las páginas. */
  footer(texto?: string): this {
    const rango = this.doc.bufferedPageRange();

    for (let i = rango.start; i < rango.start + rango.count; i += 1) {
      this.doc.switchToPage(i);

      const y = this.doc.page.height - 32;

      this.doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor(COLORES.suave)
        .text(texto ?? this.empresa.name, MARGEN, y, {
          width: this.anchoUtil * 0.7,
          align: 'left',
        });

      this.doc.text(
        `Página ${i - rango.start + 1} de ${rango.count}`,
        MARGEN + this.anchoUtil * 0.7,
        y,
        { width: this.anchoUtil * 0.3, align: 'right' },
      );
    }

    return this;
  }

  // ------------------------------------------------------------------

  /** Salta de página si no queda espacio suficiente para el bloque. */
  private ensureSpace(alto: number): void {
    if (this.doc.y + alto > this.doc.page.height - MARGEN - 40) {
      this.doc.addPage();
    }
  }

  /** Cierra el documento y devuelve el PDF completo. */
  async build(): Promise<Buffer> {
    return new Promise((resolver, rechazar) => {
      this.doc.on('end', () => resolver(Buffer.concat(this.fragmentos)));
      this.doc.on('error', rechazar);
      this.doc.end();
    });
  }
}
