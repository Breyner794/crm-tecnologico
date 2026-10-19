import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Package,
  Phone,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';

import { publicApi } from '@/api';
import { cn, formatDate, formatDateTime, formatMoney } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Separator } from '@/components/ui/primitives';
import { SectionLoader } from '@/components/shared/full-page-loader';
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
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2.5 px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary">
            <Wrench className="size-4 text-primary-foreground" />
          </div>
          <span className="text-sm font-semibold">
            {companyName ?? 'Seguimiento de tu equipo'}
          </span>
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

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            {datos.equipment && (
              <Dato label="Equipo">{datos.equipment.label}</Dato>
            )}
            <Dato label="Recibido">{formatDate(datos.receivedAt)}</Dato>

            {datos.promisedAt && !entregado && (
              <Dato label="Entrega estimada">{formatDate(datos.promisedAt)}</Dato>
            )}

            {datos.deliveredAt && (
              <Dato label="Entregado">{formatDateTime(datos.deliveredAt)}</Dato>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ================= Avance ================= */}

      {datos.timeline.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Avance de tu orden</CardTitle>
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
            <CardTitle className="text-base">Qué se hizo con tu equipo</CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            {datos.solution && (
              <Dato label="Trabajo realizado">{datos.solution}</Dato>
            )}

            {datos.recommendations && (
              <>
                <Separator />
                <Dato label="Recomendaciones">{datos.recommendations}</Dato>
              </>
            )}
          </CardContent>
        </Card>
      )}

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

          <CardContent className="space-y-2.5">
            {datos.installedParts.map((parte, indice) => (
              <div
                key={indice}
                className="flex items-start justify-between gap-3 border-b pb-2.5 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{parte.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Cantidad: {parte.quantity}
                    {parte.condition !== 'NEW' && ' · pieza de segunda mano'}
                  </p>
                </div>

                {parte.hasWarranty && parte.warrantyMonths > 0 ? (
                  <Badge variant="success" className="shrink-0">
                    {parte.warrantyMonths} {parte.warrantyMonths === 1 ? 'mes' : 'meses'} de
                    garantía
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="shrink-0">
                    Sin garantía
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {datos.warranties.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" />
              Tus garantías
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
                  <p className="font-mono text-xs text-muted-foreground">{garantia.code}</p>
                  {garantia.endsAt && (
                    <p className="text-xs text-muted-foreground">
                      Vigente hasta el {formatDate(garantia.endsAt)}
                    </p>
                  )}
                </div>

                <Badge variant={garantia.isValid ? 'success' : 'secondary'} className="shrink-0">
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
          <CardTitle className="text-base">Lo que registramos al recibirlo</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <Dato label="Falla que reportaste">{datos.reportedProblem}</Dato>

          {datos.intakeCondition && (
            <>
              <Separator />
              <Dato label="Estado del equipo al recibirlo">{datos.intakeCondition}</Dato>
            </>
          )}

          {accesorios.length > 0 && (
            <>
              <Separator />
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Accesorios que entregaste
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

      {/* ================= Total ================= */}

      {datos.total > 0 && (
        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total del servicio
              </p>
              <p className="text-xs text-muted-foreground">
                {datos.isPaid ? 'Pagado' : 'Pendiente de pago al retirar'}
              </p>
            </div>

            <p className="font-mono text-xl font-semibold tabular-nums">
              {formatMoney(datos.total, datos.currency)}
            </p>
          </CardContent>
        </Card>
      )}

      {/* ================= Pie ================= */}

      <Card className="bg-muted/40">
        <CardContent className="space-y-3 p-5">
          {datos.companyPhone && (
            <div className="flex items-center gap-2.5 text-sm">
              <Phone className="size-4 shrink-0 text-muted-foreground" />
              <span>
                ¿Dudas? Llámanos al{' '}
                <a
                  href={`tel:${datos.companyPhone}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {datos.companyPhone}
                </a>{' '}
                y menciona tu número de orden.
              </span>
            </div>
          )}

          {datos.serviceWarrantyDays > 0 && (
            <div className="flex items-start gap-2.5 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="leading-relaxed text-muted-foreground">
                El trabajo realizado tiene {datos.serviceWarrantyDays} días de garantía
                desde la entrega, sobre la falla descrita en esta orden.
              </span>
            </div>
          )}

          {permitirNuevaConsulta && (
            <Button variant="outline" size="sm" onClick={onNuevaConsulta}>
              Consultar otra orden
            </Button>
          )}
        </CardContent>
      </Card>
    </>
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
