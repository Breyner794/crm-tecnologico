import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image as ImageIcon, Trash2, Upload, Wrench } from 'lucide-react';
import { toast } from 'sonner';

import { settingsApi } from '@/api';
import type { LogoSlot } from '@/types';
import { queryKeys } from '@/lib/query-client';
import { useBranding } from '@/hooks/use-branding';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/** Lo que el servidor acepta en la carpeta de la marca. */
const TIPOS_ACEPTADOS = 'image/png,image/webp,image/jpeg,image/x-icon,.ico';

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Logotipos del taller.
 *
 * Son dos imágenes distintas a propósito: el logotipo de la barra
 * lateral se ve a 32 px de alto y puede ser horizontal con el nombre
 * dentro, mientras que el icono de la pestaña se ve a 16 px y solo
 * funciona si es un símbolo cuadrado y sin texto.
 *
 * No se acepta SVG: estos archivos se sirven sin sesión para que el
 * navegador pueda pedirlos, y un SVG es código que el navegador
 * ejecuta.
 */
export function BrandingCard() {
  const { logoSidebar, favicon } = useBranding();

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="size-4" />
          Logotipos
        </CardTitle>
        <p className="text-xs leading-relaxed text-muted-foreground">
          El cambio se aplica en cuanto se sube la imagen, para todo el personal. Formatos
          admitidos: PNG, WEBP, JPG e ICO, hasta 2 MB.
        </p>
      </CardHeader>

      <CardContent className="space-y-3">
        <RanuraLogo
          slot="sidebar"
          titulo="Logotipo del menú lateral"
          descripcion="Se muestra arriba del menú y en la pantalla de acceso. Se dibuja a 32 px de alto: un recorte horizontal con fondo transparente es lo que mejor queda."
          url={logoSidebar}
        />

        <RanuraLogo
          slot="favicon"
          titulo="Icono de la pestaña (favicon)"
          descripcion="El icono pequeño de la pestaña del navegador y de los accesos directos. Debe ser cuadrado y sin texto: a 16 px no se lee nada."
          url={favicon}
          cuadrado
        />
      </CardContent>
    </Card>
  );
}

function RanuraLogo({
  slot,
  titulo,
  descripcion,
  url,
  cuadrado = false,
}: {
  slot: LogoSlot;
  titulo: string;
  descripcion: string;
  url?: string;
  cuadrado?: boolean;
}) {
  const queryClient = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();

  const refrescar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.branding });
    void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
  };

  const subir = useMutation({
    mutationFn: (file: File) => settingsApi.setLogo(slot, file),
    onSuccess: () => {
      toast.success('Logotipo actualizado');
      refrescar();
    },
  });

  const quitar = useMutation({
    mutationFn: () => settingsApi.clearLogo(slot),
    onSuccess: () => {
      toast.success('Se volvió al icono por defecto');
      refrescar();
    },
  });

  const elegir = (file?: File) => {
    setError(undefined);
    if (!file) return;

    // Se comprueba aquí además del servidor para no gastar la subida de
    // una foto de 8 MB que va a acabar rechazada.
    if (file.size > MAX_BYTES) {
      setError('La imagen pesa más de 2 MB. Redúcela antes de subirla.');
      return;
    }

    subir.mutate(file);
  };

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-start">
      {/* Vista previa sobre cuadrícula: así se nota si el fondo es
          transparente o blanco, que es el fallo más habitual. */}
      <div
        className={
          'flex shrink-0 items-center justify-center rounded-md border bg-muted/40 ' +
          (cuadrado ? 'size-16' : 'h-16 w-28')
        }
      >
        {url ? (
          <img
            src={url}
            alt={titulo}
            className="max-h-12 max-w-[6.5rem] object-contain"
          />
        ) : (
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary">
            <Wrench className="size-4 text-primary-foreground" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{descripcion}</p>

        {error && <p className="text-xs text-destructive">{error}</p>}

        {!url && (
          <p className="text-2xs text-muted-foreground">
            Sin imagen propia: se usa el icono que trae la aplicación.
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            ref={entrada}
            type="file"
            accept={TIPOS_ACEPTADOS}
            className="hidden"
            onChange={(evento) => {
              elegir(evento.target.files?.[0]);
              // Se limpia para poder volver a elegir el mismo archivo
              // después de corregirlo.
              evento.target.value = '';
            }}
          />

          <Button
            variant="outline"
            size="sm"
            loading={subir.isPending}
            onClick={() => entrada.current?.click()}
          >
            <Upload />
            {url ? 'Cambiar' : 'Subir imagen'}
          </Button>

          {url && (
            <Button
              variant="ghost"
              size="sm"
              loading={quitar.isPending}
              onClick={() => quitar.mutate()}
            >
              <Trash2 />
              Quitar
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
