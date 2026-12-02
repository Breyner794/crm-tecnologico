/**
 * Semilla de datos inicial.
 *
 * Crea lo imprescindible para poder entrar y trabajar: el usuario
 * administrador, las categorías de inventario y documentación, y los
 * ajustes de los documentos. Con SEED_DEMO_DATA=true añade además
 * clientes, equipos, inventario y órdenes de ejemplo para poder ver la
 * aplicación con contenido.
 *
 * Es idempotente: se puede ejecutar varias veces sin duplicar nada.
 */

import {
  CustomerType,
  EquipmentType,
  HelpResourceKind,
  ItemCondition,
  OrderPriority,
  OrderStatus,
  PriceTier,
  Prisma,
  PrismaClient,
  ServiceKind,
  StockMovementType,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { PLANTILLAS_POR_DEFECTO } from '../src/modules/templates/templates.defaults';
import { randomBytes } from 'node:crypto';
import * as dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

// ---------------------------------------------------------------------
//  Utilidades
// ---------------------------------------------------------------------

const log = (mensaje: string) => console.log(`  ${mensaje}`);
const seccion = (titulo: string) => console.log(`\n▸ ${titulo}`);

async function hash(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

function token(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

function slugify(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Número legible usando el mismo contador que la aplicación. */
async function nextNumber(prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  const id = `${prefix}-${year}`;

  const counter = await prisma.counter.upsert({
    where: { id },
    create: { id, prefix, year, value: 1 },
    update: { value: { increment: 1 } },
  });

  return `${prefix}-${year}-${String(counter.value).padStart(6, '0')}`;
}

function diasAtras(dias: number): Date {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() - dias);
  return fecha;
}

// ---------------------------------------------------------------------
//  1. Usuario administrador
// ---------------------------------------------------------------------

async function seedAdmin() {
  seccion('Usuario administrador');

  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@local.test').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'CambiarEnElPrimerIngreso1!';
  const fullName = process.env.SEED_ADMIN_NAME ?? 'Administrador';

  const existente = await prisma.user.findUnique({ where: { email } });

  if (existente) {
    log(`Ya existe: ${email} — no se modifica su contraseña`);
    return existente;
  }

  const admin = await prisma.user.create({
    data: {
      email,
      fullName,
      passwordHash: await hash(password),
      role: UserRole.ADMIN,
      isActive: true,
      // El administrador inicial se crea ya confirmado: si no, nadie
      // podría entrar para configurar el envío de correos.
      emailVerifiedAt: new Date(),
    },
  });

  log(`Creado: ${email}`);
  log('Contraseña: la de SEED_ADMIN_PASSWORD — cámbiala al entrar');

  return admin;
}

/** Técnicos de ejemplo, para probar la asignación de órdenes. */
async function seedTechnicians() {
  seccion('Técnicos de ejemplo');

  const tecnicos = [
    { email: 'tecnico1@local.test', fullName: 'Carlos Ramírez', phone: '+57 300 111 1111' },
    { email: 'tecnico2@local.test', fullName: 'Ana Morales', phone: '+57 300 222 2222' },
  ];

  const creados = [];

  for (const datos of tecnicos) {
    const existente = await prisma.user.findUnique({ where: { email: datos.email } });

    if (existente) {
      log(`Ya existe: ${datos.email}`);
      creados.push(existente);
      continue;
    }

    const tecnico = await prisma.user.create({
      data: {
        ...datos,
        passwordHash: await hash('Tecnico2026!Demo'),
        role: UserRole.TECHNICIAN,
        isActive: true,
        emailVerifiedAt: new Date(),
      },
    });

    log(`Creado: ${datos.email} (contraseña: Tecnico2026!Demo)`);
    creados.push(tecnico);
  }

  return creados;
}

// ---------------------------------------------------------------------
//  2. Ajustes de los documentos
// ---------------------------------------------------------------------

async function seedSettings() {
  seccion('Ajustes');

  const ajustes: Array<{
    key: string;
    value: Prisma.InputJsonValue;
    description: string;
    isPublic: boolean;
  }> = [
    {
      key: 'documentos.textoGarantia',
      value:
        'La garantía cubre exclusivamente la falla reparada y los componentes ' +
        'instalados que se detallan en este documento. Queda sin efecto por ' +
        'golpes, humedad, variaciones de voltaje, sellos violados o ' +
        'intervención de terceros.',
      description: 'Texto de garantía al pie de los documentos',
      isPublic: false,
    },
    {
      key: 'documentos.textoRecepcion',
      value:
        'El cliente declara haber entregado el equipo en las condiciones aquí ' +
        'descritas y autoriza su revisión. El taller no responde por la pérdida ' +
        'de información: es responsabilidad del cliente contar con respaldo.',
      description: 'Aviso legal del comprobante de recepción',
      isPublic: false,
    },
    {
      key: 'documentos.diasRetiroEquipo',
      value: 30,
      description: 'Días para retirar el equipo tras el aviso',
      isPublic: true,
    },
    {
      key: 'tablero.segundosRefresco',
      value: 30,
      description: 'Refresco del tablero de pendientes, en segundos',
      isPublic: true,
    },
    {
      key: 'tablero.mensaje',
      value: 'Consulta el avance de tu equipo por tu número de orden.',
      description: 'Mensaje de la pantalla del local',
      isPublic: true,
    },
    {
      key: 'ordenes.diasPromesaPorDefecto',
      value: 3,
      description: 'Días que se suman por defecto a la fecha prometida',
      isPublic: false,
    },
    {
      key: 'marca.logoSidebar',
      value: '',
      description: 'Logotipo del menú lateral y de la pantalla de acceso',
      isPublic: true,
    },
    {
      key: 'marca.favicon',
      value: '',
      description: 'Icono de la pestaña del navegador',
      isPublic: true,
    },
  ];

  let creados = 0;

  for (const ajuste of ajustes) {
    const existente = await prisma.setting.findUnique({ where: { key: ajuste.key } });
    if (existente) continue;

    await prisma.setting.create({ data: ajuste });
    creados += 1;
  }

  log(`${creados} ajuste(s) creado(s), ${ajustes.length - creados} ya existía(n)`);
}

// ---------------------------------------------------------------------
//  3. Plantillas de correos y documentos
// ---------------------------------------------------------------------

async function seedTemplates() {
  seccion('Plantillas');

  let creadas = 0;

  for (const plantilla of PLANTILLAS_POR_DEFECTO) {
    const existente = await prisma.documentTemplate.findUnique({
      where: { key: plantilla.key },
    });

    // Nunca se sobrescribe: si el administrador ya editó el texto, su
    // versión manda. Para volver al original está «Restaurar».
    if (existente) continue;

    await prisma.documentTemplate.create({ data: { ...plantilla, isDefault: true } });
    creadas += 1;
  }

  log(
    `${creadas} plantilla(s) creada(s), ` +
      `${PLANTILLAS_POR_DEFECTO.length - creadas} ya existía(n)`,
  );
}

// ---------------------------------------------------------------------
//  4. Categorías
// ---------------------------------------------------------------------

async function seedInventoryCategories() {
  seccion('Categorías de inventario');

  const nombres = [
    'Memorias RAM',
    'Almacenamiento',
    'Fuentes y cargadores',
    'Pantallas',
    'Teclados y touchpads',
    'Baterías',
    'Tarjetas madre',
    'Procesadores',
    'Tarjetas de video',
    'Ventiladores y disipadores',
    'Cables y adaptadores',
    'Equipos completos',
    'Periféricos',
    'Insumos de limpieza',
  ];

  const categorias: Record<string, string> = {};

  for (const nombre of nombres) {
    const slug = slugify(nombre);

    const categoria = await prisma.inventoryCategory.upsert({
      where: { slug },
      create: { name: nombre, slug },
      update: {},
    });

    categorias[nombre] = categoria.id;
  }

  log(`${nombres.length} categoría(s) disponibles`);
  return categorias;
}

async function seedHelpCategories() {
  seccion('Categorías de documentación');

  const categorias = [
    { name: 'Controladores', icon: 'cpu', sortOrder: 1 },
    { name: 'BIOS y firmware', icon: 'chip', sortOrder: 2 },
    { name: 'Sistemas operativos', icon: 'monitor', sortOrder: 3 },
    { name: 'Herramientas de diagnóstico', icon: 'stethoscope', sortOrder: 4 },
    { name: 'Manuales de servicio', icon: 'book', sortOrder: 5 },
    { name: 'Procedimientos internos', icon: 'clipboard', sortOrder: 6 },
  ];

  const ids: Record<string, string> = {};

  for (const categoria of categorias) {
    const slug = slugify(categoria.name);

    const creada = await prisma.helpCategory.upsert({
      where: { slug },
      create: { ...categoria, slug },
      update: {},
    });

    ids[categoria.name] = creada.id;
  }

  log(`${categorias.length} categoría(s) disponibles`);
  return ids;
}

/** Enlaces de utilidad real para un taller. */
async function seedHelpResources(
  categorias: Record<string, string>,
  adminId: string,
) {
  seccion('Enlaces de documentación');

  const recursos = [
    {
      title: 'Lenovo — Soporte y descarga de controladores',
      url: 'https://support.lenovo.com/',
      categoria: 'Controladores',
      tags: ['lenovo', 'controladores', 'bios'],
      description: 'Controladores y BIOS por número de serie o modelo.',
    },
    {
      title: 'HP — Software y controladores',
      url: 'https://support.hp.com/drivers',
      categoria: 'Controladores',
      tags: ['hp', 'controladores'],
      description: 'Detecta el equipo automáticamente o busca por modelo.',
    },
    {
      title: 'Dell — Controladores y descargas',
      url: 'https://www.dell.com/support/home',
      categoria: 'Controladores',
      tags: ['dell', 'controladores', 'service tag'],
      description: 'Buscar por Service Tag da el listado exacto del equipo.',
    },
    {
      title: 'Microsoft — Herramienta de creación de medios de Windows',
      url: 'https://www.microsoft.com/software-download/windows11',
      categoria: 'Sistemas operativos',
      tags: ['windows', 'instalacion', 'usb'],
      description: 'ISO oficial y creación de USB de instalación.',
    },
    {
      title: 'CrystalDiskInfo — Salud de discos',
      url: 'https://crystalmark.info/en/software/crystaldiskinfo/',
      categoria: 'Herramientas de diagnóstico',
      tags: ['disco', 'smart', 'diagnostico'],
      description: 'Lectura de SMART: imprescindible antes de aceptar un disco usado.',
    },
    {
      title: 'MemTest86 — Prueba de memoria RAM',
      url: 'https://www.memtest86.com/',
      categoria: 'Herramientas de diagnóstico',
      tags: ['ram', 'memoria', 'diagnostico'],
      description: 'Arranca desde USB y detecta módulos de RAM defectuosos.',
    },
    {
      title: 'HWiNFO — Información y sensores del sistema',
      url: 'https://www.hwinfo.com/',
      categoria: 'Herramientas de diagnóstico',
      tags: ['temperaturas', 'sensores', 'hardware'],
      description: 'Temperaturas y detalle de componentes para diagnósticos térmicos.',
    },
  ];

  let creados = 0;

  for (const recurso of recursos) {
    const existente = await prisma.helpResource.findFirst({
      where: { title: recurso.title },
      select: { id: true },
    });

    if (existente) continue;

    await prisma.helpResource.create({
      data: {
        kind: HelpResourceKind.LINK,
        title: recurso.title,
        description: recurso.description,
        url: recurso.url,
        categoryId: categorias[recurso.categoria],
        tags: recurso.tags,
        createdById: adminId,
      },
    });

    creados += 1;
  }

  log(`${creados} enlace(s) creado(s)`);
}

// ---------------------------------------------------------------------
//  4. Datos de demostración
// ---------------------------------------------------------------------

async function seedInventory(categorias: Record<string, string>, adminId: string) {
  seccion('Inventario de ejemplo');

  /**
   * Los cuatro precios siguen una lógica realista: el mínimo de
   * distribuidor queda justo por encima del costo, y el de cliente final
   * deja margen para negociar sin perder dinero.
   */
  const articulos = [
    {
      sku: 'RAM-DDR4-8GB-2666',
      name: 'Memoria RAM DDR4 8 GB 2666 MHz SODIMM',
      categoria: 'Memorias RAM',
      brand: 'Kingston',
      condition: ItemCondition.NEW,
      costPrice: 72000,
      priceDistributor: 92000,
      priceDistributorMin: 80000,
      priceEndUser: 128000,
      priceEndUserMin: 108000,
      stockQty: 24,
      reorderLevel: 6,
      warrantyMonths: 12,
    },
    {
      sku: 'RAM-DDR4-8GB-USED',
      name: 'Memoria RAM DDR4 8 GB 2666 MHz (usada, probada)',
      categoria: 'Memorias RAM',
      brand: 'Varios',
      condition: ItemCondition.USED,
      conditionNote: 'Retirada de equipos. Probada con MemTest86, sin errores.',
      costPrice: 32000,
      priceDistributor: 48000,
      priceDistributorMin: 40000,
      priceEndUser: 72000,
      priceEndUserMin: 56000,
      stockQty: 11,
      reorderLevel: 3,
      warrantyMonths: 3,
    },
    {
      sku: 'SSD-480GB-SATA',
      name: 'Disco SSD 480 GB SATA 2.5"',
      categoria: 'Almacenamiento',
      brand: 'Kingston',
      condition: ItemCondition.NEW,
      costPrice: 104000,
      priceDistributor: 132000,
      priceDistributorMin: 116000,
      priceEndUser: 180000,
      priceEndUserMin: 152000,
      stockQty: 18,
      reorderLevel: 5,
      warrantyMonths: 36,
      trackSerial: true,
    },
    {
      sku: 'SSD-NVME-1TB',
      name: 'Disco SSD NVMe 1 TB M.2 PCIe 3.0',
      categoria: 'Almacenamiento',
      brand: 'Western Digital',
      condition: ItemCondition.NEW,
      costPrice: 208000,
      priceDistributor: 256000,
      priceDistributorMin: 232000,
      priceEndUser: 340000,
      priceEndUserMin: 288000,
      stockQty: 9,
      reorderLevel: 3,
      warrantyMonths: 60,
      trackSerial: true,
    },
    {
      sku: 'HDD-500GB-USED',
      name: 'Disco duro 500 GB SATA 2.5" (usado)',
      categoria: 'Almacenamiento',
      condition: ItemCondition.USED,
      conditionNote: 'SMART sin reasignados. Entre 8.000 y 15.000 horas de uso.',
      costPrice: 24000,
      priceDistributor: 40000,
      priceDistributorMin: 32000,
      priceEndUser: 64000,
      priceEndUserMin: 48000,
      stockQty: 7,
      reorderLevel: 2,
      warrantyMonths: 1,
      trackSerial: true,
    },
    {
      sku: 'CARG-UNIV-65W',
      name: 'Cargador universal para portátil 65 W con puntas',
      categoria: 'Fuentes y cargadores',
      condition: ItemCondition.NEW,
      costPrice: 44000,
      priceDistributor: 60000,
      priceDistributorMin: 52000,
      priceEndUser: 96000,
      priceEndUserMin: 76000,
      stockQty: 15,
      reorderLevel: 4,
      warrantyMonths: 6,
    },
    {
      sku: 'BAT-LENOVO-T480',
      name: 'Batería para Lenovo ThinkPad T480 (compatible)',
      categoria: 'Baterías',
      brand: 'Compatible',
      condition: ItemCondition.NEW,
      costPrice: 112000,
      priceDistributor: 148000,
      priceDistributorMin: 128000,
      priceEndUser: 208000,
      priceEndUserMin: 176000,
      stockQty: 6,
      reorderLevel: 2,
      warrantyMonths: 6,
    },
    {
      sku: 'PANT-156-FHD',
      name: 'Pantalla 15.6" FHD IPS 30 pines',
      categoria: 'Pantallas',
      condition: ItemCondition.NEW,
      costPrice: 168000,
      priceDistributor: 216000,
      priceDistributorMin: 188000,
      priceEndUser: 312000,
      priceEndUserMin: 260000,
      stockQty: 5,
      reorderLevel: 2,
      warrantyMonths: 6,
    },
    {
      sku: 'PASTA-TERMICA-4G',
      name: 'Pasta térmica 4 g',
      categoria: 'Insumos de limpieza',
      condition: ItemCondition.NEW,
      costPrice: 12000,
      priceDistributor: 20000,
      priceDistributorMin: 16000,
      priceEndUser: 36000,
      priceEndUserMin: 28000,
      stockQty: 30,
      reorderLevel: 8,
      warrantyMonths: 0,
      hasWarranty: false,
    },
    {
      sku: 'LAPTOP-T480-REFURB',
      name: 'Lenovo ThinkPad T480 i5 / 16 GB / 512 GB (reacondicionado)',
      categoria: 'Equipos completos',
      brand: 'Lenovo',
      model: 'ThinkPad T480',
      condition: ItemCondition.REFURBISHED,
      conditionNote:
        'Carcasa con marcas de uso leves. Batería al 82 % de salud. ' +
        'Sistema operativo instalado y probado.',
      costPrice: 920000,
      priceDistributor: 1160000,
      priceDistributorMin: 1040000,
      priceEndUser: 1560000,
      priceEndUserMin: 1360000,
      stockQty: 3,
      reorderLevel: 1,
      warrantyMonths: 3,
      trackSerial: true,
    },
  ];

  const ids: Record<string, string> = {};
  let creados = 0;

  for (const articulo of articulos) {
    const existente = await prisma.inventoryItem.findUnique({
      where: { sku: articulo.sku },
      select: { id: true },
    });

    if (existente) {
      ids[articulo.sku] = existente.id;
      continue;
    }

    const { categoria, ...datos } = articulo;

    const creado = await prisma.inventoryItem.create({
      data: {
        ...datos,
        categoryId: categorias[categoria],
        costPrice: new Prisma.Decimal(datos.costPrice),
        priceDistributor: new Prisma.Decimal(datos.priceDistributor),
        priceDistributorMin: new Prisma.Decimal(datos.priceDistributorMin),
        priceEndUser: new Prisma.Decimal(datos.priceEndUser),
        priceEndUserMin: new Prisma.Decimal(datos.priceEndUserMin),
        createdById: adminId,
      },
    });

    // Existencia inicial como movimiento, para que el kardex cuadre.
    await prisma.stockMovement.create({
      data: {
        itemId: creado.id,
        type: StockMovementType.PURCHASE_IN,
        quantity: datos.stockQty,
        balanceAfter: datos.stockQty,
        unitCost: new Prisma.Decimal(datos.costPrice),
        reference: 'Existencia inicial',
        note: 'Carga inicial del catálogo',
        userId: adminId,
      },
    });

    ids[articulo.sku] = creado.id;
    creados += 1;
  }

  log(`${creados} artículo(s) creado(s), ${articulos.length - creados} ya existía(n)`);
  return ids;
}

async function seedCustomers(adminId: string) {
  seccion('Clientes y equipos de ejemplo');

  /**
   * Se anota el tipo de forma explícita: sin él, TypeScript infiere una
   * unión a partir de los literales y los campos que solo aparecen en
   * algunos clientes —como los accesorios— quedan inaccesibles.
   */
  interface EquipoSemilla {
    type: EquipmentType;
    brand?: string;
    model?: string;
    serialNumber?: string;
    specs?: Record<string, string>;
    accessories?: string[];
  }

  interface ClienteSemilla {
    fullName: string;
    companyName?: string;
    type: CustomerType;
    phone: string;
    documentId: string;
    email?: string;
    city?: string;
    defaultPriceTier?: PriceTier;
    equipos: EquipoSemilla[];
  }

  const clientes: ClienteSemilla[] = [
    {
      fullName: 'María Gómez',
      type: CustomerType.INDIVIDUAL,
      phone: '+57 310 555 0101',
      documentId: '1020304050',
      email: 'maria.gomez@ejemplo.test',
      city: 'Bogotá',
      equipos: [
        {
          type: EquipmentType.LAPTOP,
          brand: 'Lenovo',
          model: 'ThinkPad T480',
          serialNumber: 'PF1ABC23',
          specs: { cpu: 'i5-8350U', ram: '8 GB', disco: 'HDD 500 GB', so: 'Windows 10' },
          accessories: ['cargador original', 'maletín'],
        },
      ],
    },
    {
      fullName: 'Jorge Patiño',
      type: CustomerType.INDIVIDUAL,
      phone: '+57 320 555 0202',
      documentId: '8070605040',
      city: 'Medellín',
      equipos: [
        {
          type: EquipmentType.DESKTOP,
          brand: 'Ensamblado',
          model: 'Torre i7',
          serialNumber: 'ENS-2023-0045',
          specs: { cpu: 'i7-9700', ram: '16 GB', disco: 'SSD 480 GB', so: 'Windows 11' },
        },
      ],
    },
    {
      fullName: 'Distribuidora TecnoSur',
      companyName: 'Distribuidora TecnoSur S.A.S.',
      type: CustomerType.DISTRIBUTOR,
      phone: '+57 601 555 0303',
      documentId: '900123456-7',
      email: 'compras@tecnosur.test',
      city: 'Cali',
      defaultPriceTier: PriceTier.DISTRIBUTOR,
      equipos: [],
    },
    {
      fullName: 'Clínica San Rafael',
      companyName: 'Clínica San Rafael Ltda.',
      type: CustomerType.BUSINESS,
      phone: '+57 604 555 0404',
      documentId: '800987654-3',
      email: 'sistemas@sanrafael.test',
      city: 'Barranquilla',
      equipos: [
        {
          type: EquipmentType.PRINTER,
          brand: 'HP',
          model: 'LaserJet Pro M404',
          serialNumber: 'HPLJ404X01',
        },
        {
          type: EquipmentType.ALL_IN_ONE,
          brand: 'Dell',
          model: 'OptiPlex 7490',
          serialNumber: 'DELL7490A1',
          specs: { cpu: 'i5-11500', ram: '8 GB', disco: 'SSD 256 GB' },
        },
      ],
    },
  ];

  const resultado: Array<{ id: string; fullName: string; equipos: string[] }> = [];

  for (const datos of clientes) {
    const existente = await prisma.customer.findFirst({
      where: { documentId: datos.documentId },
      include: { equipment: { select: { id: true } } },
    });

    if (existente) {
      resultado.push({
        id: existente.id,
        fullName: existente.fullName,
        equipos: existente.equipment.map((e) => e.id),
      });
      continue;
    }

    const { equipos, ...datosCliente } = datos;
    const code = await nextNumber('CLI');

    const cliente = await prisma.customer.create({
      data: { ...datosCliente, code, createdById: adminId },
    });

    const idsEquipos: string[] = [];

    for (const equipo of equipos) {
      const creado = await prisma.equipment.create({
        data: {
          ...equipo,
          specs: equipo.specs as Prisma.InputJsonValue | undefined,
          accessories: equipo.accessories as Prisma.InputJsonValue | undefined,
          customerId: cliente.id,
          createdById: adminId,
        },
      });
      idsEquipos.push(creado.id);
    }

    resultado.push({ id: cliente.id, fullName: cliente.fullName, equipos: idsEquipos });
  }

  log(`${resultado.length} cliente(s) disponibles`);
  return resultado;
}

async function seedOrders(
  clientes: Array<{ id: string; fullName: string; equipos: string[] }>,
  tecnicos: Array<{ id: string; fullName: string }>,
  adminId: string,
  inventario: Record<string, string>,
) {
  seccion('Órdenes de servicio de ejemplo');

  const yaHay = await prisma.serviceOrder.count();

  if (yaHay > 0) {
    log(`Ya existen ${yaHay} orden(es) — no se crean más`);
    return;
  }

  const conEquipo = clientes.filter((c) => c.equipos.length > 0);

  if (conEquipo.length === 0) {
    log('No hay clientes con equipos registrados');
    return;
  }

  /**
   * Las órdenes cubren a propósito distintos estados y antigüedades:
   * así el panel, el tablero de pendientes y los reportes muestran algo
   * parecido a un día real de taller.
   */
  const plantillas = [
    {
      cliente: 0,
      estado: OrderStatus.PENDING,
      prioridad: OrderPriority.NORMAL,
      tipo: ServiceKind.HARDWARE,
      dias: 1,
      problema:
        'El equipo enciende pero tarda más de cinco minutos en cargar el escritorio. ' +
        'El disco hace un ruido intermitente al arrancar.',
      publico: 'Equipo con arranque muy lento y ruido en el disco',
      condicion: 'Carcasa con rayones leves en la tapa. Teclado completo, sin teclas sueltas.',
      notaCliente: 'Pide respaldar la carpeta de documentos antes de cualquier cambio.',
      accesorios: [{ name: 'Cargador original', quantity: 1 }, { name: 'Maletín', quantity: 1 }],
      asignado: null,
    },
    {
      cliente: 0,
      estado: OrderStatus.IN_REPAIR,
      prioridad: OrderPriority.HIGH,
      tipo: ServiceKind.BOTH,
      dias: 4,
      problema:
        'Pantalla azul intermitente al abrir aplicaciones pesadas. Reinicia solo.',
      publico: 'Reinicios inesperados al usar aplicaciones pesadas',
      condicion: 'Buen estado general.',
      diagnostico:
        'La memoria RAM presenta errores en MemTest86 (módulo del zócalo 1). ' +
        'El disco mecánico tiene 3 sectores reasignados y tiempos de acceso altos.',
      asignado: 0,
      componentes: [
        { sku: 'RAM-DDR4-8GB-2666', cantidad: 1 },
        { sku: 'SSD-480GB-SATA', cantidad: 1 },
      ],
      manoDeObra: 100000,
    },
    {
      cliente: 1,
      estado: OrderStatus.TESTING,
      prioridad: OrderPriority.NORMAL,
      tipo: ServiceKind.HARDWARE,
      dias: 6,
      problema:
        'El equipo se apaga solo después de veinte minutos de uso. Se escucha el ' +
        'ventilador a máxima velocidad antes de apagarse.',
      publico: 'Apagones por sobrecalentamiento',
      condicion: 'Torre con mucho polvo acumulado en el disipador y la fuente.',
      diagnostico:
        'Sobrecalentamiento del procesador por pasta térmica seca y disipador ' +
        'obstruido. Temperatura de 97 °C en carga antes de la intervención.',
      solucion:
        'Limpieza completa del disipador y los ventiladores, cambio de pasta ' +
        'térmica y reorganización del cableado interno para mejorar el flujo de aire. ' +
        'Temperatura en carga tras la intervención: 68 °C.',
      asignado: 1,
      componentes: [{ sku: 'PASTA-TERMICA-4G', cantidad: 1 }],
      manoDeObra: 80000,
    },
    {
      cliente: 3,
      estado: OrderStatus.WAITING_APPROVAL,
      prioridad: OrderPriority.URGENT,
      tipo: ServiceKind.HARDWARE,
      dias: 2,
      problema:
        'La impresora no toma el papel y marca atasco permanente aunque la bandeja esté vacía.',
      publico: 'Impresora con atasco permanente reportado',
      condicion: 'Equipo en buen estado, con 48.000 páginas impresas según el contador.',
      diagnostico:
        'Rodillo de arrastre desgastado y sensor de bandeja sucio. Se requiere ' +
        'el kit de mantenimiento del fabricante.',
      asignado: 0,
      manoDeObra: 120000,
    },
    {
      cliente: 3,
      estado: OrderStatus.COMPLETED,
      prioridad: OrderPriority.NORMAL,
      tipo: ServiceKind.SOFTWARE,
      dias: 9,
      problema:
        'El equipo de recepción no arranca: queda en bucle de reparación automática de Windows.',
      publico: 'Equipo que no completa el arranque del sistema',
      condicion: 'Sin daños físicos.',
      diagnostico:
        'Corrupción del gestor de arranque tras un corte de energía. Los datos del ' +
        'usuario están intactos.',
      solucion:
        'Reparación del gestor de arranque, verificación de integridad del sistema ' +
        'de archivos y actualización de los controladores de almacenamiento. Se ' +
        'respaldó la carpeta de usuario antes de intervenir.',
      recomendaciones:
        'Instalar una UPS en el puesto de recepción: este equipo ya presentó dos ' +
        'fallos por cortes de energía en el último año.',
      asignado: 1,
      manoDeObra: 140000,
      garantiaDias: 30,
    },
  ];

  for (const plantilla of plantillas) {
    const cliente = conEquipo[Math.min(plantilla.cliente, conEquipo.length - 1)];
    const orderNumber = await nextNumber('ORD');
    const recibido = diasAtras(plantilla.dias);

    const asignadoId =
      plantilla.asignado !== null && plantilla.asignado !== undefined
        ? tecnicos[plantilla.asignado % tecnicos.length]?.id
        : null;

    const orden = await prisma.serviceOrder.create({
      data: {
        orderNumber,
        publicToken: token(),
        customerId: cliente.id,
        equipmentId: cliente.equipos[0],
        assignedToId: asignadoId,
        assignedAt: asignadoId ? recibido : null,
        createdById: adminId,
        status: plantilla.estado,
        priority: plantilla.prioridad,
        serviceKind: plantilla.tipo,
        reportedProblem: plantilla.problema,
        publicDescription: plantilla.publico,
        intakeCondition: plantilla.condicion,
        customerNotes: plantilla.notaCliente,
        intakeAccessories: plantilla.accesorios as Prisma.InputJsonValue | undefined,
        diagnosis: plantilla.diagnostico,
        solution: plantilla.solucion,
        recommendations: plantilla.recomendaciones,
        hasBackup: false,
        receivedAt: recibido,
        promisedAt: diasAtras(plantilla.dias - 3),
        startedAt: asignadoId ? recibido : null,
        completedAt: plantilla.estado === OrderStatus.COMPLETED ? diasAtras(1) : null,
        laborCost: new Prisma.Decimal(plantilla.manoDeObra ?? 0),
        totalCost: new Prisma.Decimal(plantilla.manoDeObra ?? 0),
        serviceWarrantyDays: plantilla.garantiaDias ?? 0,
      },
    });

    await prisma.orderStatusHistory.create({
      data: {
        orderId: orden.id,
        fromStatus: null,
        toStatus: OrderStatus.PENDING,
        note: 'Equipo recibido en el taller',
        changedById: adminId,
        createdAt: recibido,
      },
    });

    if (plantilla.estado !== OrderStatus.PENDING) {
      await prisma.orderStatusHistory.create({
        data: {
          orderId: orden.id,
          fromStatus: OrderStatus.PENDING,
          toStatus: plantilla.estado,
          note: 'Avance del trabajo',
          changedById: asignadoId ?? adminId,
        },
      });
    }

    // --- Componentes instalados, descontando inventario ---
    let costoComponentes = new Prisma.Decimal(0);

    for (const componente of plantilla.componentes ?? []) {
      const itemId = inventario[componente.sku];
      if (!itemId) continue;

      const articulo = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
      if (!articulo) continue;

      const total = articulo.priceEndUser.mul(componente.cantidad);
      costoComponentes = costoComponentes.add(total);

      await prisma.orderPart.create({
        data: {
          orderId: orden.id,
          inventoryItemId: itemId,
          description: articulo.name,
          sku: articulo.sku,
          condition: articulo.condition,
          quantity: componente.cantidad,
          priceTier: 'END_USER',
          unitPrice: articulo.priceEndUser,
          unitCost: articulo.costPrice,
          lineTotal: total,
          hasWarranty: articulo.hasWarranty,
          warrantyMonths: articulo.warrantyMonths,
          addedById: asignadoId ?? adminId,
        },
      });

      const nuevoSaldo = articulo.stockQty - componente.cantidad;

      await prisma.inventoryItem.update({
        where: { id: itemId },
        data: { stockQty: nuevoSaldo },
      });

      await prisma.stockMovement.create({
        data: {
          itemId,
          type: StockMovementType.ORDER_OUT,
          quantity: componente.cantidad,
          balanceAfter: nuevoSaldo,
          unitCost: articulo.costPrice,
          reference: orderNumber,
          note: `Instalado en la orden ${orderNumber}`,
          orderId: orden.id,
          userId: asignadoId ?? adminId,
        },
      });
    }

    if (costoComponentes.greaterThan(0)) {
      await prisma.serviceOrder.update({
        where: { id: orden.id },
        data: {
          partsCost: costoComponentes,
          totalCost: costoComponentes.add(new Prisma.Decimal(plantilla.manoDeObra ?? 0)),
        },
      });
    }

    // Nota visible al cliente, para que el enlace de seguimiento tenga
    // contenido real que mostrar.
    if (plantilla.diagnostico) {
      await prisma.orderNote.create({
        data: {
          orderId: orden.id,
          body:
            'Revisamos tu equipo y ya tenemos el diagnóstico. Te contactamos para ' +
            'confirmar el presupuesto antes de continuar.',
          visibility: 'CUSTOMER',
          authorId: asignadoId ?? adminId,
        },
      });
    }
  }

  log(`${plantillas.length} orden(es) creada(s)`);
}

// ---------------------------------------------------------------------
//  Ejecución
// ---------------------------------------------------------------------

async function main() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  CRM Tecnológico — carga de datos iniciales');
  console.log('═══════════════════════════════════════════════');

  const admin = await seedAdmin();
  await seedSettings();
  await seedTemplates();

  const categoriasInventario = await seedInventoryCategories();
  const categoriasAyuda = await seedHelpCategories();
  await seedHelpResources(categoriasAyuda, admin.id);

  const conDemo = process.env.SEED_DEMO_DATA === 'true';

  if (!conDemo) {
    console.log('\n✓ Datos base cargados.');
    console.log('  Para cargar clientes, inventario y órdenes de ejemplo,');
    console.log('  pon SEED_DEMO_DATA=true en backend/.env y vuelve a ejecutar.\n');
    return;
  }

  const tecnicos = await seedTechnicians();
  const inventario = await seedInventory(categoriasInventario, admin.id);
  const clientes = await seedCustomers(admin.id);
  await seedOrders(clientes, tecnicos, admin.id, inventario);

  console.log('\n✓ Datos de demostración cargados.\n');
  console.log(`  Administrador: ${admin.email}`);
  console.log('  Técnicos:      tecnico1@local.test / tecnico2@local.test');
  console.log('  Contraseña de los técnicos: Tecnico2026!Demo\n');
  console.log('  Cambia estas contraseñas antes de usar el sistema en producción.\n');
}

main()
  .catch((error) => {
    console.error('\n✗ Falló la carga de datos iniciales:\n');
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
