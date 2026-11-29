import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eye, Save } from 'lucide-react';
import { toast } from 'sonner';

import { templatesApi } from '@/api';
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
import { MarkerPalette } from './marker-palette';
import {
  ETIQUETAS_CANAL,
  ETIQUETAS_TIPO_PLANTILLA,
} from './template-labels';
import type {
  DocumentTemplate,
  TemplateChannel,
  TemplateKind,
  TemplatePreview,
} from '@/types';

interface TemplateDialogProps {
  trigger?: ReactNode;
  /** Sin plantilla, el diálogo crea una nueva. */
  template?: DocumentTemplate;
  onSaved: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Campos en los que se puede insertar un marcador. */
type Campo = 'subject' | 'body' | 'footerNote';

/**
 * Alta y edición de una plantilla.
 *
 * La clave, el canal y el tipo no se editan después de crear: el código
 * pide las plantillas por su clave y el tipo determina qué marcadores
 * tienen datos reales detrás.
 */
export function TemplateDialog({
  trigger,
  template,
  onSaved,
  open,
  onOpenChange,
}: TemplateDialogProps) {
  const esEdicion = Boolean(template);
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const abierto = open ?? abiertoInterno;
  const cambiarAbierto = onOpenChange ?? setAbiertoInterno;

  const [clave, setClave] = useState('');
  const [nombre, setNombre] = useState('');
  const [canal, setCanal] = useState<TemplateChannel>('EMAIL');
  const [tipo, setTipo] = useState<TemplateKind>('ORDER_PROGRESS');
  const [asunto, setAsunto] = useState('');
  const [cuerpo, setCuerpo] = useState('');
  const [pie, setPie] = useState('');
  const [activa, setActiva] = useState(true);

  const [ultimoCampo, setUltimoCampo] = useState<Campo>('body');
  const [vistaPrevia, setVistaPrevia] = useState<TemplatePreview | null>(null);

  const refAsunto = useRef<HTMLInputElement>(null);
  const refCuerpo = useRef<HTMLTextAreaElement>(null);
  const refPie = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!abierto) return;

    setClave(template?.key ?? '');
    setNombre(template?.name ?? '');
    setCanal(template?.channel ?? 'EMAIL');
    setTipo(template?.kind ?? 'ORDER_PROGRESS');
    setAsunto(template?.subject ?? '');
    setCuerpo(template?.body ?? '');
    setPie(template?.footerNote ?? '');
    setActiva(template?.isActive ?? true);
    setUltimoCampo('body');
    setVistaPrevia(null);
  }, [abierto, template]);

  const guardar = useMutation({
    mutationFn: () => {
      const comun = {
        name: nombre,
        subject: canal === 'EMAIL' ? asunto || undefined : undefined,
        body: cuerpo,
        footerNote: pie || undefined,
        isActive: activa,
      };

      return template
        ? templatesApi.update(template.key, comun)
        : templatesApi.create({ ...comun, key: clave, channel: canal, kind: tipo });
    },
    onSuccess: () => {
      toast.success(esEdicion ? 'Plantilla guardada' : 'Plantilla creada');
      cambiarAbierto(false);
      onSaved();
    },
  });

  const previsualizar = useMutation({
    mutationFn: () => templatesApi.preview(template?.key ?? clave),
    onSuccess: (resultado) => setVistaPrevia(resultado),
  });

  /** Inserta el marcador donde esté el cursor del último campo usado. */
  const insertarMarcador = (marcador: string) => {
    const texto = `{{${marcador}}}`;
    const campo =
      ultimoCampo === 'subject'
        ? refAsunto.current
        : ultimoCampo === 'footerNote'
          ? refPie.current
          : refCuerpo.current;

    const aplicar = (valor: string) => {
      if (ultimoCampo === 'subject') setAsunto(valor);
      else if (ultimoCampo === 'footerNote') setPie(valor);
      else setCuerpo(valor);
    };

    if (!campo) {
      setCuerpo((actual) => actual + texto);
      return;
    }

    const inicio = campo.selectionStart ?? campo.value.length;
    const fin = campo.selectionEnd ?? inicio;
    const posicion = inicio + texto.length;

    aplicar(campo.value.slice(0, inicio) + texto + campo.value.slice(fin));

    // El cursor se recoloca tras el repintado: si no, queda al final y
    // el siguiente marcador aterriza en otro sitio.
    requestAnimationFrame(() => {
      campo.focus();
      campo.setSelectionRange(posicion, posicion);
    });
  };

  const claveValida = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(clave);
  const claveInvalida = !esEdicion && clave.length > 0 && !claveValida;

  const puedeGuardar =
    nombre.trim().length >= 3 &&
    cuerpo.trim().length >= 10 &&
    (esEdicion || claveValida);

  return (
    <Dialog open={abierto} onOpenChange={cambiarAbierto}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {esEdicion ? template?.name : 'Nueva plantilla'}
          </DialogTitle>
          <DialogDescription>
            {esEdicion
              ? 'Los marcadores se sustituyen por los datos reales al imprimir o enviar.'
              : 'Define la clave con la que el sistema pedirá esta plantilla.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* --- Identificación --- */}
          {esEdicion ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="muted" className="font-mono">
                {template?.key}
              </Badge>
              <Badge variant="info">{ETIQUETAS_CANAL[canal]}</Badge>
              <Badge variant="secondary">{ETIQUETAS_TIPO_PLANTILLA[tipo]}</Badge>
              {template?.isDefault && <Badge variant="purple">De fábrica</Badge>}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="plantilla-clave" required>
                  Clave
                </Label>
                <Input
                  id="plantilla-clave"
                  value={clave}
                  placeholder="correo.recordatorio"
                  onChange={(evento) => setClave(evento.target.value.toLowerCase())}
                  invalid={claveInvalida}
                />
                <p className="text-2xs text-muted-foreground">
                  Minúsculas, números y puntos. No se puede cambiar después.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label>Canal</Label>
                <Select
                  value={canal}
                  onValueChange={(valor) => setCanal(valor as TemplateChannel)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ETIQUETAS_CANAL).map(([valor, etiqueta]) => (
                      <SelectItem key={valor} value={valor}>
                        {etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select value={tipo} onValueChange={(valor) => setTipo(valor as TemplateKind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ETIQUETAS_TIPO_PLANTILLA).map(([valor, etiqueta]) => (
                      <SelectItem key={valor} value={valor}>
                        {etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* --- Nombre --- */}
          <div className="space-y-1.5">
            <Label htmlFor="plantilla-nombre" required>
              Nombre
            </Label>
            <Input
              id="plantilla-nombre"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
            />
          </div>

          {/* --- Asunto: solo correo --- */}
          {canal === 'EMAIL' && (
            <div className="space-y-1.5">
              <Label htmlFor="plantilla-asunto">Asunto del correo</Label>
              <Input
                id="plantilla-asunto"
                ref={refAsunto}
                value={asunto}
                onFocus={() => setUltimoCampo('subject')}
                onChange={(evento) => setAsunto(evento.target.value)}
              />
            </div>
          )}

          {/* --- Cuerpo --- */}
          <div className="space-y-1.5">
            <Label htmlFor="plantilla-cuerpo" required>
              Cuerpo
            </Label>
            <Textarea
              id="plantilla-cuerpo"
              ref={refCuerpo}
              rows={8}
              value={cuerpo}
              onFocus={() => setUltimoCampo('body')}
              onChange={(evento) => setCuerpo(evento.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {/* --- Pie --- */}
          <div className="space-y-1.5">
            <Label htmlFor="plantilla-pie">Pie o nota de cierre</Label>
            <Textarea
              id="plantilla-pie"
              ref={refPie}
              rows={3}
              value={pie}
              onFocus={() => setUltimoCampo('footerNote')}
              onChange={(evento) => setPie(evento.target.value)}
              className="font-mono text-xs"
            />
          </div>

          <Separator />

          {/* --- Marcadores --- */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Marcadores disponibles</p>
            <p className="text-2xs text-muted-foreground">
              Se insertan en el último campo en el que escribiste.
            </p>
            <MarkerPalette kind={tipo} onInsert={insertarMarcador} />
          </div>

          <Separator />

          {/* --- Estado --- */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <Label htmlFor="plantilla-activa">Plantilla activa</Label>
              <p className="text-2xs leading-relaxed text-muted-foreground">
                Si la desactivas, los documentos y los correos vuelven a su texto
                original.
              </p>
            </div>

            <Switch id="plantilla-activa" checked={activa} onCheckedChange={setActiva} />
          </div>

          {/* --- Vista previa --- */}
          {esEdicion && (
            <div className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Vista previa con datos de ejemplo</p>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={previsualizar.isPending}
                  onClick={() => previsualizar.mutate()}
                >
                  <Eye />
                  Generar
                </Button>
              </div>

              {vistaPrevia && (
                <div className="space-y-2">
                  {vistaPrevia.subject && (
                    <p className="text-sm font-medium">{vistaPrevia.subject}</p>
                  )}

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {vistaPrevia.body}
                  </p>

                  {vistaPrevia.footerNote && (
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                      {vistaPrevia.footerNote}
                    </p>
                  )}

                  {vistaPrevia.missingMarkers.length > 0 && (
                    <p className="text-2xs text-amber-700 dark:text-amber-400">
                      Sin dato de ejemplo: {vistaPrevia.missingMarkers.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {!vistaPrevia && (
                <p className="text-2xs text-muted-foreground">
                  Muestra cómo queda el texto ya guardado, con los marcadores
                  sustituidos.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => cambiarAbierto(false)}>
            Cancelar
          </Button>

          <Button
            loading={guardar.isPending}
            disabled={!puedeGuardar}
            onClick={() => guardar.mutate()}
          >
            <Save />
            {esEdicion ? 'Guardar' : 'Crear plantilla'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
