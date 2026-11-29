import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Info, Mail, MessageCircle, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { templatesApi } from '@/api';
import { formatDateTime } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { TemplateDialog } from '@/components/templates/template-dialog';
import {
  DESCRIPCIONES_CANAL,
  ETIQUETAS_CANAL,
  ETIQUETAS_TIPO_PLANTILLA,
  ORDEN_CANALES,
} from '@/components/templates/template-labels';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/primitives';
import type { DocumentTemplate } from '@/types';

const ICONOS_CANAL = {
  DOCUMENT: FileText,
  EMAIL: Mail,
  WHATSAPP: MessageCircle,
} as const;

/**
 * Plantillas de los textos que el taller envía o imprime.
 *
 * Se agrupan por canal porque es la distinción que importa al editar:
 * un documento se imprime y un correo se envía, y los marcadores
 * disponibles cambian según el momento del negocio.
 */
export function TemplatesPage() {
  const queryClient = useQueryClient();
  const [enEdicion, setEnEdicion] = useState<DocumentTemplate | null>(null);
  const [creando, setCreando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['templates', 'list'],
    queryFn: () => templatesApi.list(),
  });

  const refrescar = () => {
    void queryClient.invalidateQueries({ queryKey: ['templates'] });
  };

  const cambiarEstado = useMutation({
    mutationFn: ({ key, isActive }: { key: string; isActive: boolean }) =>
      templatesApi.update(key, { isActive }),
    onSuccess: (plantilla) => {
      toast.success(
        plantilla.isActive ? 'Plantilla activada' : 'Plantilla desactivada',
      );
      refrescar();
    },
  });

  const restaurar = useMutation({
    mutationFn: (key: string) => templatesApi.restore(key),
    onSuccess: () => {
      toast.success('Se restauró el texto de fábrica');
      refrescar();
    },
  });

  const eliminar = useMutation({
    mutationFn: (key: string) => templatesApi.remove(key),
    onSuccess: (resultado) => {
      toast.success(resultado.message);
      refrescar();
    },
  });

  if (isLoading) return <SectionLoader message="Cargando las plantillas…" />;

  const plantillas = data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plantillas"
        description="Los textos de los correos al cliente y de los documentos que se imprimen. Los marcadores se sustituyen por los datos reales."
        actions={
          <Button size="sm" onClick={() => setCreando(true)}>
            <Plus />
            Nueva plantilla
          </Button>
        }
      />

      <div className="flex gap-2.5 rounded-md border border-sky-500/30 bg-sky-500/[0.05] p-3">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Si desactivas o dejas vacía una plantilla, los documentos siguen
          generándose con su texto original: ninguna impresión depende de que esto
          esté configurado.
        </p>
      </div>

      {plantillas.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Todavía no hay plantillas"
          description="Las plantillas de fábrica se crean al arrancar el servidor. Mientras no existan, los documentos usan sus textos originales."
        />
      ) : (
        ORDEN_CANALES.map((canal) => {
          const delCanal = plantillas.filter((p) => p.channel === canal);

          if (delCanal.length === 0) return null;

          const Icono = ICONOS_CANAL[canal];

          return (
            <Card key={canal}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Icono className="size-4" />
                  {ETIQUETAS_CANAL[canal]}
                  <Badge variant="muted">{delCanal.length}</Badge>
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {DESCRIPCIONES_CANAL[canal]}
                </p>
              </CardHeader>

              <CardContent className="space-y-3">
                {delCanal.map((plantilla) => (
                  <Fila
                    key={plantilla.key}
                    plantilla={plantilla}
                    onEditar={() => setEnEdicion(plantilla)}
                    onCambiarEstado={(isActive) =>
                      cambiarEstado.mutate({ key: plantilla.key, isActive })
                    }
                    onRestaurar={async () => {
                      await restaurar.mutateAsync(plantilla.key);
                    }}
                    onEliminar={async () => {
                      await eliminar.mutateAsync(plantilla.key);
                    }}
                    cambiando={
                      cambiarEstado.isPending &&
                      cambiarEstado.variables?.key === plantilla.key
                    }
                  />
                ))}
              </CardContent>
            </Card>
          );
        })
      )}

      {/* Un solo diálogo para crear y otro para editar: así el formulario
          se rellena al abrirlo y no arrastra el estado anterior. */}
      <TemplateDialog open={creando} onOpenChange={setCreando} onSaved={refrescar} />

      <TemplateDialog
        key={enEdicion?.key ?? 'sin-seleccion'}
        template={enEdicion ?? undefined}
        open={Boolean(enEdicion)}
        onOpenChange={(abierto) => {
          if (!abierto) setEnEdicion(null);
        }}
        onSaved={refrescar}
      />
    </div>
  );
}

interface FilaProps {
  plantilla: DocumentTemplate;
  onEditar: () => void;
  onCambiarEstado: (isActive: boolean) => void;
  onRestaurar: () => Promise<void>;
  onEliminar: () => Promise<void>;
  cambiando: boolean;
}

function Fila({
  plantilla,
  onEditar,
  onCambiarEstado,
  onRestaurar,
  onEliminar,
  cambiando,
}: FilaProps) {
  return (
    <div className="space-y-2.5 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{plantilla.name}</p>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="muted" className="font-mono">
              {plantilla.key}
            </Badge>
            <Badge variant="secondary">
              {ETIQUETAS_TIPO_PLANTILLA[plantilla.kind]}
            </Badge>
            {plantilla.isDefault && <Badge variant="purple">De fábrica</Badge>}
            {!plantilla.isActive && <Badge variant="warning">Desactivada</Badge>}
          </div>
        </div>

        <Switch
          checked={plantilla.isActive}
          disabled={cambiando}
          onCheckedChange={onCambiarEstado}
          aria-label={
            plantilla.isActive ? 'Desactivar la plantilla' : 'Activar la plantilla'
          }
        />
      </div>

      <p className="line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
        {plantilla.body}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-2xs text-muted-foreground">
          Actualizada {formatDateTime(plantilla.updatedAt)}
          {plantilla.updatedBy ? ` por ${plantilla.updatedBy.fullName}` : ''}
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onEditar}>
            <Pencil />
            Editar
          </Button>

          {plantilla.isDefault ? (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  <RotateCcw />
                  Restaurar
                </Button>
              }
              title="¿Restaurar el texto de fábrica?"
              description={`Se perderán los cambios hechos a "${plantilla.name}" y volverá el texto original con el que se instaló el sistema.`}
              confirmLabel="Restaurar"
              onConfirm={onRestaurar}
            />
          ) : (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  <Trash2 />
                  Eliminar
                </Button>
              }
              title="¿Eliminar la plantilla?"
              description={`Se elimina "${plantilla.name}" de forma permanente. Si algún proceso la pide por su clave, volverá a usar su texto original.`}
              confirmLabel="Eliminar"
              destructive
              onConfirm={onEliminar}
            />
          )}
        </div>
      </div>
    </div>
  );
}
