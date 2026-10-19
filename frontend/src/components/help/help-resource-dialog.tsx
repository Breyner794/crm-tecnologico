import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileUp, Link2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { helpApi } from '@/api';
import { uploadFile } from '@/lib/api-client';
import { cn, formatFileSize } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Separator, Switch } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { HelpCategory, HelpResource, HelpResourceKind } from '@/types';

interface HelpResourceDialogProps {
  trigger?: ReactNode;
  resource?: HelpResource;
  categories: HelpCategory[];
  onSaved: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Alta y edición de un recurso de documentación.
 *
 * Dos formas: un enlace externo (el portal de descargas del fabricante)
 * o un archivo subido al servidor (un manual que ya se tiene en PDF).
 * Las credenciales compartidas de portales se guardan cifradas, para no
 * tener contraseñas de proveedores en claro en la base de datos.
 */
export function HelpResourceDialog({
  trigger,
  resource,
  categories,
  onSaved,
  open,
  onOpenChange,
}: HelpResourceDialogProps) {
  const esEdicion = Boolean(resource);
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const abierto = open ?? abiertoInterno;
  const cambiarAbierto = onOpenChange ?? setAbiertoInterno;

  const [tipo, setTipo] = useState<HelpResourceKind>('LINK');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [url, setUrl] = useState('');
  const [categoria, setCategoria] = useState('');
  const [etiquetas, setEtiquetas] = useState<string[]>([]);
  const [nuevaEtiqueta, setNuevaEtiqueta] = useState('');
  const [fijado, setFijado] = useState(false);

  const [conCredenciales, setConCredenciales] = useState(false);
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [notaCredenciales, setNotaCredenciales] = useState('');

  const [archivo, setArchivo] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const entradaArchivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!abierto) return;

    if (resource) {
      setTipo(resource.kind);
      setTitulo(resource.title);
      setDescripcion(resource.description ?? '');
      setUrl(resource.url ?? '');
      setCategoria(resource.categoryId ?? resource.category?.id ?? '');
      setEtiquetas(resource.tags ?? []);
      setFijado(resource.isPinned);

      const tiene = Boolean(
        resource.sharedLogin?.username || resource.sharedLogin?.password,
      );
      setConCredenciales(tiene);
      setUsuario(resource.sharedLogin?.username ?? '');
      setClave(resource.sharedLogin?.password ?? '');
      setNotaCredenciales(resource.sharedLogin?.note ?? '');
    } else {
      setTipo('LINK');
      setTitulo('');
      setDescripcion('');
      setUrl('');
      setCategoria('');
      setEtiquetas([]);
      setFijado(false);
      setConCredenciales(false);
      setUsuario('');
      setClave('');
      setNotaCredenciales('');
      setArchivo(null);
    }
  }, [abierto, resource]);

  const agregarEtiqueta = () => {
    const limpia = nuevaEtiqueta.trim().toLowerCase();
    if (!limpia || etiquetas.includes(limpia)) return;

    setEtiquetas((actuales) => [...actuales, limpia]);
    setNuevaEtiqueta('');
  };

  const guardar = useMutation({
    mutationFn: async () => {
      const credenciales = conCredenciales
        ? {
            username: usuario.trim() || undefined,
            password: clave.trim() || undefined,
            note: notaCredenciales.trim() || undefined,
          }
        : undefined;

      const comun = {
        title: titulo.trim(),
        description: descripcion.trim() || undefined,
        categoryId: categoria || undefined,
        tags: etiquetas,
        sharedLogin: credenciales,
        isPinned: fijado,
      };

      if (esEdicion) {
        return helpApi.update(resource!.id, {
          ...comun,
          url: tipo === 'LINK' ? url.trim() : undefined,
        });
      }

      // Archivo nuevo: primero se sube, después se registra la ruta.
      if (tipo === 'FILE') {
        if (!archivo) throw new Error('Elige el archivo que quieres subir');

        setSubiendo(true);

        try {
          const subido = await uploadFile(archivo, 'documentacion');

          return helpApi.create({
            ...comun,
            kind: 'FILE',
            fileUrl: subido.url,
            fileName: subido.originalName,
            mimeType: subido.mimeType,
            sizeBytes: subido.sizeBytes,
          });
        } finally {
          setSubiendo(false);
        }
      }

      return helpApi.create({ ...comun, kind: 'LINK', url: url.trim() });
    },
    onSuccess: () => {
      toast.success(esEdicion ? 'Recurso actualizado' : 'Recurso agregado');
      cambiarAbierto(false);
      onSaved();
    },
    onError: (error) => {
      toast.error('No se pudo guardar el recurso', {
        description: error instanceof Error ? error.message : undefined,
      });
    },
  });

  const urlValida = /^https?:\/\/.+\..+/.test(url.trim());

  const puedeGuardar =
    titulo.trim().length >= 3 &&
    (tipo === 'LINK' ? urlValida : esEdicion || Boolean(archivo));

  return (
    <Dialog open={abierto} onOpenChange={cambiarAbierto}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {esEdicion ? 'Editar recurso' : 'Agregar a la documentación'}
          </DialogTitle>
          <DialogDescription>
            Guarda aquí lo que el equipo necesita a mano: portales de descarga,
            manuales de servicio y herramientas de diagnóstico.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* --- Tipo --- */}
          {!esEdicion && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipo('LINK')}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors',
                  tipo === 'LINK' ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                )}
              >
                <Link2 className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <div>
                  <p className="text-sm font-medium">Enlace externo</p>
                  <p className="text-2xs leading-tight text-muted-foreground">
                    Una página que se visita a menudo
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTipo('FILE')}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors',
                  tipo === 'FILE' ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                )}
              >
                <FileUp className="mt-0.5 size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                <div>
                  <p className="text-sm font-medium">Archivo</p>
                  <p className="text-2xs leading-tight text-muted-foreground">
                    Un manual o utilidad que ya tienes
                  </p>
                </div>
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="titulo-recurso" required>
              Título
            </Label>
            <Input
              id="titulo-recurso"
              value={titulo}
              onChange={(evento) => setTitulo(evento.target.value)}
              placeholder="Lenovo — Descarga de controladores por número de serie"
              autoFocus
            />
          </div>

          {tipo === 'LINK' ? (
            <div className="space-y-1.5">
              <Label htmlFor="url-recurso" required>
                Dirección web
              </Label>
              <Input
                id="url-recurso"
                value={url}
                onChange={(evento) => setUrl(evento.target.value)}
                placeholder="https://support.lenovo.com/"
                invalid={url.length > 0 && !urlValida}
              />
              {url.length > 0 && !urlValida && (
                <p className="text-xs text-destructive">
                  La dirección debe empezar por http:// o https://
                </p>
              )}
            </div>
          ) : (
            !esEdicion && (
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
                      <p className="text-sm font-medium">Elegir archivo</p>
                      <p className="text-xs text-muted-foreground">
                        PDF, ZIP, documentos e imágenes
                      </p>
                    </div>
                  )}
                </button>

                <input
                  ref={entradaArchivo}
                  type="file"
                  className="hidden"
                  onChange={(evento) => setArchivo(evento.target.files?.[0] ?? null)}
                />

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Los ejecutables no se aceptan por seguridad. Si necesitas compartir una
                  herramienta, súbela comprimida en .zip.
                </p>
              </div>
            )
          )}

          <div className="space-y-1.5">
            <Label htmlFor="descripcion-recurso">Para qué sirve</Label>
            <Textarea
              id="descripcion-recurso"
              rows={2}
              value={descripcion}
              onChange={(evento) => setDescripcion(evento.target.value)}
              placeholder="Cuándo usarlo y qué hay que tener a mano, por ejemplo el número de serie."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="categoria-recurso">Categoría</Label>
            <Select
              value={categoria || undefined}
              onValueChange={(valor) => setCategoria(valor)}
            >
              <SelectTrigger id="categoria-recurso">
                <SelectValue placeholder="Sin categoría" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* --- Etiquetas --- */}
          <div className="space-y-2">
            <Label>Etiquetas</Label>

            <div className="flex gap-2">
              <Input
                value={nuevaEtiqueta}
                onChange={(evento) => setNuevaEtiqueta(evento.target.value)}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter') {
                    evento.preventDefault();
                    agregarEtiqueta();
                  }
                }}
                placeholder="bios, lenovo, windows…"
              />
              <Button
                type="button"
                variant="outline"
                onClick={agregarEtiqueta}
                disabled={!nuevaEtiqueta.trim()}
              >
                Añadir
              </Button>
            </div>

            {etiquetas.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {etiquetas.map((etiqueta) => (
                  <Badge key={etiqueta} variant="muted" className="gap-1 pr-1">
                    {etiqueta}
                    <button
                      type="button"
                      onClick={() =>
                        setEtiquetas((actuales) => actuales.filter((e) => e !== etiqueta))
                      }
                      className="rounded-sm transition-colors hover:text-destructive"
                      aria-label={`Quitar ${etiqueta}`}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Las etiquetas facilitan encontrar el recurso cuando no se recuerda el título.
            </p>
          </div>

          <Separator />

          {/* --- Credenciales compartidas --- */}
          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="con-credenciales">Guardar credenciales del portal</Label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Para portales de fabricante con una cuenta compartida del taller. Se
                guardan cifradas y solo las ve el personal autenticado.
              </p>
            </div>

            <Switch
              id="con-credenciales"
              checked={conCredenciales}
              onCheckedChange={setConCredenciales}
            />
          </div>

          {conCredenciales && (
            <div className="space-y-3 rounded-md bg-muted/40 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="usuario-portal">Usuario</Label>
                  <Input
                    id="usuario-portal"
                    value={usuario}
                    onChange={(evento) => setUsuario(evento.target.value)}
                    autoComplete="off"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="clave-portal">Contraseña</Label>
                  <Input
                    id="clave-portal"
                    type="text"
                    value={clave}
                    onChange={(evento) => setClave(evento.target.value)}
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="nota-portal">Nota</Label>
                <Input
                  id="nota-portal"
                  value={notaCredenciales}
                  onChange={(evento) => setNotaCredenciales(evento.target.value)}
                  placeholder="Por ejemplo: la cuenta caduca cada 90 días"
                />
              </div>
            </div>
          )}

          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="fijar-recurso">Fijar arriba</Label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Aparecerá primero en el listado, antes que los más usados.
              </p>
            </div>

            <Switch id="fijar-recurso" checked={fijado} onCheckedChange={setFijado} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => cambiarAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeGuardar}
            loading={guardar.isPending || subiendo}
            onClick={() => guardar.mutate()}
          >
            {esEdicion ? 'Guardar cambios' : 'Agregar recurso'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
