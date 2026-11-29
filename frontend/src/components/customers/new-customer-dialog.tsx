import { useState, type ReactNode } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Customer, CustomerType, PriceTier } from '@/types';

interface NewCustomerDialogProps {
  trigger: ReactNode;
  defaultName?: string;
  onCreated?: (cliente: Customer) => void;
}

/**
 * Registro rápido de un cliente.
 *
 * Se usa desde la recepción de un equipo, cuando el cliente llega por
 * primera vez: no tiene sentido obligar a salir del formulario de la
 * orden para darlo de alta en otra pantalla.
 */
export function NewCustomerDialog({
  trigger,
  defaultName = '',
  onCreated,
}: NewCustomerDialogProps) {
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);

  const [nombre, setNombre] = useState(defaultName);
  const [tipo, setTipo] = useState<CustomerType>('INDIVIDUAL');
  const [telefono, setTelefono] = useState('');
  const [documento, setDocumento] = useState('');
  const [correo, setCorreo] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [direccion, setDireccion] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [notas, setNotas] = useState('');

  const crear = useMutation({
    mutationFn: () =>
      customersApi.create({
        fullName: nombre.trim(),
        type: tipo,
        phone: telefono.trim(),
        documentId: documento.trim() || undefined,
        email: correo.trim() || undefined,
        companyName: razonSocial.trim() || undefined,
        address: direccion.trim() || undefined,
        city: ciudad.trim() || undefined,
        notes: notas.trim() || undefined,
        // Un distribuidor factura por defecto con su propia lista.
        defaultPriceTier: (tipo === 'DISTRIBUTOR'
          ? 'DISTRIBUTOR'
          : 'END_USER') as PriceTier,
      }),
    onSuccess: (cliente) => {
      toast.success(`Cliente ${cliente.fullName} registrado`, {
        description: `Código ${cliente.code}`,
      });

      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      onCreated?.(cliente);
      reiniciar();
      setAbierto(false);
    },
  });

  const reiniciar = () => {
    setNombre('');
    setTipo('INDIVIDUAL');
    setTelefono('');
    setDocumento('');
    setCorreo('');
    setRazonSocial('');
    setDireccion('');
    setCiudad('');
    setNotas('');
  };

  const esEmpresa = tipo === 'BUSINESS' || tipo === 'DISTRIBUTOR';
  const sirveParaWhatsApp = esNumeroWhatsAppProbable(telefono);
  const puedeCrear = nombre.trim().length >= 3 && telefono.trim().length >= 6;

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (valor && defaultName) setNombre(defaultName);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Registrar un cliente</DialogTitle>
          <DialogDescription>
            Con el nombre y el teléfono es suficiente para empezar. El resto de datos se
            puede completar después desde su ficha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tipo-cliente">Tipo de cliente</Label>
              <Select value={tipo} onValueChange={(valor) => setTipo(valor as CustomerType)}>
                <SelectTrigger id="tipo-cliente">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INDIVIDUAL">Persona</SelectItem>
                  <SelectItem value="BUSINESS">Empresa</SelectItem>
                  <SelectItem value="DISTRIBUTOR">Distribuidor</SelectItem>
                </SelectContent>
              </Select>
              {tipo === 'DISTRIBUTOR' && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Se le facturará con la lista de precios de distribuidor.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nombre-cliente" required>
                {esEmpresa ? 'Persona de contacto' : 'Nombre completo'}
              </Label>
              <Input
                id="nombre-cliente"
                value={nombre}
                onChange={(evento) => setNombre(evento.target.value)}
                autoFocus
              />
            </div>
          </div>

          {esEmpresa && (
            <div className="space-y-1.5">
              <Label htmlFor="razon-social">Razón social</Label>
              <Input
                id="razon-social"
                value={razonSocial}
                onChange={(evento) => setRazonSocial(evento.target.value)}
                placeholder="Nombre legal de la empresa"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="telefono" required>
                Teléfono
              </Label>
              <Input
                id="telefono"
                value={telefono}
                onChange={(evento) => setTelefono(evento.target.value)}
                placeholder="+57 300 000 0000"
                aria-describedby="telefono-whatsapp"
              />
              <p
                id="telefono-whatsapp"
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
              <Label htmlFor="documento">
                {esEmpresa ? 'NIT / RUC' : 'Documento de identidad'}
              </Label>
              <Input
                id="documento"
                value={documento}
                onChange={(evento) => setDocumento(evento.target.value)}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Evita registrar dos veces al mismo cliente y permite consultar su orden sin
                el enlace.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="correo">Correo electrónico</Label>
              <Input
                id="correo"
                type="email"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
                placeholder="para enviarle el enlace de seguimiento"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ciudad">Ciudad</Label>
              <Input
                id="ciudad"
                value={ciudad}
                onChange={(evento) => setCiudad(evento.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="direccion">Dirección</Label>
            <Input
              id="direccion"
              value={direccion}
              onChange={(evento) => setDireccion(evento.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notas-cliente">Observaciones internas</Label>
            <Textarea
              id="notas-cliente"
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
            disabled={!puedeCrear}
            loading={crear.isPending}
            onClick={() => crear.mutate()}
          >
            Registrar cliente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
