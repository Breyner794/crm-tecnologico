import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { toast } from 'sonner';

import { inventoryApi } from '@/api';
import { cn, formatMoney, PASO_PRECIO } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input, MoneyInput, NumberInput, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import type { InventoryItem, StockMovementType } from '@/types';

interface StockMovementDialogProps {
  item: InventoryItem;
  trigger: ReactNode;
  onSaved: () => void;
}

/** Movimientos manuales. Los de venta y orden los generan esos módulos. */
const TIPOS: Array<{
  value: StockMovementType;
  label: string;
  hint: string;
  entrada: boolean;
}> = [
  {
    value: 'PURCHASE_IN',
    label: 'Entrada por compra',
    hint: 'Llegó mercancía del proveedor',
    entrada: true,
  },
  {
    value: 'RETURN_IN',
    label: 'Devolución del cliente',
    hint: 'El cliente regresó la pieza',
    entrada: true,
  },
  {
    value: 'ADJUST_IN',
    label: 'Ajuste positivo',
    hint: 'El conteo físico dio más de lo registrado',
    entrada: true,
  },
  {
    value: 'ADJUST_OUT',
    label: 'Ajuste negativo',
    hint: 'Merma, pérdida o rotura',
    entrada: false,
  },
  {
    value: 'WARRANTY_OUT',
    label: 'Reposición en garantía',
    hint: 'Se entregó una unidad para cubrir una garantía',
    entrada: false,
  },
  {
    value: 'TRANSFER_OUT',
    label: 'Traslado de salida',
    hint: 'Se envió a otra sede o bodega',
    entrada: false,
  },
];

/**
 * Registro de una entrada o salida de existencias.
 *
 * Cada movimiento queda en el kardex con su responsable y la existencia
 * resultante, así que el inventario siempre se puede reconstruir y
 * auditar. Una entrada por compra con costo distinto actualiza además el
 * costo de referencia del artículo.
 */
export function StockMovementDialog({
  item,
  trigger,
  onSaved,
}: StockMovementDialogProps) {
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState<StockMovementType>('PURCHASE_IN');
  const [cantidad, setCantidad] = useState('1');
  const [costo, setCosto] = useState('');
  const [referencia, setReferencia] = useState('');
  const [nota, setNota] = useState('');

  const registrar = useMutation({
    mutationFn: () =>
      inventoryApi.createMovement(item.id, {
        type: tipo,
        quantity: Number(cantidad),
        unitCost: costo ? Number(costo) : undefined,
        reference: referencia.trim() || undefined,
        note: nota.trim() || undefined,
      }),
    onSuccess: (movimiento) => {
      toast.success('Movimiento registrado', {
        description: `Existencia de ${item.name}: ${movimiento.balanceAfter}`,
      });
      reiniciar();
      setAbierto(false);
      onSaved();
    },
  });

  const reiniciar = () => {
    setTipo('PURCHASE_IN');
    setCantidad('1');
    setCosto('');
    setReferencia('');
    setNota('');
  };

  const seleccionado = TIPOS.find((opcion) => opcion.value === tipo)!;
  const unidades = Number(cantidad || 0);
  const saldoResultante = seleccionado.entrada
    ? item.stockQty + unidades
    : item.stockQty - unidades;

  const insuficiente = !seleccionado.entrada && saldoResultante < 0;
  const puedeRegistrar = unidades >= 1 && !insuficiente;

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (!valor) reiniciar();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Movimiento de existencias</DialogTitle>
          <DialogDescription>
            {item.name} ({item.sku}) · existencia actual:{' '}
            <span className="font-medium text-foreground">{item.stockQty}</span>{' '}
            {item.unit}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Tipo de movimiento</Label>

            <div className="grid gap-2 sm:grid-cols-2">
              {TIPOS.map((opcion) => (
                <button
                  key={opcion.value}
                  type="button"
                  onClick={() => setTipo(opcion.value)}
                  className={cn(
                    'flex items-start gap-2 rounded-md border p-2.5 text-left transition-colors',
                    tipo === opcion.value
                      ? 'border-primary bg-primary/5'
                      : 'hover:border-primary/40',
                  )}
                >
                  {opcion.entrada ? (
                    <ArrowUp className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ArrowDown className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                  )}

                  <div>
                    <p className="text-sm font-medium">{opcion.label}</p>
                    <p className="text-2xs leading-tight text-muted-foreground">
                      {opcion.hint}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cantidad-movimiento" required>
                Cantidad
              </Label>
              <NumberInput
                id="cantidad-movimiento"
                min="1"
                value={cantidad}
                onChange={(evento) => setCantidad(evento.target.value)}
                invalid={insuficiente}
                suffix="unidades"
              />
              {insuficiente && (
                <p className="text-xs text-destructive">
                  Solo hay {item.stockQty} {item.unit} en existencia.
                </p>
              )}
            </div>

            {/* El costo solo aplica a las entradas por compra. */}
            {tipo === 'PURCHASE_IN' && (
              <div className="space-y-1.5">
                <Label htmlFor="costo-movimiento">Costo unitario</Label>
                <MoneyInput
                  id="costo-movimiento"
                  step={PASO_PRECIO}
                  min="0"
                  value={costo}
                  onChange={(evento) => setCosto(evento.target.value)}
                  placeholder={String(item.costPrice ?? '')}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Si el proveedor cambió el precio, esto actualiza el costo de referencia
                  del artículo.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="referencia-movimiento">Referencia</Label>
            <Input
              id="referencia-movimiento"
              value={referencia}
              onChange={(evento) => setReferencia(evento.target.value)}
              placeholder="N.º de factura de compra, guía de transporte"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nota-movimiento">Nota</Label>
            <Textarea
              id="nota-movimiento"
              rows={2}
              value={nota}
              onChange={(evento) => setNota(evento.target.value)}
              placeholder="Por ejemplo: dos unidades llegaron con la caja abierta."
            />
          </div>

          {/* Existencia resultante: confirma el efecto antes de guardar. */}
          {unidades > 0 && !insuficiente && (
            <div className="flex items-center justify-between rounded-md bg-muted/60 px-3 py-2.5 text-sm">
              <span className="text-muted-foreground">Existencia resultante</span>
              <span className="font-mono font-semibold tabular-nums">
                {item.stockQty} → {saldoResultante} {item.unit}
              </span>
            </div>
          )}

          {tipo === 'PURCHASE_IN' && costo && unidades > 0 && (
            <div className="flex items-center justify-between px-3 text-xs text-muted-foreground">
              <span>Valor de la entrada</span>
              <span className="font-mono tabular-nums">
                {formatMoney(Number(costo) * unidades, item.currency)}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeRegistrar}
            loading={registrar.isPending}
            onClick={() => registrar.mutate()}
          >
            Registrar movimiento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
