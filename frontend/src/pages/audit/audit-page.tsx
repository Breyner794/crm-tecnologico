import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ScrollText, Search } from 'lucide-react';

import { auditApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDateTime, formatRelative, initials } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DateField } from '@/components/ui/date-field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback, Label } from '@/components/ui/primitives';
import type { AuditLog } from '@/types';

/** Color del grupo de acción, para distinguir de un vistazo qué pasó. */
function variantePorAccion(accion: string) {
  if (accion.includes('deleted') || accion.includes('cancelled') || accion.includes('void')) {
    return 'destructive' as const;
  }
  if (accion.includes('created') || accion.includes('issued')) return 'success' as const;
  if (accion.includes('price') || accion.includes('status')) return 'warning' as const;
  if (accion.startsWith('auth.')) return 'info' as const;
  return 'secondary' as const;
}

const ETIQUETAS_ENTIDAD: Record<string, string> = {
  User: 'Usuario',
  Customer: 'Cliente',
  Equipment: 'Equipo',
  ServiceOrder: 'Orden de servicio',
  InventoryItem: 'Artículo de inventario',
  InventoryCategory: 'Categoría de inventario',
  Sale: 'Venta',
  Warranty: 'Garantía',
  HelpResource: 'Recurso de ayuda',
  HelpCategory: 'Categoría de ayuda',
  ErrorLog: 'Registro de error',
  Setting: 'Configuración',
  Search: 'Búsqueda',
};

/**
 * Registro de actividad.
 *
 * Es una tabla de solo lectura: ni el administrador puede editarla ni
 * borrarla, porque una bitácora modificable no sirve para auditar. Cada
 * entrada guarda quién hizo qué, sobre qué registro y con qué valores
 * antes y después.
 */
export function AuditPage() {
  const [busqueda, setBusqueda] = useState('');
  const [entidad, setEntidad] = useState('');
  const [accion, setAccion] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(50);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: opciones } = useQuery({
    queryKey: queryKeys.audit.options,
    queryFn: auditApi.options,
    staleTime: 5 * 60_000,
  });

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    entity: entidad || undefined,
    action: accion || undefined,
    from: desde || undefined,
    to: hasta || undefined,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.audit.list(filtros),
    queryFn: () => auditApi.list(filtros),
  });

  const alternar = (id: string) =>
    setExpandidos((actuales) => {
      const siguiente = new Set(actuales);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  const entradas = data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Registro de actividad"
        description="Quién hizo qué, sobre qué registro y cuándo. Esta bitácora es de solo lectura: no se puede editar ni borrar."
      />

      {/* ================= Filtros ================= */}

      <Card>
        <div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
            <Label className="text-xs">Buscar</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(evento) => {
                  setBusqueda(evento.target.value);
                  setPagina(1);
                }}
                placeholder="Resumen, correo, identificador…"
                className="h-8 pl-8 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Entidad</Label>
            <Select
              value={entidad || 'TODAS'}
              onValueChange={(valor) => {
                setEntidad(valor === 'TODAS' ? '' : valor);
                setPagina(1);
              }}
            >
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas las entidades</SelectItem>
                {opciones?.entities.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {ETIQUETAS_ENTIDAD[item.value] ?? item.value} ({item.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Acción</Label>
            <Select
              value={accion || 'TODAS'}
              onValueChange={(valor) => {
                setAccion(valor === 'TODAS' ? '' : valor);
                setPagina(1);
              }}
            >
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas las acciones</SelectItem>
                {opciones?.actions.slice(0, 40).map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.value} ({item.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Dos campos de fecha no caben lado a lado en un teléfono. */}
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Desde</Label>
              <DateField
                value={desde}
                max={hasta || undefined}
                clearable
                onChange={(evento) => {
                  setDesde(evento.target.value);
                  setPagina(1);
                }}
                className="h-8 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Hasta</Label>
              <DateField
                value={hasta}
                min={desde || undefined}
                clearable
                onChange={(evento) => {
                  setHasta(evento.target.value);
                  setPagina(1);
                }}
                className="h-8 text-sm"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* ================= Entradas ================= */}

      <Card>
        {isLoading ? (
          <SectionLoader message="Cargando el registro…" />
        ) : entradas.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="No hay actividad que coincida"
            description="Ajusta los filtros o el rango de fechas."
          />
        ) : (
          <>
            <ul className={cn('divide-y', isFetching && 'opacity-60 transition-opacity')}>
              {entradas.map((entrada) => (
                <EntradaAuditoria
                  key={entrada.id}
                  entrada={entrada}
                  expandido={expandidos.has(entrada.id)}
                  onAlternar={() => alternar(entrada.id)}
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

function EntradaAuditoria({
  entrada,
  expandido,
  onAlternar,
}: {
  entrada: AuditLog;
  expandido: boolean;
  onAlternar: () => void;
}) {
  const tieneDetalle = Boolean(entrada.before || entrada.after);

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <Avatar className="mt-0.5 size-8 shrink-0">
          <AvatarFallback className="bg-muted text-2xs">
            {initials(entrada.actor?.fullName ?? entrada.actorEmail ?? 'Sistema')}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={variantePorAccion(entrada.action)}>{entrada.action}</Badge>

            <span className="text-xs text-muted-foreground">
              {ETIQUETAS_ENTIDAD[entrada.entity] ?? entrada.entity}
            </span>

            {entrada.changedFields.length > 0 && (
              <span className="text-2xs text-muted-foreground">
                {entrada.changedFields.length} campo(s) modificados
              </span>
            )}
          </div>

          <p className="text-sm leading-relaxed">
            {entrada.summary ?? `${entrada.action} sobre ${entrada.entity}`}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-muted-foreground">
            <span>{entrada.actor?.fullName ?? entrada.actorEmail ?? 'Sistema'}</span>
            <span>{formatRelative(entrada.createdAt)}</span>
            <span>{formatDateTime(entrada.createdAt)}</span>
            {entrada.ipAddress && <span>IP {entrada.ipAddress}</span>}
            {entrada.entityId && (
              <span className="font-mono">{entrada.entityId.slice(0, 8)}</span>
            )}
          </div>

          {/* --- Antes y después --- */}
          {tieneDetalle && (
            <>
              <button
                type="button"
                onClick={onAlternar}
                className="flex items-center gap-1 pt-0.5 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {expandido ? (
                  <ChevronDown className="size-3" />
                ) : (
                  <ChevronRight className="size-3" />
                )}
                {expandido ? 'Ocultar valores' : 'Ver valores antes y después'}
              </button>

              {expandido && (
                <div className="grid gap-2 pt-1.5 lg:grid-cols-2">
                  {entrada.before ? (
                    <div className="space-y-1">
                      <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                        Antes
                      </p>
                      <pre className="max-h-56 overflow-auto rounded-md bg-muted/60 p-2.5 text-2xs leading-relaxed">
                        {JSON.stringify(entrada.before, null, 2)}
                      </pre>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                        Antes
                      </p>
                      <p className="rounded-md bg-muted/60 p-2.5 text-2xs text-muted-foreground">
                        El registro no existía.
                      </p>
                    </div>
                  )}

                  {entrada.after ? (
                    <div className="space-y-1">
                      <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                        Después
                      </p>
                      <pre className="max-h-56 overflow-auto rounded-md bg-muted/60 p-2.5 text-2xs leading-relaxed">
                        {JSON.stringify(entrada.after, null, 2)}
                      </pre>
                    </div>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </li>
  );
}
