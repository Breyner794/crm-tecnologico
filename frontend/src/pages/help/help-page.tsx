import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { helpApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatFileSize, formatNumber } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { HelpResourceDialog } from '@/components/help/help-resource-dialog';
import type { HelpResource } from '@/types';

/**
 * Centro de documentación.
 *
 * Es la segunda sección a la que accede el rol técnico. Reúne los
 * enlaces y archivos que el taller usa a diario —controladores, BIOS,
 * manuales, herramientas de diagnóstico— para no tener que buscarlos
 * en el navegador cada vez. Cualquiera del equipo puede aportar
 * recursos; cada quien administra los suyos.
 */
export function HelpPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((estado) => estado.user);
  const esAdmin = user?.role === 'ADMIN';

  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [tipo, setTipo] = useState('');
  const [editando, setEditando] = useState<HelpResource | null>(null);
  const [credencialesVisibles, setCredencialesVisibles] = useState<Set<string>>(new Set());

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: categorias } = useQuery({
    queryKey: queryKeys.help.categories,
    queryFn: helpApi.categories,
    staleTime: 5 * 60_000,
  });

  const filtros = {
    search: busquedaRetrasada || undefined,
    categoryId: categoria || undefined,
    kind: tipo || undefined,
    limit: 100,
  };

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.help.list(filtros),
    queryFn: () => helpApi.list(filtros),
  });

  const abrir = useMutation({
    mutationFn: (id: string) => helpApi.open(id),
    onSuccess: (resultado) => {
      if (!resultado.target) {
        toast.error('Este recurso no tiene un destino válido');
        return;
      }

      window.open(resultado.target, '_blank', 'noopener,noreferrer');
      void queryClient.invalidateQueries({ queryKey: queryKeys.help.all });
    },
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => helpApi.remove(id),
    onSuccess: () => {
      toast.success('Recurso eliminado');
      void queryClient.invalidateQueries({ queryKey: queryKeys.help.all });
    },
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.help.all });
  };

  const alternarCredenciales = (id: string) => {
    setCredencialesVisibles((actuales) => {
      const siguiente = new Set(actuales);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  };

  const recursos = data?.data ?? [];
  const fijados = recursos.filter((recurso) => recurso.isPinned);
  const resto = recursos.filter((recurso) => !recurso.isPinned);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Documentación y herramientas"
        description="Los enlaces y archivos que el taller usa a diario, en un solo lugar. Si encuentras algo útil, agrégalo para el resto del equipo."
        actions={
          <HelpResourceDialog
            trigger={
              <Button size="sm">
                <Plus />
                Agregar recurso
              </Button>
            }
            categories={categorias ?? []}
            onSaved={invalidar}
          />
        }
      />

      {/* ================= Filtros ================= */}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            placeholder="Buscar por título, etiqueta o descripción…"
            className="pl-8"
          />
        </div>

        <Select
          value={categoria || 'TODAS'}
          onValueChange={(valor) => setCategoria(valor === 'TODAS' ? '' : valor)}
        >
          <SelectTrigger className="sm:w-[200px]">
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="TODAS">Todas las categorías</SelectItem>
            {categorias?.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
                {item._count?.resources ? ` (${item._count.resources})` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={tipo || 'TODOS'}
          onValueChange={(valor) => setTipo(valor === 'TODOS' ? '' : valor)}
        >
          <SelectTrigger className="sm:w-[150px]">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="TODOS">Enlaces y archivos</SelectItem>
            <SelectItem value="LINK">Solo enlaces</SelectItem>
            <SelectItem value="FILE">Solo archivos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ================= Listado ================= */}

      {isLoading ? (
        <SectionLoader message="Cargando la documentación…" />
      ) : recursos.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpen}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'Todavía no hay documentación'
            }
            description={
              busquedaRetrasada
                ? 'Prueba con otra palabra, o agrega el recurso si no está.'
                : 'Agrega los enlaces de descarga de controladores, manuales de servicio y herramientas que usas. Lo que subas queda disponible para todo el equipo.'
            }
            action={
              <HelpResourceDialog
                trigger={
                  <Button size="sm" variant="outline">
                    <Plus />
                    Agregar el primero
                  </Button>
                }
                categories={categorias ?? []}
                onSaved={invalidar}
              />
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {/* --- Fijados --- */}
          {fijados.length > 0 && (
            <div className="space-y-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Pin className="size-3" />
                Fijados
              </p>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {fijados.map((recurso) => (
                  <TarjetaRecurso
                    key={recurso.id}
                    recurso={recurso}
                    esAdmin={esAdmin}
                    esPropio={recurso.createdBy?.id === user?.id}
                    credencialesVisibles={credencialesVisibles.has(recurso.id)}
                    onAlternarCredenciales={() => alternarCredenciales(recurso.id)}
                    onAbrir={() => abrir.mutate(recurso.id)}
                    onEditar={() => setEditando(recurso)}
                    onEliminar={() => eliminar.mutateAsync(recurso.id).then(() => undefined)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* --- Resto, ordenado por uso real --- */}
          {resto.length > 0 && (
            <div className="space-y-3">
              {fijados.length > 0 && (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Más usados
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {resto.map((recurso) => (
                  <TarjetaRecurso
                    key={recurso.id}
                    recurso={recurso}
                    esAdmin={esAdmin}
                    esPropio={recurso.createdBy?.id === user?.id}
                    credencialesVisibles={credencialesVisibles.has(recurso.id)}
                    onAlternarCredenciales={() => alternarCredenciales(recurso.id)}
                    onAbrir={() => abrir.mutate(recurso.id)}
                    onEditar={() => setEditando(recurso)}
                    onEliminar={() => eliminar.mutateAsync(recurso.id).then(() => undefined)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {editando && (
        <HelpResourceDialog
          resource={editando}
          open
          onOpenChange={(abiertoDialogo) => {
            if (!abiertoDialogo) setEditando(null);
          }}
          categories={categorias ?? []}
          onSaved={() => {
            invalidar();
            setEditando(null);
          }}
        />
      )}
    </div>
  );
}

// =====================================================================

interface TarjetaRecursoProps {
  recurso: HelpResource;
  esAdmin: boolean;
  esPropio: boolean;
  credencialesVisibles: boolean;
  onAlternarCredenciales: () => void;
  onAbrir: () => void;
  onEditar: () => void;
  onEliminar: () => Promise<void>;
}

function TarjetaRecurso({
  recurso,
  esAdmin,
  esPropio,
  credencialesVisibles,
  onAlternarCredenciales,
  onAbrir,
  onEditar,
  onEliminar,
}: TarjetaRecursoProps) {
  const esEnlace = recurso.kind === 'LINK';
  const puedeAdministrar = esAdmin || esPropio;
  const tieneCredenciales = Boolean(
    recurso.sharedLogin?.username || recurso.sharedLogin?.password,
  );

  return (
    <Card className={cn('flex flex-col', recurso.isPinned && 'border-primary/30')}>
      <CardContent className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <div
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-md',
                esEnlace ? 'bg-sky-500/10' : 'bg-violet-500/10',
              )}
            >
              {esEnlace ? (
                <Link2 className="size-4 text-sky-600 dark:text-sky-400" />
              ) : (
                <FileText className="size-4 text-violet-600 dark:text-violet-400" />
              )}
            </div>

            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium leading-snug">{recurso.title}</p>

              {recurso.category && (
                <p className="text-2xs text-muted-foreground">{recurso.category.name}</p>
              )}
            </div>
          </div>

          {recurso.isPinned && <Pin className="size-3.5 shrink-0 text-primary" />}
        </div>

        {recurso.description && (
          <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
            {recurso.description}
          </p>
        )}

        {recurso.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {recurso.tags.slice(0, 4).map((etiqueta) => (
              <Badge key={etiqueta} variant="muted" className="text-2xs">
                {etiqueta}
              </Badge>
            ))}
          </div>
        )}

        {/* --- Credenciales compartidas del portal --- */}
        {tieneCredenciales && (
          <div className="space-y-1.5 rounded-md bg-muted/60 p-2.5">
            <button
              type="button"
              onClick={onAlternarCredenciales}
              className="flex w-full items-center justify-between gap-2 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <span>Credenciales del portal</span>
              {credencialesVisibles ? (
                <EyeOff className="size-3" />
              ) : (
                <Eye className="size-3" />
              )}
            </button>

            {credencialesVisibles && (
              <div className="space-y-1 font-mono text-2xs">
                {recurso.sharedLogin?.username && (
                  <p>
                    <span className="text-muted-foreground">usuario: </span>
                    {recurso.sharedLogin.username}
                  </p>
                )}
                {recurso.sharedLogin?.password && (
                  <p>
                    <span className="text-muted-foreground">clave: </span>
                    {recurso.sharedLogin.password}
                  </p>
                )}
                {recurso.sharedLogin?.note && (
                  <p className="font-sans text-muted-foreground">
                    {recurso.sharedLogin.note}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <Button size="sm" variant="outline" onClick={onAbrir} className="gap-1.5">
            {esEnlace ? <ExternalLink className="size-3.5" /> : <Download className="size-3.5" />}
            {esEnlace ? 'Abrir' : 'Descargar'}
          </Button>

          <div className="flex items-center gap-1">
            {recurso.clicks > 0 && (
              <span className="px-1 text-2xs text-muted-foreground">
                {formatNumber(recurso.clicks)} usos
              </span>
            )}

            {puedeAdministrar && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onEditar}
                  aria-label="Editar recurso"
                >
                  <Pencil className="size-3.5" />
                </Button>

                <ConfirmDialog
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Eliminar recurso"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  }
                  title={`¿Eliminar «${recurso.title}»?`}
                  description="El recurso dejará de estar disponible para el equipo."
                  confirmLabel="Eliminar"
                  destructive
                  onConfirm={onEliminar}
                />
              </>
            )}
          </div>
        </div>

        {recurso.sizeBytes ? (
          <p className="text-2xs text-muted-foreground">
            {recurso.fileName} · {formatFileSize(recurso.sizeBytes)}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
