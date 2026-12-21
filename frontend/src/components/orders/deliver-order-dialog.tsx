import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PackageCheck } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { cn, formatMoney } from '@/lib/utils';
import { MIN_CARACTERES_ENTREGA_GARANTIA, contarCaracteres } from '@/lib/garantia';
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
import { Input, Textarea } from '@/components/ui/input';
import { Label, Switch } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ETIQUETAS_FORMA_PAGO } from '@/components/shared/status-badge';
import type { PaymentMethod, ServiceOrder } from '@/types';

interface DeliverOrderDialogProps {
  order: ServiceOrder;
  onDone: () => void;
}

/**
 * Entrega del equipo.
 *
 * Pide el nombre de quien retira porque es el dato que después resuelve
 * las discusiones sobre quién se llevó el equipo. También cierra el
 * cobro, que es cuando el dinero entra de verdad.
 */
export function DeliverOrderDialog({ order, onDone }: DeliverOrderDialogProps) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState(order.customer?.fullName ?? '');
  const [pagado, setPagado] = useState(order.activeWarrantyCaseId ? true : order.isPaid);
  const [formaPago, setFormaPago] = useState<PaymentMethod | ''>(
    order.paymentMethod ?? '',
  );
  const [nota, setNota] = useState('');

  // En una garantía el cobro original ya se hizo: solo se cobra el
  // excedente, si lo hay, y la observación pasa a ser obligatoria.
  const garantia = order.warrantyCases?.find((c) => c.id === order.activeWarrantyCaseId);
  const excedente = garantia?.surchargeTotal ?? 0;
  const hayCobro = !garantia || excedente > 0;
  const caracteresNota = contarCaracteres(nota);
  const notaValida = !garantia || caracteresNota >= MIN_CARACTERES_ENTREGA_GARANTIA;

  const entregar = useMutation({
    mutationFn: () =>
      ordersApi.deliver(order.id, {
        deliveredToName: nombre.trim(),
        isPaid: hayCobro ? pagado : undefined,
        paymentMethod: hayCobro && pagado ? formaPago || undefined : undefined,
        note: nota.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(`Orden ${order.orderNumber} entregada`, {
        description: 'Ya puedes imprimir el documento para el cliente.',
      });
      setAbierto(false);
      onDone();
    },
  });

  const nombreValido = nombre.trim().length >= 3;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button size="sm">
          <PackageCheck />
          Entregar
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {garantia
              ? `Entregar la garantía #${garantia.sequence}`
              : 'Entregar el equipo'}
          </DialogTitle>
          <DialogDescription>
            {!garantia ? (
              <>
                Al entregar, la orden queda cerrada. El total a cobrar es{' '}
                <span className="font-medium text-foreground">
                  {formatMoney(order.totalCost, order.currency)}
                </span>
                .
              </>
            ) : excedente > 0 ? (
              <>
                El servicio original ya se cobró. En esta garantía solo queda el excedente
                de{' '}
                <span className="font-medium text-foreground">
                  {formatMoney(excedente, order.currency)}
                </span>
                .
              </>
            ) : (
              'El servicio original ya se cobró y esta garantía no tiene cargos para el cliente.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="retira" required>
              Nombre de quien retira el equipo
            </Label>
            <Input
              id="retira"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              placeholder="Nombre completo"
              invalid={nombre.length > 0 && !nombreValido}
            />
            <p className="text-xs text-muted-foreground">
              Queda impreso en el documento de entrega. Si no es el titular, escribe el
              nombre de la persona que se lo lleva.
            </p>
          </div>

          {hayCobro && (
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="pagado">
                  {garantia ? 'El cliente pagó el excedente' : 'El cliente pagó'}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {pagado
                    ? 'Se registra como cobrada.'
                    : 'Queda pendiente de cobro en el reporte.'}
                </p>
              </div>

              <Switch id="pagado" checked={pagado} onCheckedChange={setPagado} />
            </div>
          )}

          {hayCobro && pagado && (
            <div className="space-y-1.5">
              <Label htmlFor="forma-pago">Forma de pago</Label>
              <Select
                value={formaPago || undefined}
                onValueChange={(valor) => setFormaPago(valor as PaymentMethod)}
              >
                <SelectTrigger id="forma-pago">
                  <SelectValue placeholder="Elige la forma de pago" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ETIQUETAS_FORMA_PAGO).map(([valor, etiqueta]) => (
                    <SelectItem key={valor} value={valor}>
                      {etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="nota-entrega" required={!!garantia}>
              {garantia
                ? 'Observación de la entrega de la garantía'
                : 'Observación de la entrega (opcional)'}
            </Label>
            <Textarea
              id="nota-entrega"
              rows={garantia ? 3 : 2}
              value={nota}
              onChange={(evento) => setNota(evento.target.value)}
              invalid={!!garantia && nota.length > 0 && !notaValida}
              placeholder={
                garantia
                  ? excedente > 0
                    ? 'Por ejemplo: pagó el excedente de la RAM en efectivo; se probó el equipo con el cliente.'
                    : 'Por ejemplo: se cambió la pieza sin costo; el cliente revisó el equipo y quedó conforme.'
                  : 'Por ejemplo: se entregó sin el maletín, el cliente lo recogerá después.'
              }
            />
            {garantia && (
              <p
                className={cn(
                  'text-xs text-muted-foreground',
                  nota.length > 0 && !notaValida && 'text-destructive',
                )}
              >
                Obligatoria: el primer cobro ya se hizo, así que aquí queda si se pagó un
                excedente y cómo se resolvió la garantía.
                {!notaValida &&
                  ` Faltan ${MIN_CARACTERES_ENTREGA_GARANTIA - caracteresNota} caracteres.`}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!nombreValido || !notaValida}
            loading={entregar.isPending}
            onClick={() => entregar.mutate()}
          >
            Confirmar la entrega
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
