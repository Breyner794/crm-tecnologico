import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  Settings,
  ShieldCheck,
  UserRoundQuestionMark,
  UserRoundStar,
  Wallet,
  Wrench,
} from 'lucide-react';

import { publicApi } from '@/api';
import { cn, formatDate, formatDateTime, formatMoney } from '@/lib/utils';
import { enlaceWhatsApp, formatearTelefonoLocal } from '@/lib/whatsapp';
import { useBranding, useFavicon } from '@/hooks/use-branding';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Separator } from '@/components/ui/primitives';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { HistoryBranches } from '@/components/orders/history-branches';
import type { IntakeAccessory, TrackingResult } from '@/types';

/**
 * Seguimiento del cliente.
 *
 * Dos formas de entrar: con el enlace firmado que recibe por correo, o
 * escribiendo su número de orden más el teléfono o documento con el que
 * la registró. Lo segundo existe porque el enlace se pierde, y obligar a
 * llamar al taller por eso no tiene sentido.
 *
 * Lo que se muestra está depurado en el servidor: no hay diagnóstico
 * interno, ni costos del taller, ni datos de otros clientes.
 */
export function TrackingPage() {
  const { token } = useParams();

  const [numeroOrden, setNumeroOrden] = useState('');
  const [verificacion, setVerificacion] = useState('');
  const [resultado, setResultado] = useState<TrackingResult | null>(null);

  // --- Entrada por enlace firmado ---
  const {
    data: porToken,
    isLoading: cargandoToken,
    error: errorToken,
  } = useQuery({
    queryKey: ['tracking', token],
    queryFn: () => publicApi.trackByToken(token!),
    enabled: Boolean(token),
    retry: false,
  });

  useEffect(() => {
    if (porToken) setResultado(porToken);
  }, [porToken]);

  // --- Entrada por número de orden ---
  const consultar = useMutation({
    mutationFn: () => publicApi.trackByNumber(numeroOrden.trim(), verificacion.trim()),
    onSuccess: (datos) => setResultado(datos),
  });

  if (token && cargandoToken) {
    return (
      <Marco>
        <SectionLoader message="Buscando tu orden…" />
      </Marco>
    );
  }

  // El enlace no vale: se ofrece la consulta manual en lugar de dejar
  // al cliente en un error sin salida.
  if (token && errorToken && !resultado) {
    return (
      <Marco>
        <Card className="border-destructive/30">
          <CardContent className="space-y-4 p-6">
            <div className="flex gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
              <div className="space-y-1">
                <p className="font-medium">No pudimos abrir tu orden con este enlace</p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {errorToken instanceof Error
                    ? errorToken.message
                    : 'El enlace no es válido o ya no está disponible.'}
                </p>
              </div>
            </div>

            <Separator />

            <p className="text-sm text-muted-foreground">
              Puedes consultarla con tu número de orden:
            </p>

            <FormularioConsulta
              numeroOrden={numeroOrden}
              verificacion={verificacion}
              onNumero={setNumeroOrden}
              onVerificacion={setVerificacion}
              onEnviar={() => consultar.mutate()}
              cargando={consultar.isPending}
              error={consultar.error instanceof Error ? consultar.error.message : null}
            />
          </CardContent>
        </Card>
      </Marco>
    );
  }

  if (!resultado) {
    return (
      <Marco>
        <Card>
          <CardHeader>
            <CardTitle>Consulta el estado de tu equipo</CardTitle>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Escribe el número de orden que te dimos al dejar el equipo y el teléfono o
              documento con el que lo registraste.
            </p>
          </CardHeader>

          <CardContent>
            <FormularioConsulta
              numeroOrden={numeroOrden}
              verificacion={verificacion}
              onNumero={setNumeroOrden}
              onVerificacion={setVerificacion}
              onEnviar={() => consultar.mutate()}
              cargando={consultar.isPending}
              error={consultar.error instanceof Error ? consultar.error.message : null}
            />
          </CardContent>
        </Card>
      </Marco>
    );
  }

  return (
    <Marco companyName={resultado.companyName}>
      <SeguimientoDetalle
        datos={resultado}
        onNuevaConsulta={() => {
          setResultado(null);
          setNumeroOrden('');
          setVerificacion('');
          consultar.reset();
        }}
        permitirNuevaConsulta={!token}
      />
    </Marco>
  );
}

// =====================================================================

function Marco({
  children,
  companyName,
}: {
  children: React.ReactNode;
  companyName?: string;
}) {
  // El logo del taller se lee de la ruta pública: esta pantalla no tiene
  // sesión y el cliente debe reconocer de quién es la página antes de
  // leer nada más.
  const { logoSidebar, favicon } = useBranding();
  useFavicon(favicon);

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          {/* El logo ya dice de quién es la página: el nombre solo sale
              cuando no hay logo cargado. */}
          {logoSidebar ? (
            <img
              src={logoSidebar}
              alt={companyName ?? 'Logotipo del taller'}
              className="h-9 w-auto max-w-[180px] object-contain"
            />
          ) : (
            <>
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary">
                <Wrench className="size-4 text-primary-foreground" />
              </div>
              <span className="text-sm font-semibold">
                {companyName ?? 'Seguimiento de tu equipo'}
              </span>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">{children}</main>
    </div>
  );
}

function FormularioConsulta({
  numeroOrden,
  verificacion,
  onNumero,
  onVerificacion,
  onEnviar,
  cargando,
  error,
}: {
  numeroOrden: string;
  verificacion: string;
  onNumero: (valor: string) => void;
  onVerificacion: (valor: string) => void;
  onEnviar: () => void;
  cargando: boolean;
  error: string | null;
}) {
  const puedeEnviar = numeroOrden.trim().length >= 5 && verificacion.trim().length >= 4;

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        if (puedeEnviar) onEnviar();
      }}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <Label htmlFor="numero-orden" required>
          Número de orden
        </Label>
        <Input
          id="numero-orden"
          value={numeroOrden}
          onChange={(evento) => onNumero(evento.target.value.toUpperCase())}
          placeholder="ORD-2026-000045"
          className="font-mono"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="verificacion" required>
          Teléfono o documento
        </Label>
        <Input
          id="verificacion"
          value={verificacion}
          onChange={(evento) => onVerificacion(evento.target.value)}
          placeholder="Los últimos dígitos bastan"
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Lo pedimos para confirmar que la orden es tuya. Puedes escribir solo los últimos
          cuatro dígitos.
        </p>
      </div>

      {error && (
        <div className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p className="text-sm leading-relaxed text-destructive">{error}</p>
        </div>
      )}

      <Button type="submit" className="w-full" disabled={!puedeEnviar} loading={cargando}>
        <Search />
        Consultar mi orden
      </Button>
    </form>
  );
}

// =====================================================================

function SeguimientoDetalle({
  datos,
  onNuevaConsulta,
  permitirNuevaConsulta,
}: {
  datos: TrackingResult;
  onNuevaConsulta: () => void;
  permitirNuevaConsulta: boolean;
}) {
  const listoParaRetirar = datos.status === 'COMPLETED';
  const entregado = datos.status === 'DELIVERED';
  const cancelado = datos.status === 'CANCELLED';
  const accesorios = (datos.intakeAccessories ?? []) as IntakeAccessory[];
  const ramasGarantia = datos.warrantyBranches ?? [];
  const garantiaEnCurso = ramasGarantia.find((rama) => rama.isOpen);

  // El taller no es responsable de IVA: el total es mano de obra más
  // repuestos, menos el descuento. No hay línea de impuesto.
  const hayDesglose = datos.laborCost > 0 || datos.partsCost > 0 || datos.discount > 0;

  // El excedente de las garantías se suma al costo del servicio.
  const ramasConExcedente = ramasGarantia.filter(
    (rama) => (rama.surchargeTotal ?? 0) > 0,
  );
  const totalConExcedente =
    datos.total +
    ramasConExcedente.reduce((suma, rama) => suma + (rama.surchargeTotal ?? 0), 0);
  const excedentePendiente = ramasConExcedente.some((rama) => !rama.surchargePaid);
  const estadoPago = !datos.isPaid
    ? 'Pendiente de pago al retirar'
    : excedentePendiente
      ? 'Servicio pagado · excedente pendiente de pago'
      : 'Pagado';

  // Lo cobrado en el servicio original y lo de las garantías, por separado.
  const piezasOriginales = datos.installedParts.filter((p) => !p.isWarrantyReplacement);
  const reemplazos = datos.installedParts.filter((p) => p.isWarrantyReplacement);
  const agregadasEnGarantia = reemplazos.filter(
    (p) => p.replacesRef === null || p.replacesRef === undefined,
  );
  const totalComponentes = piezasOriginales.reduce(
    (suma, parte) => suma + parte.lineTotal,
    0,
  );
  const totalExcedente = reemplazos.reduce((suma, parte) => suma + parte.lineTotal, 0);

  return (
    <>
      {/* ================= Estado actual ================= */}

      <Card
        className={cn(
          listoParaRetirar && 'border-emerald-500/50 bg-emerald-500/[0.05]',
          cancelado && 'border-destructive/40 bg-destructive/[0.04]',
        )}
      >
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Orden
              </p>
              <p className="font-mono text-2xl font-bold tracking-tight">
                {datos.orderNumber}
              </p>
            </div>

            <div className="sm:text-right">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Estado
              </p>
              <p className="text-lg font-semibold">{datos.statusLabel}</p>
            </div>
          </div>

          {listoParaRetirar && (
            <div className="flex gap-2.5 rounded-md bg-emerald-500/10 p-3">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Tu equipo está listo</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Puedes pasar a retirarlo. Lleva tu número de orden y un documento de
                  identidad.
                </p>
              </div>
            </div>
          )}

          {/*
            Equipo y fechas se separan a propósito: antes compartían una
            misma rejilla y el cliente tenía que distinguir «qué dejé» de
            «cuándo» leyendo etiqueta por etiqueta.
          */}

          {datos.equipment && (
            <>
              <Separator />

              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  FICHA DEL EQUIPO
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Dato label="Tipo">{datos.equipment.typeLabel}</Dato>

                  {(datos.equipment.brand || datos.equipment.model) && (
                    <Dato label="Marca y modelo">
                      {[datos.equipment.brand, datos.equipment.model]
                        .filter(Boolean)
                        .join(' ')}
                    </Dato>
                  )}

                  {datos.equipment.serialNumber && (
                    <Dato label="Número de serie">
                      <span className="font-mono">{datos.equipment.serialNumber}</span>
                    </Dato>
                  )}
                </div>
              </div>
            </>
          )}

          <Separator />

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Fechas
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Dato label="Recepción registrada">{formatDateTime(datos.receivedAt)}</Dato>

              {/*
                La entrega estimada va sin hora a propósito: el taller
                compromete un día, no una hora. El instante que se guarda
                es el mediodía local, un relleno técnico para que el paso
                a UTC no corra la fecha un día, y mostrarlo haría pasar
                por promesa algo que nadie prometió.
              */}
              {datos.promisedAt && !entregado && (
                <Dato label="Entrega estimada">{formatDate(datos.promisedAt)}</Dato>
              )}

              {datos.deliveredAt && (
                <Dato label="Entregado">{formatDateTime(datos.deliveredAt)}</Dato>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ================= Avance ================= */}

      {/*
        Con garantías, el historial se dibuja en ramas: el recorrido
        original y, desprendida de él, cada vez que el equipo volvió.
        Sin garantías se queda la lista de siempre.
      */}
      {datos.timeline.length > 0 && ramasGarantia.length > 0 && (
        <Card className={cn(garantiaEnCurso && 'border-amber-500/40')}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Historial del estado</CardTitle>
            {garantiaEnCurso && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Tu equipo está en el taller por garantía. Lo entregado la primera vez se
                conserva tal cual; la garantía tiene su propio recorrido.
              </p>
            )}
          </CardHeader>

          <CardContent>
            <HistoryBranches
              etiquetaTronco="Servicio original"
              tronco={datos.timeline.map((paso) => ({
                key: `${paso.status}-${paso.at}`,
                titulo: paso.label,
                meta: formatDateTime(paso.at),
              }))}
              ramas={ramasGarantia.map((rama) => ({
                key: `garantia-${rama.sequence}`,
                sequence: rama.sequence,
                abierta: rama.isOpen,
                subtitulo: rama.isOpen
                  ? `Ingresó el ${formatDate(rama.openedAt)}`
                  : rama.resolvedAt
                    ? `Entregada el ${formatDate(rama.resolvedAt)}`
                    : undefined,
                hitos: rama.timeline.map((paso) => ({
                  key: `${rama.sequence}-${paso.status}-${paso.at}`,
                  titulo: paso.label,
                  meta: formatDateTime(paso.at),
                })),
              }))}
            />
          </CardContent>
        </Card>
      )}

      {datos.timeline.length > 0 && ramasGarantia.length === 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Historial del estado</CardTitle>
          </CardHeader>

          <CardContent>
            <ol className="space-y-4">
              {datos.timeline.map((paso, indice) => {
                const esUltimo = indice === datos.timeline.length - 1;

                return (
                  <li key={`${paso.status}-${paso.at}`} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div
                        className={cn(
                          'mt-1 size-2.5 shrink-0 rounded-full',
                          esUltimo ? 'bg-primary ring-4 ring-primary/20' : 'bg-border',
                        )}
                      />
                      {!esUltimo && <div className="mt-1 w-px flex-1 bg-border" />}
                    </div>

                    <div className="pb-1">
                      <p
                        className={cn(
                          'text-sm',
                          esUltimo ? 'font-medium' : 'text-muted-foreground',
                        )}
                      >
                        {paso.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(paso.at)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      )}

      {/* ================= Avisos del taller ================= */}

      {datos.updates.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Mensajes del taller</CardTitle>
          </CardHeader>

          <CardContent className="space-y-3">
            {datos.updates.map((aviso, indice) => (
              <div key={indice} className="rounded-md bg-muted/60 p-3">
                <p className="text-sm leading-relaxed">{aviso.message}</p>
                <p className="pt-1 text-xs text-muted-foreground">
                  {formatDateTime(aviso.at)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ================= Lo que se hizo ================= */}

      {(datos.solution || datos.recommendations) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="size-4" />
              Informe Técnico
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            {datos.solution && <Dato label="Trabajo realizado">{datos.solution}</Dato>}

            {datos.recommendations && (
              <>
                <Separator />
                <Dato label="Recomendaciones">{datos.recommendations}</Dato>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Lo que se hizo en cada garantía, separado del servicio original. */}
      {ramasGarantia
        .filter((rama) => rama.solution || rama.recommendations)
        .map((rama) => (
          <Card key={rama.sequence} className="border-amber-500/40">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Settings className="size-4 text-amber-600 dark:text-amber-400" />
                Informe de la garantía #{rama.sequence}
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              {rama.solution && <Dato label="Trabajo realizado">{rama.solution}</Dato>}

              {rama.recommendations && (
                <>
                  <Separator />
                  <Dato label="Recomendaciones">{rama.recommendations}</Dato>
                </>
              )}
            </CardContent>
          </Card>
        ))}

      {/* ================= Fotos ================= */}

      {datos.photos.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Fotos del trabajo</CardTitle>
          </CardHeader>

          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3">
              {datos.photos.map((foto, indice) => (
                <a
                  key={indice}
                  href={foto.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group space-y-1.5"
                >
                  <div className="aspect-video overflow-hidden rounded-md border bg-muted">
                    <img
                      src={foto.thumbnailUrl ?? foto.fileUrl}
                      alt={foto.caption ?? 'Foto del trabajo'}
                      loading="lazy"
                      className="size-full object-cover transition-transform group-hover:scale-[1.03]"
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    {foto.kind === 'BEFORE'
                      ? 'Antes'
                      : foto.kind === 'AFTER'
                        ? 'Después'
                        : 'Al recibir'}
                    {foto.caption && ` · ${foto.caption}`}
                  </p>
                </a>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= Componentes y garantías ================= */}

      {datos.installedParts.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="size-4" />
              Componentes instalados
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-3">
            {/*
              Cada cambio por garantía cuelga, como una rama, de la pieza
              que sustituyó. Así el cliente ve qué se cambió por qué y que
              solo se le cobra la diferencia, no la pieza otra vez.
            */}
            {piezasOriginales.map((parte) => {
              const cambios = reemplazos.filter((r) => r.replacesRef === parte.ref);

              return (
                <div key={parte.ref} className="border-b pb-3 last:border-0 last:pb-0">
                  <FilaComponente
                    parte={parte}
                    moneda={datos.currency}
                    reemplazadaEn={cambios[0]?.warrantySequence ?? undefined}
                  />

                  {cambios.map((cambio) => (
                    <RamaCambio key={cambio.ref} parte={cambio} moneda={datos.currency} />
                  ))}
                </div>
              );
            })}

            {/* Piezas que se agregaron en una garantía sin sustituir otra. */}
            {agregadasEnGarantia.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-primary">
                  Agregadas en la garantía
                </p>
                {agregadasEnGarantia.map((parte) => (
                  <RamaCambio
                    key={parte.ref}
                    parte={parte}
                    moneda={datos.currency}
                    sinOrigen
                  />
                ))}
              </div>
            )}

            {/*
              El total de los componentes se repite aquí porque es la
              suma de lo que el cliente acaba de leer línea a línea: sin
              él hay que sumarlo a mano para comprobar que cuadra con el
              desglose del cobro. El excedente de la garantía va aparte:
              no es parte de lo que se cobró en el servicio original.
            */}
            {(totalComponentes > 0 || totalExcedente > 0) && (
              <div className="space-y-1.5 border-t pt-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">
                    {reemplazos.length > 0
                      ? 'Total en componentes (servicio original)'
                      : 'Total en componentes'}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {formatMoney(totalComponentes, datos.currency)}
                  </span>
                </div>

                {reemplazos.length > 0 && (
                  <div className="flex items-center justify-between gap-3 rounded-md bg-primary/10 px-2.5 py-2">
                    <span className="text-sm text-primary">
                      Excedente por cambios en garantía
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      {totalExcedente > 0
                        ? `+ ${formatMoney(totalExcedente, datos.currency)}`
                        : 'Sin cargo'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {datos.warranties.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" />
              Garantías
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {datos.warranties.map((garantia) => (
              <div
                key={garantia.code}
                className="flex items-start justify-between gap-3 border-b pb-2.5 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{garantia.itemName}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {garantia.code}
                  </p>
                  {garantia.endsAt && (
                    <p className="text-xs text-muted-foreground">
                      Vigente hasta el {formatDate(garantia.endsAt)}
                    </p>
                  )}
                </div>

                <Badge
                  variant={garantia.isValid ? 'success' : 'secondary'}
                  className="shrink-0"
                >
                  {garantia.isValid ? 'Vigente' : 'Sin cobertura'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ================= Lo que entregaste ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRoundStar className="size-4" />
            Registro de recepción
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <Dato label="Motivo de ingreso">{datos.reportedProblem}</Dato>

          {datos.intakeCondition && (
            <>
              <Separator />
              <Dato label="Estado físico al recibirlo">{datos.intakeCondition}</Dato>
            </>
          )}

          {accesorios.length > 0 && (
            <>
              <Separator />
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Accesorios recibidos
                </p>
                <ul className="space-y-0.5 text-sm">
                  {accesorios.map((accesorio, indice) => (
                    <li key={indice}>
                      {accesorio.name}
                      {accesorio.quantity && accesorio.quantity > 1
                        ? ` (×${accesorio.quantity})`
                        : ''}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {datos.customerNotes && (
            <>
              <Separator />
              <Dato label="Tus indicaciones">{datos.customerNotes}</Dato>
            </>
          )}
        </CardContent>
      </Card>

      {/* ================= Cobro ================= */}

      {totalConExcedente > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="size-4" />
              Costo del servicio
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {/*
              El desglose solo aparece si el taller lo cargó separado. Con
              un único importe sin repartir, mostrar «Mano de obra: 0» no
              informa de nada y da la impresión de que falta algo.
            */}
            {hayDesglose && (
              <>
                {datos.laborCost > 0 && (
                  <LineaCobro
                    label="Mano de obra"
                    valor={formatMoney(datos.laborCost, datos.currency)}
                  />
                )}

                {datos.partsCost > 0 && (
                  <LineaCobro
                    label="Repuestos y/o componentes"
                    valor={formatMoney(datos.partsCost, datos.currency)}
                  />
                )}

                {datos.discount > 0 && (
                  <LineaCobro
                    label="Descuento"
                    valor={`− ${formatMoney(datos.discount, datos.currency)}`}
                    destacado
                  />
                )}
              </>
            )}

            {/*
              El excedente de cada garantía se suma aparte: el servicio
              original ya se cobró, y así el cliente ve de dónde sale la
              diferencia en el total.
            */}
            {ramasConExcedente.map((rama) => (
              <LineaCobro
                key={rama.sequence}
                label={`Excedente garantía #${rama.sequence}`}
                valor={`+ ${formatMoney(rama.surchargeTotal ?? 0, datos.currency)}`}
              />
            ))}

            {(hayDesglose || ramasConExcedente.length > 0) && <Separator />}

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Total a pagar</p>
                <p className="text-xs text-muted-foreground">{estadoPago}</p>
              </div>

              <p className="font-mono text-xl font-semibold tabular-nums">
                {formatMoney(totalConExcedente, datos.currency)}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= Contacto ================= */}

      <Contacto
        datos={datos}
        onNuevaConsulta={onNuevaConsulta}
        permitirNuevaConsulta={permitirNuevaConsulta}
      />
    </>
  );
}

// =====================================================================

/**
 * Cómo hablar con el taller.
 *
 * Antes era una línea gris al pie, al mismo nivel que el aviso de
 * garantía. Pero es la acción que de verdad busca quien entra con una
 * duda, así que va con sus propios botones: WhatsApp primero, que es
 * por donde escribe la gente, y la llamada al lado. El número se
 * muestra sin el indicativo de país —en pantalla sobra— pero el enlace
 * sí lo lleva, que es lo que hace que la llamada y el chat funcionen.
 */
function Contacto({
  datos,
  onNuevaConsulta,
  permitirNuevaConsulta,
}: {
  datos: TrackingResult;
  onNuevaConsulta: () => void;
  permitirNuevaConsulta: boolean;
}) {
  const whatsapp = datos.companyWhatsapp || datos.companyPhone;

  const enlaceChat = enlaceWhatsApp(
    whatsapp,
    `Hola, les escribo por la orden ${datos.orderNumber}.`,
  );

  const telefonoVisible = formatearTelefonoLocal(datos.companyPhone);
  const whatsappVisible = formatearTelefonoLocal(whatsapp);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <UserRoundQuestionMark className="size-4" />
          ¿Tienes dudas?
        </CardTitle>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Escríbenos o llámanos mencionando el número de orden{' '}
          <span className="font-mono font-medium text-foreground">
            {datos.orderNumber}
          </span>
          .
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        {(enlaceChat || datos.companyPhone) && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {enlaceChat && (
              <a
                href={enlaceChat}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/[0.06] p-3 transition-colors hover:bg-emerald-500/[0.12]"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15">
                  <MessageCircle className="size-4 text-emerald-600 dark:text-emerald-400" />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-medium">Escribir por WhatsApp</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {whatsappVisible}
                  </p>
                </div>
              </a>
            )}

            {datos.companyPhone && (
              <a
                href={`tel:${datos.companyPhone}`}
                className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <Phone className="size-4 text-primary" />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-medium">Llamar al taller</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {telefonoVisible}
                  </p>
                </div>
              </a>
            )}
          </div>
        )}

        {(datos.companySchedule || datos.companyAddress) && (
          <div className="space-y-2.5 rounded-md bg-muted/60 p-3">
            {datos.companySchedule && (
              <div className="flex items-start gap-2.5 text-sm">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="whitespace-pre-wrap leading-relaxed">
                  {datos.companySchedule}
                </span>
              </div>
            )}

            {datos.companyAddress && (
              <div className="flex items-start gap-2.5 text-sm">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="leading-relaxed">{datos.companyAddress}</span>
              </div>
            )}
          </div>
        )}

        {datos.serviceWarrantyDays > 0 && (
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              El trabajo realizado tiene {datos.serviceWarrantyDays} días de garantía
              desde la entrega, sobre la falla descrita en esta orden.
            </p>
          </div>
        )}

        {permitirNuevaConsulta && (
          <>
            <Separator />
            <Button variant="outline" size="sm" onClick={onNuevaConsulta}>
              Consultar otra orden
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Una línea del desglose del cobro. */
type PiezaPublica = TrackingResult['installedParts'][number];

function EtiquetaGarantiaPieza({ parte }: { parte: PiezaPublica }) {
  return parte.hasWarranty && parte.warrantyMonths > 0 ? (
    <Badge variant="success">
      {parte.warrantyMonths} {parte.warrantyMonths === 1 ? 'mes' : 'meses'} de garantía
    </Badge>
  ) : (
    <Badge variant="secondary">Sin garantía</Badge>
  );
}

/** Una pieza del servicio original. */
function FilaComponente({
  parte,
  moneda,
  reemplazadaEn,
}: {
  parte: PiezaPublica;
  moneda: string;
  /** Número de la garantía en que se cambió esta pieza. */
  reemplazadaEn?: number;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <p
          className={cn(
            'text-sm font-medium',
            reemplazadaEn && 'text-muted-foreground line-through decoration-primary/60',
          )}
        >
          {parte.description}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {/*
            La cantidad va en etiqueta y no en texto gris al pie: ahí se
            confunde con una nota al margen y el cliente no cae en que le
            cobran varias unidades. Con más de una se escribe la cuenta
            entera —«3 × UND $128.000»— porque si solo ve el total, la
            cifra no cuadra con el precio por pieza que le dijeron.
          */}
          <Badge>
            Cantidad: {parte.quantity}
            {parte.quantity > 1 && ` × UND ${formatMoney(parte.unitPrice, moneda)}`}
          </Badge>

          {parte.condition !== 'NEW' && (
            <span className="text-xs text-muted-foreground">pieza de segunda mano</span>
          )}

          {reemplazadaEn && (
            <Badge className="border-transparent bg-primary/10 text-primary">
              Cambiada en la garantía #{reemplazadaEn}
            </Badge>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <p
          className={cn(
            'font-mono text-sm font-medium tabular-nums',
            reemplazadaEn && 'text-muted-foreground',
          )}
        >
          {parte.lineTotal > 0 ? formatMoney(parte.lineTotal, moneda) : 'Sin cargo'}
        </p>
        {reemplazadaEn ? (
          <span className="text-2xs text-muted-foreground">pagado en el servicio</span>
        ) : (
          <EtiquetaGarantiaPieza parte={parte} />
        )}
      </div>
    </div>
  );
}

/**
 * Cambio por garantía, dibujado como rama que sale de la pieza que
 * sustituye. Muestra solo lo que el cliente paga de más: el excedente.
 */
function RamaCambio({
  parte,
  moneda,
  sinOrigen,
}: {
  parte: PiezaPublica;
  moneda: string;
  /** Pieza agregada sin sustituir otra: no hay de dónde colgarla. */
  sinOrigen?: boolean;
}) {
  const conExcedente = parte.lineTotal > 0;

  return (
    <div className={cn('relative', sinOrigen ? 'pl-0' : 'pl-7 pt-2')}>
      {!sinOrigen && (
        <span
          aria-hidden
          className="absolute left-2 top-0 h-[26px] w-4 rounded-bl-[10px] border-b-2 border-l-2 border-primary/60"
        />
      )}

      <div className="space-y-1.5 rounded-md border border-primary/30 bg-primary/[0.04] p-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wide text-primary">
              <ShieldCheck className="size-3" />
              {sinOrigen ? 'Agregada' : 'Cambio'} en la garantía
              {parte.warrantySequence ? ` #${parte.warrantySequence}` : ''}
            </p>
            <p className="text-sm font-medium">{parte.description}</p>
          </div>

          <div className="shrink-0 text-right">
            <p
              className={cn(
                'font-mono text-sm font-semibold tabular-nums',
                conExcedente ? 'text-primary' : 'text-emerald-700 dark:text-emerald-400',
              )}
            >
              {conExcedente ? `+ ${formatMoney(parte.lineTotal, moneda)}` : 'Sin cargo'}
            </p>
            <p className="text-2xs text-muted-foreground">
              {conExcedente ? 'excedente' : 'cubierto por la garantía'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge>
            Cantidad: {parte.quantity}
            {parte.quantity > 1 &&
              conExcedente &&
              ` × ${formatMoney(parte.unitPrice, moneda)}`}
          </Badge>
          <EtiquetaGarantiaPieza parte={parte} />
        </div>

        {conExcedente && !sinOrigen && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Se cambió por una pieza de mayor valor: solo pagas la diferencia, no la pieza
            completa.
          </p>
        )}
      </div>
    </div>
  );
}

function LineaCobro({
  label,
  valor,
  destacado,
}: {
  label: string;
  valor: string;
  destacado?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          'font-mono tabular-nums',
          destacado && 'text-emerald-600 dark:text-emerald-400',
        )}
      >
        {valor}
      </span>
    </div>
  );
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="whitespace-pre-wrap text-sm leading-relaxed">{children}</div>
    </div>
  );
}
