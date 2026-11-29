import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import { errorLogsApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDateTime, formatNumber, formatRelative } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { StatCard } from '@/components/shared/stat-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Label,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/primitives';
import type { ErrorLog, LogLevel } from '@/types';

type Vista = 'pendientes' | 'criticos' | 'resueltos' | 'todos';

const VARIANTE_NIVEL: Record<LogLevel, 'destructive' | 'warning' | 'info' | 'muted'> = {
  CRITICAL: 'destructive',
  ERROR: 'destructive',
  WARN: 'warning',
  INFO: 'info',
  DEBUG: 'muted',
};

/**
 * Registro de errores.
 *
 * Captura lo que falla de verdad: caídas de la base de datos, errores
 * del servidor y excepciones no previstas, con el módulo donde ocurrió
 * y a qué usuario le pasó. Las ocurrencias idénticas se agrupan por
 * huella, de modo que una caída no genera miles de filas iguales.
 */
export function ErrorLogsPage() {
  const queryClient = useQueryClient();

  const [vista, setVista] = useState<Vista>('pendientes');
  const [busqueda, setBusqueda] = useState('');
  const [modulo, setModulo] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: resumen } = useQuery({
    queryKey: queryKeys.errors.summary(7),
    queryFn: () => errorLogsApi.summary(7),
  });

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    module: modulo || undefined,
    level: vista === 'criticos' ? 'CRITICAL' : undefined,
    onlyUnresolved: vista === 'pendientes' || vista === 'criticos' || undefined,
    onlyResolved: vista === 'resueltos' || undefined,
    sortBy: 'lastSeenAt',
    sortOrder: 'desc' as const,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.errors.list(filtros),
    queryFn: () => errorLogsApi.list(filtros),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.errors.all });
  };

  const alternar = (id: string) =>
    setExpandidos((actuales) => {
      const siguiente = new Set(actuales);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  const errores = data?.data ?? [];

  const criticos =
    resumen?.byLevel.find((item) => item.level === 'CRITICAL')?.occurrences ?? 0;
  const totalOcurrencias =
    resumen?.byLevel.reduce((acc, item) => acc + item.occurrences, 0) ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Registro de errores"
        description="Fallos del servidor, caídas de base de datos y excepciones no previstas, con el módulo donde ocurrieron y el usuario afectado."
      />

      {/* ================= Resumen ================= */}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Sin atender"
          value={resumen?.unresolvedTotal ?? '—'}
          hint="Pendientes de revisar"
          icon={AlertTriangle}
          highlight={resumen?.unresolvedTotal ? 'danger' : 'success'}
          onClick={() => setVista('pendientes')}
        />
        <StatCard
          label="Críticos (7 días)"
          value={formatNumber(criticos)}
          hint="Base de datos o servidor"
          icon={ShieldAlert}
          highlight={criticos > 0 ? 'danger' : 'none'}
          onClick={() => setVista('criticos')}
        />
        <StatCard
          label="Ocurrencias (7 días)"
          value={formatNumber(totalOcurrencias)}
          hint="Agrupadas por huella"
          icon={Database}
        />
        <StatCard
          label="Módulo más afectado"
          value={resumen?.byModule[0]?.module ?? '—'}
          hint={
            resumen?.byModule[0]
              ? `${formatNumber(resumen.byModule[0].occurrences)} ocurrencias`
              : 'Sin errores registrados'
          }
          icon={AlertTriangle}
          highlight={resumen?.byModule[0] ? 'warning' : 'none'}
        />
      </div>

      {/* ================= Por módulo ================= */}

      {resumen && resumen.byModule.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Errores por módulo (últimos 7 días)</CardTitle>
          </CardHeader>

          <CardContent>
            <div className="flex flex-wrap gap-2">
              {resumen.byModule.map((item) => (
                <button
                  key={item.module}
                  type="button"
                  onClick={() => {
                    setModulo(item.module === modulo ? '' : item.module);
                    setPagina(1);
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors',
                    modulo === item.module
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'hover:border-primary/40',
                  )}
                >
                  <span className="font-medium">{item.module}</span>
                  <Badge variant="muted">{formatNumber(item.occurrences)}</Badge>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= Listado ================= */}

      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs
            value={vista}
            onValueChange={(valor) => {
              setVista(valor as Vista);
              setPagina(1);
            }}
          >
            <TabsList>
              <TabsTrigger value="pendientes">Sin atender</TabsTrigger>
              <TabsTrigger value="criticos">Críticos</TabsTrigger>
              <TabsTrigger value="resueltos">Resueltos</TabsTrigger>
              <TabsTrigger value="todos">Todos</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-1 flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-end">
            <div className="relative min-w-[11rem] flex-1 lg:max-w-xs">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(evento) => {
                  setBusqueda(evento.target.value);
                  setPagina(1);
                }}
                placeholder="Mensaje, código, ruta, usuario…"
                className="h-8 pl-8 text-sm"
              />
            </div>

            {modulo && (
              <Button variant="outline" size="sm" onClick={() => setModulo('')}>
                Quitar filtro: {modulo}
              </Button>
            )}
          </div>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando errores…" />
        ) : errores.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={
              vista === 'pendientes'
                ? 'No hay errores sin atender'
                : vista === 'criticos'
                  ? 'No hay errores críticos'
                  : 'No hay errores que coincidan'
            }
            description={
              vista === 'pendientes' || vista === 'criticos'
                ? 'Buena señal: el sistema no ha registrado fallos pendientes de revisar.'
                : 'Ajusta los filtros o la búsqueda.'
            }
          />
        ) : (
          <>
            <ul className={cn('divide-y', isFetching && 'opacity-60 transition-opacity')}>
              {errores.map((error) => (
                <FilaError
                  key={error.id}
                  error={error}
                  expandido={expandidos.has(error.id)}
                  onAlternar={() => alternar(error.id)}
                  onResuelto={invalidar}
                />
              ))}
            </ul>

            {data && (
              <Pagination
                page={data.meta.page}
                limit={data.meta.limit}
                total={data.meta.total}
                totalPages={data.meta.totalPages}
                onPageChange={setPagina}
                onLimitChange={(valor) => {
                  setLimite(valor);
                  setPagina(1);
                }}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}

// =====================================================================

function FilaError({
  error,
  expandido,
  onAlternar,
  onResuelto,
}: {
  error: ErrorLog;
  expandido: boolean;
  onAlternar: () => void;
  onResuelto: () => void;
}) {
  const resuelto = Boolean(error.resolvedAt);

  return (
    <li className={cn('px-4 py-3', resuelto && 'opacity-70')}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={VARIANTE_NIVEL[error.level]}>{error.level}</Badge>
            <Badge variant="secondary">{error.module}</Badge>

            {error.code && (
              <span className="font-mono text-2xs text-muted-foreground">{error.code}</span>
            )}

            {error.occurrences > 1 && (
              <Badge variant="warning">{formatNumber(error.occurrences)} veces</Badge>
            )}

            {resuelto && (
              <Badge variant="success">
                <CheckCircle2 className="size-2.5" />
                Resuelto
              </Badge>
            )}
          </div>

          {!resuelto && <ResolveDialog error={error} onDone={onResuelto} />}
        </div>

        <p className="text-sm font-medium leading-relaxed">{error.message}</p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-muted-foreground">
          <span>Última vez {formatRelative(error.lastSeenAt)}</span>
          <span>{formatDateTime(error.lastSeenAt)}</span>
          {error.method && error.path && (
            <span className="font-mono">
              {error.method} {error.path}
            </span>
          )}
          {error.statusCode && <span>HTTP {error.statusCode}</span>}
          {error.userEmail ? (
            <span>afectó a {error.userEmail}</span>
          ) : (
            <span>sin sesión activa</span>
          )}
          {error.ipAddress && <span>IP {error.ipAddress}</span>}
        </div>

        {resuelto && error.resolution && (
          <div className="rounded-md bg-emerald-500/[0.06] p-2.5">
            <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
              Resolución
            </p>
            <p className="pt-0.5 text-xs leading-relaxed">{error.resolution}</p>
            <p className="pt-0.5 text-2xs text-muted-foreground">
              {error.resolvedBy} · {formatDateTime(error.resolvedAt)}
            </p>
          </div>
        )}

        {(error.stack || error.context) && (
          <>
            <button
              type="button"
              onClick={onAlternar}
              className="flex items-center gap-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {expandido ? (
                <ChevronDown className="size-3" />
              ) : (
                <ChevronRight className="size-3" />
              )}
              {expandido ? 'Ocultar detalle técnico' : 'Ver traza y contexto'}
            </button>

            {expandido && (
              <div className="space-y-2 pt-1">
                {error.stack && (
                  <div className="space-y-1">
                    <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                      Traza
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-md bg-muted/60 p-2.5 text-2xs leading-relaxed">
                      {error.stack}
                    </pre>
                  </div>
                )}

                {error.context && (
                  <div className="space-y-1">
                    <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                      Contexto de la petición
                    </p>
                    <pre className="max-h-48 overflow-auto rounded-md bg-muted/60 p-2.5 text-2xs leading-relaxed">
                      {JSON.stringify(error.context, null, 2)}
                    </pre>
                    <p className="text-2xs text-muted-foreground">
                      Las contraseñas y los códigos se guardan enmascarados.
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function ResolveDialog({ error, onDone }: { error: ErrorLog; onDone: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [resolucion, setResolucion] = useState('');

  const resolver = useMutation({
    mutationFn: () => errorLogsApi.resolve(error.id, resolucion.trim()),
    onSuccess: () => {
      toast.success('Error marcado como atendido');
      setAbierto(false);
      setResolucion('');
      onDone();
    },
  });

  const valida = resolucion.trim().length >= 5;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <CheckCircle2 />
          Marcar atendido
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Marcar el error como atendido</DialogTitle>
          <DialogDescription>
            Módulo {error.module} · {formatNumber(error.occurrences)} ocurrencia(s)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md bg-muted/60 p-2.5">
            <p className="text-xs leading-relaxed">{error.message}</p>
          </div>

          <Separator />

          <div className="space-y-1.5">
            <Label htmlFor="resolucion" required>
              Qué se hizo para resolverlo
            </Label>
            <Textarea
              id="resolucion"
              rows={3}
              autoFocus
              value={resolucion}
              onChange={(evento) => setResolucion(evento.target.value)}
              placeholder="Por ejemplo: se amplió el límite de conexiones de PostgreSQL y se reinició el servicio."
              invalid={resolucion.length > 0 && !valida}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Si el error vuelve a ocurrir se registrará de nuevo, así que esta nota sirve
              para saber qué ya se intentó.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!valida}
            loading={resolver.isPending}
            onClick={() => resolver.mutate()}
          >
            Marcar atendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
