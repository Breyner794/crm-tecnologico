import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  ChevronRight,
  DatabaseBackup,
  FileText,
  Hash,
  Info,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
} from 'lucide-react';
import { toast } from 'sonner';

import { searchApi, settingsApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { formatDateTime } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { BrandingCard } from '@/components/settings/branding-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Separator } from '@/components/ui/primitives';

/**
 * Configuración.
 *
 * Los datos de la empresa vienen del entorno del servidor —se imprimen
 * en los documentos y cambiarlos implica un despliegue—, mientras que
 * los textos y parámetros operativos se editan aquí sin tocar código.
 */
export function SettingsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: settingsApi.get,
  });

  const [borradores, setBorradores] = useState<Record<string, string>>({});

  const guardar = useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      settingsApi.set(key, value),
    onSuccess: (_resultado, variables) => {
      toast.success('Ajuste guardado');
      setBorradores((actuales) => {
        const siguiente = { ...actuales };
        delete siguiente[variables.key];
        return siguiente;
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
    },
  });

  const reindexar = useMutation({
    mutationFn: searchApi.reindex,
    onSuccess: (resultado) => {
      toast.success('Índices reconstruidos', {
        description:
          `${resultado.customers} clientes, ${resultado.orders} órdenes y ` +
          `${resultado.inventory} artículos reindexados.`,
      });
    },
  });

  if (isLoading) return <SectionLoader message="Cargando la configuración…" />;

  if (!data) return null;

  const valorActual = (key: string, valor: unknown): string =>
    borradores[key] ?? (typeof valor === 'string' ? valor : JSON.stringify(valor));

  const esNumero = (valor: unknown) => typeof valor === 'number';

  // Los logotipos tienen su propia tarjeta: en esta lista aparecerían
  // como una URL en una caja de texto, que no es forma de elegir una
  // imagen.
  const ajustesEditables = data.settings.filter(
    (ajuste) => !ajuste.key.startsWith('marca.'),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Configuración"
        description="Textos de los documentos y parámetros de operación del taller."
      />

      {/* ================= Datos de la empresa ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-4" />
            Datos de la empresa
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Se imprimen en los comprobantes de recepción, las órdenes y los comprobantes
            de venta.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Dato label="Nombre" valor={data.company.name} />
            <Dato label="NIT / Identificación" valor={data.company.documentId || '—'} />
            <Dato label="Dirección" valor={data.company.address || '—'} />
            <Dato label="Teléfono" valor={data.company.phone || '—'} />
            <Dato label="Correo" valor={data.company.email || '—'} />
            <Dato
              label="Moneda e impuesto por defecto"
              valor={`${data.company.currency} · ${data.company.taxRate} %`}
            />
          </div>

          <div className="flex gap-2.5 rounded-md border border-sky-500/30 bg-sky-500/[0.05] p-3">
            <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Estos datos se definen en el archivo de entorno del servidor
              (<code className="font-mono">backend/.env</code>), no desde la interfaz:
              cambiarlos afecta a todos los documentos ya emitidos y conviene que quede
              registrado en el despliegue.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* ================= Ajustes editables ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <SettingsIcon className="size-4" />
            Textos y parámetros
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Se aplican de inmediato, sin reiniciar nada.
          </p>
        </CardHeader>

        <CardContent className="space-y-5">
          {ajustesEditables.map((ajuste) => {
            const modificado = ajuste.key in borradores;
            const numerico = esNumero(ajuste.value);
            const textoLargo =
              typeof ajuste.value === 'string' && ajuste.value.length > 90;

            return (
              <div key={ajuste.key} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <Label htmlFor={`ajuste-${ajuste.key}`}>
                      {ajuste.description ?? ajuste.key}
                    </Label>
                    <p className="font-mono text-2xs text-muted-foreground">
                      {ajuste.key}
                      {ajuste.isPublic && ' · visible sin iniciar sesión'}
                    </p>
                  </div>

                  {ajuste.isPublic && <Badge variant="info">Público</Badge>}
                </div>

                {textoLargo ? (
                  <Textarea
                    id={`ajuste-${ajuste.key}`}
                    rows={3}
                    value={valorActual(ajuste.key, ajuste.value)}
                    onChange={(evento) =>
                      setBorradores((actuales) => ({
                        ...actuales,
                        [ajuste.key]: evento.target.value,
                      }))
                    }
                  />
                ) : (
                  <Input
                    id={`ajuste-${ajuste.key}`}
                    type={numerico ? 'number' : 'text'}
                    value={valorActual(ajuste.key, ajuste.value)}
                    onChange={(evento) =>
                      setBorradores((actuales) => ({
                        ...actuales,
                        [ajuste.key]: evento.target.value,
                      }))
                    }
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <p className="text-2xs text-muted-foreground">
                    Actualizado {formatDateTime(ajuste.updatedAt)}
                  </p>

                  {modificado && (
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setBorradores((actuales) => {
                            const siguiente = { ...actuales };
                            delete siguiente[ajuste.key];
                            return siguiente;
                          })
                        }
                      >
                        Descartar
                      </Button>

                      <Button
                        size="sm"
                        loading={
                          guardar.isPending && guardar.variables?.key === ajuste.key
                        }
                        onClick={() =>
                          guardar.mutate({
                            key: ajuste.key,
                            // Se conserva el tipo original: un número que
                            // llegue como texto rompería los cálculos.
                            value: numerico
                              ? Number(borradores[ajuste.key])
                              : borradores[ajuste.key],
                          })
                        }
                      >
                        <Save />
                        Guardar
                      </Button>
                    </div>
                  )}
                </div>

                <Separator />
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* ================= Logotipos ================= */}

      <BrandingCard />

      {/* ================= Numeración ================= */}

      <Card>
        <CardContent className="p-0">
          <Link
            to="/configuracion/numeracion"
            className="flex items-center gap-3 p-4 transition-colors hover:bg-accent/50"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <Hash className="size-4 text-primary" />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium">Numeración y etiquetas</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Cómo se nombran las órdenes, los clientes, las ventas y las garantías, y
                los consecutivos de la etiqueta que se pega al equipo.
              </p>
            </div>

            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </CardContent>
      </Card>

      {/* ================= Plantillas ================= */}

      <Card>
        <CardContent className="p-0">
          <Link
            to="/configuracion/plantillas"
            className="flex items-center gap-3 p-4 transition-colors hover:bg-accent/50"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <FileText className="size-4 text-primary" />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium">Plantillas de correos y documentos</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Los textos del comprobante de recepción, del documento de orden, de la
                factura y de los correos al cliente, con marcadores que se reemplazan por
                los datos reales.
              </p>
            </div>

            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </CardContent>
      </Card>

      {/* ================= Mantenimiento ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Mantenimiento</CardTitle>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Reconstruir los índices de búsqueda</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Útil después de una importación masiva o si el servicio de búsqueda estuvo
                caído y se perdieron escrituras. No afecta a los datos.
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              loading={reindexar.isPending}
              onClick={() => reindexar.mutate()}
              className="shrink-0"
            >
              <RefreshCw />
              Reindexar
            </Button>
          </div>

          <Link
            to="/configuracion/respaldo"
            className="flex items-center gap-3 rounded-md border p-3 transition-colors hover:bg-accent/50"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <DatabaseBackup className="size-4 text-primary" />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium">Respaldo y limpieza de datos</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Descargar una copia de todo, vaciar los datos de prueba sin borrar las
                cuentas de usuario, o restaurar un respaldo anterior.
              </p>
            </div>

            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="text-sm">{valor}</p>
    </div>
  );
}
