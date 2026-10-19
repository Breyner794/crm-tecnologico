import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { equipmentApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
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
import { Label, Separator } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ETIQUETAS_TIPO_EQUIPO } from '@/components/shared/status-badge';
import type { Equipment, EquipmentType } from '@/types';

interface EquipmentDialogProps {
  customerId: string;
  trigger: ReactNode;
  onSaved?: () => void;
  /**
   * Recibe el equipo recién creado. Lo usa el diálogo de enlace para
   * seleccionarlo automáticamente: quien acaba de registrar un equipo
   * en mitad de una orden es porque quiere enlazar ese mismo.
   */
  onCreated?: (equipo: Equipment) => void;
}

/** Campos de ficha técnica que se piden según el tipo de equipo. */
const CAMPOS_FICHA: Partial<Record<EquipmentType, string[]>> = {
  LAPTOP: ['cpu', 'ram', 'disco', 'so', 'pantalla'],
  DESKTOP: ['cpu', 'ram', 'disco', 'so', 'tarjeta de video'],
  ALL_IN_ONE: ['cpu', 'ram', 'disco', 'so'],
  SERVER: ['cpu', 'ram', 'discos', 'so', 'raid'],
  PRINTER: ['tecnología', 'conectividad', 'contador de páginas'],
  PHONE: ['almacenamiento', 'so', 'imei'],
  TABLET: ['almacenamiento', 'so'],
};

/**
 * Registro de un equipo del cliente.
 *
 * La ficha técnica es libre, pero se sugieren los campos habituales del
 * tipo elegido: tener la RAM y el disco anotados ahorra abrir el equipo
 * la próxima vez que entre al taller.
 */
export function EquipmentDialog({
  customerId,
  trigger,
  onSaved,
  onCreated,
}: EquipmentDialogProps) {
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);

  const [tipo, setTipo] = useState<EquipmentType>('LAPTOP');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [serie, setSerie] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [notas, setNotas] = useState('');
  const [ficha, setFicha] = useState<Record<string, string>>({});
  const [accesorios, setAccesorios] = useState<string[]>([]);
  const [nuevoAccesorio, setNuevoAccesorio] = useState('');

  const crear = useMutation({
    mutationFn: () =>
      equipmentApi.create({
        customerId,
        type: tipo,
        brand: marca.trim() || undefined,
        model: modelo.trim() || undefined,
        serialNumber: serie.trim() || undefined,
        internalTag: etiqueta.trim() || undefined,
        specs: Object.keys(ficha).length > 0 ? ficha : undefined,
        accessories: accesorios.length > 0 ? accesorios : undefined,
        notes: notas.trim() || undefined,
      }),
    onSuccess: (equipo) => {
      toast.success('Equipo registrado');
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.history(customerId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.equipment.all });
      reiniciar();
      setAbierto(false);
      onCreated?.(equipo);
      onSaved?.();
    },
  });

  const reiniciar = () => {
    setTipo('LAPTOP');
    setMarca('');
    setModelo('');
    setSerie('');
    setEtiqueta('');
    setNotas('');
    setFicha({});
    setAccesorios([]);
    setNuevoAccesorio('');
  };

  const agregarAccesorio = () => {
    const limpio = nuevoAccesorio.trim();
    if (!limpio || accesorios.includes(limpio)) return;

    setAccesorios((actuales) => [...actuales, limpio]);
    setNuevoAccesorio('');
  };

  const campos = CAMPOS_FICHA[tipo] ?? [];
  const puedeCrear = Boolean(marca.trim() || modelo.trim() || serie.trim());

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (!valor) reiniciar();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Registrar un equipo</DialogTitle>
          <DialogDescription>
            Con el equipo registrado, cada orden queda enlazada a él y se puede consultar
            todo su historial de reparaciones.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="tipo-equipo">Tipo</Label>
              <Select value={tipo} onValueChange={(valor) => setTipo(valor as EquipmentType)}>
                <SelectTrigger id="tipo-equipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ETIQUETAS_TIPO_EQUIPO).map(([valor, nombre]) => (
                    <SelectItem key={valor} value={valor}>
                      {nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="marca-equipo">Marca</Label>
              <Input
                id="marca-equipo"
                value={marca}
                onChange={(evento) => setMarca(evento.target.value)}
                placeholder="Lenovo, HP, Dell…"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="modelo-equipo">Modelo</Label>
              <Input
                id="modelo-equipo"
                value={modelo}
                onChange={(evento) => setModelo(evento.target.value)}
                placeholder="ThinkPad T480"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="serie-equipo">Número de serie</Label>
              <Input
                id="serie-equipo"
                value={serie}
                onChange={(evento) => setSerie(evento.target.value.toUpperCase())}
                className="font-mono"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Permite encontrar el equipo en el mostrador sin buscar al cliente.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="etiqueta-equipo">Etiqueta interna</Label>
              <Input
                id="etiqueta-equipo"
                value={etiqueta}
                onChange={(evento) => setEtiqueta(evento.target.value)}
                placeholder="La que se pega al equipo"
              />
            </div>
          </div>

          {/* --- Ficha técnica sugerida por tipo --- */}
          {campos.length > 0 && (
            <>
              <Separator />

              <div className="space-y-2">
                <Label>Ficha técnica</Label>

                <div className="grid gap-2 sm:grid-cols-2">
                  {campos.map((campo) => (
                    <div key={campo} className="space-y-1">
                      <Label
                        htmlFor={`ficha-${campo}`}
                        className="text-xs font-normal capitalize text-muted-foreground"
                      >
                        {campo}
                      </Label>
                      <Input
                        id={`ficha-${campo}`}
                        value={ficha[campo] ?? ''}
                        onChange={(evento) =>
                          setFicha((actual) => {
                            const siguiente = { ...actual };
                            if (evento.target.value) siguiente[campo] = evento.target.value;
                            else delete siguiente[campo];
                            return siguiente;
                          })
                        }
                        className="h-8 text-sm"
                      />
                    </div>
                  ))}
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Déjalo vacío si no lo sabes. Se puede completar en la primera revisión.
                </p>
              </div>
            </>
          )}

          {/* --- Accesorios habituales --- */}
          <div className="space-y-2">
            <Label>Accesorios que suele traer</Label>

            <div className="flex gap-2">
              <Input
                value={nuevoAccesorio}
                onChange={(evento) => setNuevoAccesorio(evento.target.value)}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter') {
                    evento.preventDefault();
                    agregarAccesorio();
                  }
                }}
                placeholder="cargador original, maletín…"
              />
              <Button
                type="button"
                variant="outline"
                onClick={agregarAccesorio}
                disabled={!nuevoAccesorio.trim()}
              >
                <Plus />
              </Button>
            </div>

            {accesorios.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {accesorios.map((accesorio) => (
                  <Badge key={accesorio} variant="muted" className="gap-1 pr-1">
                    {accesorio}
                    <button
                      type="button"
                      onClick={() =>
                        setAccesorios((actuales) =>
                          actuales.filter((item) => item !== accesorio),
                        )
                      }
                      className="rounded-sm transition-colors hover:text-destructive"
                      aria-label={`Quitar ${accesorio}`}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notas-equipo">Observaciones</Label>
            <Textarea
              id="notas-equipo"
              rows={2}
              value={notas}
              onChange={(evento) => setNotas(evento.target.value)}
              placeholder="Particularidades que conviene recordar de este equipo."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeCrear}
            loading={crear.isPending}
            onClick={() => crear.mutate()}
          >
            Registrar equipo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
