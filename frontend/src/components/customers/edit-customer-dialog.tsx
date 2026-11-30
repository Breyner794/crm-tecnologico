import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { toast } from 'sonner';

import { customersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { cn } from '@/lib/utils';
import { esNumeroWhatsAppProbable } from '@/lib/whatsapp';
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
import { Label } from '@/components/ui/primitives';
import { ETIQUETAS_NIVEL_PRECIO } from '@/components/shared/status-badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Customer, CustomerType, PriceTier } from '@/types';

interface EditCustomerDialogProps {
  customer: Customer;
  trigger: ReactNode;
  onUpdated?: (cliente: Customer) => void;
}

/**
 * Corrección de los datos de un cliente ya registrado.
 *
 * El alta rápida pide lo mínimo, así que casi siempre queda algo por
 * completar o mal escrito: aquí se arregla sin tener que volver a
 * crearlo.
 */
export function EditCustomerDialog({
  customer,
  trigger,
  onUpdated,
}: EditCustomerDialogProps) {
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);

  const [nombre, setNombre] = useState(customer.fullName);
  const [tipo, setTipo] = useState<CustomerType>(customer.type);
  const [nivelPrecio, setNivelPrecio] = useState<PriceTier>(customer.defaultPriceTier);
  const [telefono, setTelefono] = useState(customer.phone);
  const [telefonoAlterno, setTelefonoAlterno] = useState(customer.altPhone ?? '');
  const [documento, setDocumento] = useState(customer.documentId ?? '');
  const [correo, setCorreo] = useState(customer.email ?? '');
  const [razonSocial, setRazonSocial] = useState(customer.companyName ?? '');
  const [direccion, setDireccion] = useState(customer.address ?? '');
  const [ciudad, setCiudad] = useState(customer.city ?? '');
  const [departamento, setDepartamento] = useState(customer.state ?? '');
  const [pais, setPais] = useState(customer.country ?? '');
  const [notas, setNotas] = useState(customer.notes ?? '');

  // Al reabrir el formulario se parte de lo que hay guardado, no de lo
  // que se escribió y se descartó la vez anterior.
  useEffect(() => {
    if (!abierto) return;

    setNombre(customer.fullName);
    setTipo(customer.type);
    setNivelPrecio(customer.defaultPriceTier);
    setTelefono(customer.phone);
    setTelefonoAlterno(customer.altPhone ?? '');
    setDocumento(customer.documentId ?? '');
    setCorreo(customer.email ?? '');
    setRazonSocial(customer.companyName ?? '');
    setDireccion(customer.address ?? '');
    setCiudad(customer.city ?? '');
    setDepartamento(customer.state ?? '');
    setPais(customer.country ?? '');
    setNotas(customer.notes ?? '');
  }, [abierto, customer]);

  const guardar = useMutation({
    mutationFn: () =>
      customersApi.update(customer.id, {
        fullName: nombre.trim(),
        type: tipo,
        defaultPriceTier: nivelPrecio,
        phone: telefono.trim(),
        // Se envía la cadena vacía a propósito: es la forma de borrar un
        // dato opcional que ya estaba guardado.
        altPhone: telefonoAlterno.trim(),
        documentId: documento.trim(),
        email: correo.trim() || undefined,
        companyName: razonSocial.trim(),
        address: direccion.trim(),
        city: ciudad.trim(),
        state: departamento.trim(),
        country: pais.trim(),
        notes: notas.trim(),
      }),
    onSuccess: (cliente) => {
      toast.success('Datos del cliente actualizados');

      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      onUpdated?.(cliente);
      setAbierto(false);
    },
  });

  const esEmpresa = tipo === 'BUSINESS' || tipo === 'DISTRIBUTOR';
  const sirveParaWhatsApp = esNumeroWhatsAppProbable(telefono);
  const puedeGuardar = nombre.trim().length >= 3 && telefono.trim().length >= 6;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Editar el cliente</DialogTitle>
          <DialogDescription>
            {customer.code} · los cambios quedan registrados en la auditoría.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="editar-tipo">Tipo de cliente</Label>
              <Select
                value={tipo}
                onValueChange={(valor) => setTipo(valor as CustomerType)}
              >
                <SelectTrigger id="editar-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INDIVIDUAL">Persona</SelectItem>
                  <SelectItem value="BUSINESS">Empresa</SelectItem>
                  <SelectItem value="DISTRIBUTOR">Distribuidor</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-nivel-precio">Nivel de precio por defecto</Label>
              <Select
                value={nivelPrecio}
                onValueChange={(valor) => setNivelPrecio(valor as PriceTier)}
              >
                <SelectTrigger id="editar-nivel-precio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ETIQUETAS_NIVEL_PRECIO).map(([valor, etiqueta]) => (
                    <SelectItem key={valor} value={valor}>
                      {etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Es la lista que se sugiere al facturarle.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="editar-nombre" required>
              {esEmpresa ? 'Persona de contacto' : 'Nombre completo'}
            </Label>
            <Input
              id="editar-nombre"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
            />
          </div>

          {esEmpresa && (
            <div className="space-y-1.5">
              <Label htmlFor="editar-razon-social">Razón social</Label>
              <Input
                id="editar-razon-social"
                value={razonSocial}
                onChange={(evento) => setRazonSocial(evento.target.value)}
                placeholder="Nombre legal de la empresa"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="editar-telefono" required>
                Teléfono
              </Label>
              <Input
                id="editar-telefono"
                value={telefono}
                onChange={(evento) => setTelefono(evento.target.value)}
                placeholder="+57 300 000 0000"
                aria-describedby="editar-telefono-whatsapp"
              />
              <p
                id="editar-telefono-whatsapp"
                className={cn(
                  'flex items-start gap-1.5 text-xs leading-relaxed',
                  sirveParaWhatsApp
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-muted-foreground',
                )}
              >
                <MessageCircle className="mt-0.5 size-3.5 shrink-0" />
                {sirveParaWhatsApp
                  ? 'A este número se le podrá enviar el seguimiento por WhatsApp.'
                  : 'Si es un celular, a este número se le podrá enviar el seguimiento por WhatsApp.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-telefono-alterno">Teléfono alterno</Label>
              <Input
                id="editar-telefono-alterno"
                value={telefonoAlterno}
                onChange={(evento) => setTelefonoAlterno(evento.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="editar-documento">
                {esEmpresa ? 'NIT / RUC' : 'Documento de identidad'}
              </Label>
              <Input
                id="editar-documento"
                value={documento}
                onChange={(evento) => setDocumento(evento.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-correo">Correo electrónico</Label>
              <Input
                id="editar-correo"
                type="email"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="editar-direccion">Dirección</Label>
            <Input
              id="editar-direccion"
              value={direccion}
              onChange={(evento) => setDireccion(evento.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="editar-ciudad">Ciudad</Label>
              <Input
                id="editar-ciudad"
                value={ciudad}
                onChange={(evento) => setCiudad(evento.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-departamento">Departamento</Label>
              <Input
                id="editar-departamento"
                value={departamento}
                onChange={(evento) => setDepartamento(evento.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-pais">País</Label>
              <Input
                id="editar-pais"
                value={pais}
                onChange={(evento) => setPais(evento.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="editar-notas">Observaciones internas</Label>
            <Textarea
              id="editar-notas"
              rows={2}
              value={notas}
              onChange={(evento) => setNotas(evento.target.value)}
              placeholder="Lo que conviene recordar de este cliente"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeGuardar}
            loading={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar cambios
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
