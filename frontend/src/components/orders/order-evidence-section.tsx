import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, Eye, FileText, ImageOff, Lock, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { uploadFile } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { cn, formatDateTime, formatFileSize } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Switch, Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { EvidenceKind, ServiceOrder } from '@/types';

interface OrderEvidenceSectionProps {
  order: ServiceOrder;
  onDone: () => void;
}

const GRUPOS: Array<{ kind: EvidenceKind; label: string; hint: string }> = [
  {
    kind: 'INTAKE_PHOTO',
    label: 'Al recibir',
    hint: 'Estado del equipo cuando llegó al taller',
  },
  { kind: 'BEFORE', label: 'Antes', hint: 'La falla documentada antes de intervenir' },
  { kind: 'AFTER', label: 'Después', hint: 'El resultado del trabajo' },
  { kind: 'DOCUMENT', label: 'Documentos', hint: 'Facturas, garantías del fabricante' },
];

/**
 * Evidencias del antes y el después.
 *
 * Aplica sobre todo a hardware —una pieza quemada, un disipador sucio—
 * y a software, donde una captura de la pantalla de error vale más que
 * la descripción. Son la defensa del taller cuando un cliente dice que
 * el equipo llegó sin un golpe que ya traía.
 */
export function OrderEvidenceSection({ order, onDone }: OrderEvidenceSectionProps) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');
  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  // En garantía se pueden subir evidencias nuevas, pero las anteriores
  // son la prueba de lo entregado: solo se borra lo de la garantía en curso.
  const conGarantias = order.warrantyCases.length > 0;
  const numeroGarantia = new Map(order.warrantyCases.map((c) => [c.id, c.sequence]));
  const sePuedeBorrar = (warrantyCaseId?: string | null) =>
    !cerrada && (!conGarantias || warrantyCaseId === order.activeWarrantyCaseId);

  const [grupo, setGrupo] = useState<EvidenceKind | 'TODAS'>('TODAS');
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);

  const quitar = useMutation({
    mutationFn: (evidenceId: string) => ordersApi.removeEvidence(order.id, evidenceId),
    onSuccess: () => {
      toast.success('Evidencia eliminada');
      onDone();
    },
  });

  const visibles =
    grupo === 'TODAS'
      ? order.evidences
      : order.evidences.filter((evidencia) => evidencia.kind === grupo);

  return (
    <Card>
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle>Evidencias</CardTitle>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Fotos del antes y el después, y documentos del trabajo. Puedes marcar las
              que el cliente verá en su enlace de seguimiento.
            </p>
            {conGarantias && !cerrada && (
              <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                <Lock className="size-3" />
                Las evidencias anteriores a la garantía quedan fijas: solo se agregan
                nuevas.
              </p>
            )}
          </div>

          {!cerrada && <UploadEvidence order={order} onDone={onDone} />}
        </div>

        {order.evidences.length > 0 && (
          <Tabs
            value={grupo}
            onValueChange={(valor) => setGrupo(valor as EvidenceKind | 'TODAS')}
          >
            <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
              <TabsTrigger value="TODAS">
                Todas
                <Badge variant="muted" className="ml-1">
                  {order.evidences.length}
                </Badge>
              </TabsTrigger>

              {GRUPOS.map((item) => {
                const cantidad = order.evidences.filter(
                  (e) => e.kind === item.kind,
                ).length;
                if (cantidad === 0) return null;

                return (
                  <TabsTrigger key={item.kind} value={item.kind}>
                    {item.label}
                    <Badge variant="muted" className="ml-1">
                      {cantidad}
                    </Badge>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
        )}
      </CardHeader>

      <CardContent>
        {visibles.length === 0 ? (
          <EmptyState
            icon={ImageOff}
            title="Todavía no hay evidencias"
            description={
              cerrada
                ? 'Esta orden se cerró sin evidencias adjuntas.'
                : 'Adjunta fotos del estado del equipo antes de intervenirlo y del resultado. Es la mejor defensa ante un reclamo.'
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibles.map((evidencia) => {
              const esImagen = evidencia.mimeType?.startsWith('image/');
              const etiqueta =
                GRUPOS.find((g) => g.kind === evidencia.kind)?.label ?? evidencia.kind;

              return (
                <div
                  key={evidencia.id}
                  className="group relative overflow-hidden rounded-lg border bg-card"
                >
                  {/* --- Vista previa --- */}
                  <div className="relative aspect-video bg-muted">
                    {esImagen ? (
                      <img
                        src={evidencia.thumbnailUrl ?? evidencia.fileUrl}
                        alt={evidencia.caption ?? etiqueta}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center">
                        <FileText className="size-8 text-muted-foreground" />
                      </div>
                    )}

                    <div className="absolute left-2 top-2 flex gap-1.5">
                      <Badge
                        variant={
                          evidencia.kind === 'AFTER'
                            ? 'success'
                            : evidencia.kind === 'BEFORE'
                              ? 'warning'
                              : 'secondary'
                        }
                      >
                        {etiqueta}
                      </Badge>

                      {evidencia.isPublic && (
                        <Badge variant="info">Visible al cliente</Badge>
                      )}

                      {evidencia.warrantyCaseId && (
                        <Badge className="border-amber-500/40 bg-amber-500 text-white dark:text-amber-950">
                          Garantía #{numeroGarantia.get(evidencia.warrantyCaseId)}
                        </Badge>
                      )}
                    </div>

                    {/* Acciones al pasar el cursor */}
                    <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                      <Button
                        variant="secondary"
                        size="icon-sm"
                        onClick={() =>
                          esImagen
                            ? setVistaPrevia(evidencia.fileUrl)
                            : window.open(evidencia.fileUrl, '_blank', 'noopener')
                        }
                        aria-label="Ver evidencia"
                      >
                        <Eye />
                      </Button>

                      {sePuedeBorrar(evidencia.warrantyCaseId) && (
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="destructive"
                              size="icon-sm"
                              aria-label="Eliminar evidencia"
                            >
                              <Trash2 />
                            </Button>
                          }
                          title="¿Eliminar esta evidencia?"
                          description="El archivo se quitará de la orden y no se podrá recuperar."
                          confirmLabel="Eliminar"
                          destructive
                          onConfirm={() =>
                            quitar.mutateAsync(evidencia.id).then(() => undefined)
                          }
                        />
                      )}
                    </div>
                  </div>

                  {/* --- Datos --- */}
                  <div className="space-y-1 p-2.5">
                    {evidencia.caption && (
                      <p className="line-clamp-2 text-xs leading-relaxed">
                        {evidencia.caption}
                      </p>
                    )}

                    <p className="text-2xs text-muted-foreground">
                      {formatDateTime(evidencia.createdAt)}
                      {evidencia.uploadedBy && ` · ${evidencia.uploadedBy.fullName}`}
                      {evidencia.sizeBytes
                        ? ` · ${formatFileSize(evidencia.sizeBytes)}`
                        : ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* --- Vista ampliada --- */}
      <Dialog open={Boolean(vistaPrevia)} onOpenChange={() => setVistaPrevia(null)}>
        <DialogContent className="max-w-4xl p-2">
          <DialogTitle className="sr-only">Evidencia ampliada</DialogTitle>
          {vistaPrevia && (
            <img
              src={vistaPrevia}
              alt="Evidencia"
              className="max-h-[80vh] w-full rounded object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      {!esAdmin && order.evidences.length > 0 && (
        <p className="border-t px-5 py-3 text-2xs text-muted-foreground">
          Solo puedes eliminar las evidencias que subiste tú.
        </p>
      )}
    </Card>
  );
}

// =====================================================================
//  Subida de evidencias
// =====================================================================

function UploadEvidence({ order, onDone }: OrderEvidenceSectionProps) {
  const [abierto, setAbierto] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [tipo, setTipo] = useState<EvidenceKind>('BEFORE');
  const [descripcion, setDescripcion] = useState('');
  const [visibleAlCliente, setVisibleAlCliente] = useState(false);
  const [subiendo, setSubiendo] = useState(false);

  const entradaArchivo = useRef<HTMLInputElement>(null);

  const guardar = async () => {
    if (!archivo) return;

    setSubiendo(true);

    try {
      // Dos pasos: primero el archivo al almacenamiento, después el
      // registro en la orden con la ruta devuelta.
      const subido = await uploadFile(archivo, 'evidencias', order.orderNumber);

      await ordersApi.addEvidence(order.id, {
        kind: tipo,
        fileUrl: subido.url,
        fileName: subido.originalName,
        mimeType: subido.mimeType,
        sizeBytes: subido.sizeBytes,
        caption: descripcion || undefined,
        isPublic: visibleAlCliente,
      });

      toast.success('Evidencia adjuntada');
      setArchivo(null);
      setDescripcion('');
      setVisibleAlCliente(false);
      setAbierto(false);
      onDone();
    } catch (error) {
      toast.error('No se pudo adjuntar la evidencia', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <>
      <Button size="sm" onClick={() => setAbierto(true)}>
        <Camera />
        Adjuntar evidencia
      </Button>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjuntar evidencia</DialogTitle>
            <DialogDescription>
              Fotos o documentos del estado del equipo y del trabajo realizado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* --- Archivo --- */}
            <div className="space-y-1.5">
              <Label required>Archivo</Label>

              <button
                type="button"
                onClick={() => entradaArchivo.current?.click()}
                className={cn(
                  'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 transition-colors',
                  archivo ? 'border-primary/50 bg-primary/5' : 'hover:border-primary/40',
                )}
              >
                <Upload className="size-5 text-muted-foreground" />

                {archivo ? (
                  <div className="text-center">
                    <p className="text-sm font-medium">{archivo.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(archivo.size)} · toca para cambiar
                    </p>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="text-sm font-medium">Elegir una foto o documento</p>
                    <p className="text-xs text-muted-foreground">
                      Imágenes, vídeos cortos o PDF
                    </p>
                  </div>
                )}
              </button>

              <input
                ref={entradaArchivo}
                type="file"
                accept="image/*,video/mp4,video/quicktime,application/pdf"
                className="hidden"
                onChange={(evento) => setArchivo(evento.target.files?.[0] ?? null)}
              />
            </div>

            {/* --- Momento --- */}
            <div className="space-y-1.5">
              <Label>¿A qué momento corresponde?</Label>

              <div className="grid grid-cols-2 gap-2">
                {GRUPOS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => setTipo(item.kind)}
                    className={cn(
                      'rounded-md border p-2.5 text-left transition-colors',
                      tipo === item.kind
                        ? 'border-primary bg-primary/5'
                        : 'hover:border-primary/40',
                    )}
                  >
                    <p className="text-sm font-medium">{item.label}</p>
                    <p className="text-2xs leading-tight text-muted-foreground">
                      {item.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="descripcion-evidencia">Descripción (opcional)</Label>
              <Input
                id="descripcion-evidencia"
                value={descripcion}
                onChange={(evento) => setDescripcion(evento.target.value)}
                placeholder="Qué se ve en la imagen"
              />
            </div>

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="visible-cliente">Mostrar al cliente</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Aparecerá en el enlace de seguimiento. Útil para demostrar el trabajo
                  hecho; evítalo en fotos internas del taller.
                </p>
              </div>

              <Switch
                id="visible-cliente"
                checked={visibleAlCliente}
                onCheckedChange={setVisibleAlCliente}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button disabled={!archivo} loading={subiendo} onClick={guardar}>
              Adjuntar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
