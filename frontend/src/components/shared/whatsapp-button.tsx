import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';

import { publicApi } from '@/api';
import { cn } from '@/lib/utils';
import {
  abrirWhatsApp,
  esNumeroWhatsAppProbable,
  NOMBRE_TALLER_POR_DEFECTO,
  type DatosTaller,
} from '@/lib/whatsapp';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/primitives';

/**
 * Envío manual de seguimiento por WhatsApp.
 *
 * El mensaje se muestra antes de abrir el chat porque quien atiende casi
 * siempre quiere ajustar una palabra, y corregirlo dentro de WhatsApp es
 * incómodo. Lo que se envía es responsabilidad de la persona: aquí sólo
 * se deja el texto listo.
 */

/** Datos públicos del taller, para firmar los mensajes. */
export function useDatosTaller(): DatosTaller {
  // `/publico/info` no exige sesión y ya expone lo que necesitamos, así
  // que sirve igual al técnico que al administrador —la configuración
  // completa es sólo para administradores—.
  const { data } = useQuery({
    queryKey: ['public', 'info'],
    queryFn: publicApi.info,
    staleTime: 10 * 60_000,
  });

  const diasRetiro = data?.settings?.['documentos.diasRetiroEquipo'];

  return {
    nombre: data?.companyName || NOMBRE_TALLER_POR_DEFECTO,
    telefono: data?.phone || null,
    direccion: data?.address || null,
    diasRetiro: typeof diasRetiro === 'number' ? diasRetiro : null,
  };
}

interface WhatsAppButtonProps {
  telefono?: string | null;
  /** Mensaje ya redactado con las plantillas de `@/lib/whatsapp`. */
  mensaje: string;
  label?: string;
  /** Título del diálogo de revisión. */
  titulo?: string;
  descripcion?: string;
  variant?: 'default' | 'outline' | 'ghost' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm';
  className?: string;
  /** Sólo el icono: para los botones de una fila de tabla. */
  soloIcono?: boolean;
  /** Pinta el botón con el verde de WhatsApp. Para la acción destacada. */
  destacado?: boolean;
  children?: ReactNode;
}

export function WhatsAppButton({
  telefono,
  mensaje,
  label = 'Enviar por WhatsApp',
  titulo = 'Revisar el mensaje antes de enviarlo',
  descripcion = 'Se abrirá WhatsApp con el texto ya escrito. El envío lo confirmas allí.',
  variant = 'outline',
  size = 'sm',
  className,
  soloIcono = false,
  destacado = false,
  children,
}: WhatsAppButtonProps) {
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState(mensaje);
  const [copiado, setCopiado] = useState(false);

  // Si cambia el estado de la orden mientras la pantalla está abierta, la
  // plantilla cambia: conviene partir del texto nuevo.
  useEffect(() => {
    if (!abierto) setBorrador(mensaje);
  }, [mensaje, abierto]);

  const utilizable = esNumeroWhatsAppProbable(telefono);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(borrador);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
      toast.success('Mensaje copiado');
    } catch {
      toast.info('Copia el mensaje manualmente', { description: borrador });
    }
  };

  const enviar = () => {
    if (!abrirWhatsApp(telefono, borrador)) {
      toast.error('El teléfono del cliente no sirve para abrir WhatsApp');
      return;
    }
    setAbierto(false);
  };

  const boton = (
    <Button
      variant={variant}
      size={soloIcono ? (size === 'sm' ? 'icon-sm' : 'icon') : size}
      className={cn(
        destacado &&
          utilizable &&
          'bg-emerald-600 text-white shadow-sm hover:bg-emerald-600/90 dark:bg-emerald-600 dark:hover:bg-emerald-500',
        className,
      )}
      disabled={!utilizable}
      onClick={() => setAbierto(true)}
      aria-label={soloIcono ? label : undefined}
    >
      <MessageCircle />
      {!soloIcono && (children ?? label)}
    </Button>
  );

  return (
    <>
      <Tooltip>
        {/* El botón deshabilitado no emite eventos: el envoltorio permite
            que el motivo siga siendo visible al pasar el cursor. */}
        <TooltipTrigger asChild>
          <span className={cn('inline-flex', !utilizable && 'cursor-not-allowed')}>
            {boton}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {utilizable
            ? 'Abre WhatsApp con el mensaje ya escrito'
            : telefono
              ? 'El teléfono registrado no parece un número de WhatsApp válido'
              : 'El cliente no tiene teléfono registrado'}
        </TooltipContent>
      </Tooltip>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>{descripcion}</DialogDescription>
          </DialogHeader>

          <Textarea
            rows={12}
            value={borrador}
            onChange={(evento) => setBorrador(evento.target.value)}
            className="text-sm leading-relaxed"
            aria-label="Mensaje para el cliente"
          />

          <DialogFooter>
            <Button variant="outline" onClick={() => void copiar()}>
              {copiado ? <Check /> : <Copy />}
              {copiado ? 'Copiado' : 'Copiar'}
            </Button>
            <Button
              className="bg-emerald-600 text-white hover:bg-emerald-600/90"
              disabled={!borrador.trim()}
              onClick={enviar}
            >
              <ExternalLink />
              Abrir WhatsApp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
