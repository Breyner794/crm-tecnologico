import { useEffect, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Info, ShieldCheck, Wrench } from 'lucide-react';
import { toast } from 'sonner';

import { usersApi } from '@/api';
import { cn } from '@/lib/utils';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { PasswordRules, REGLA_PASSWORD } from '@/components/shared/password-rules';
import type { User, UserRole } from '@/types';

interface UserDialogProps {
  trigger: ReactNode;
  user?: User;
  onSaved: () => void;
}

/**
 * Alta y edición de cuentas del personal.
 *
 * La contraseña inicial la escribe el administrador y se la comunica a
 * la persona; el sistema le pedirá confirmar su correo con un código
 * antes del primer acceso, así que una contraseña filtrada por sí sola
 * no basta para entrar.
 */
export function UserDialog({ trigger, user, onSaved }: UserDialogProps) {
  const esEdicion = Boolean(user);
  const [abierto, setAbierto] = useState(false);

  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [rol, setRol] = useState<UserRole>('TECHNICIAN');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!abierto) return;

    if (user) {
      setNombre(user.fullName);
      setCorreo(user.email);
      setTelefono(user.phone ?? '');
      setRol(user.role);
      setPassword('');
    } else {
      setNombre('');
      setCorreo('');
      setTelefono('');
      setRol('TECHNICIAN');
      setPassword('');
    }
  }, [abierto, user]);

  const guardar = useMutation({
    mutationFn: () =>
      esEdicion
        ? usersApi.update(user!.id, {
            fullName: nombre.trim(),
            phone: telefono.trim() || undefined,
            role: rol,
          })
        : usersApi.create({
            fullName: nombre.trim(),
            email: correo.trim().toLowerCase(),
            phone: telefono.trim() || undefined,
            role: rol,
            password,
          }),
    onSuccess: (resultado) => {
      toast.success(
        esEdicion ? `${resultado.fullName} actualizado` : `Cuenta creada para ${resultado.fullName}`,
        {
          description: esEdicion
            ? undefined
            : `Se envió un código de confirmación a ${resultado.email}. Sin confirmarlo no podrá entrar.`,
        },
      );
      setAbierto(false);
      onSaved();
    },
  });

  const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
  const passwordValida = REGLA_PASSWORD.test(password);

  const puedeGuardar =
    nombre.trim().length >= 3 &&
    (esEdicion || (correoValido && passwordValida));

  const cambiaRol = esEdicion && user!.role !== rol;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {esEdicion ? `Editar a ${user?.fullName}` : 'Crear una cuenta'}
          </DialogTitle>
          <DialogDescription>
            {esEdicion
              ? 'Puedes cambiar el nombre, el teléfono y el rol. El correo no se modifica.'
              : 'La persona recibirá un código en su correo para activar la cuenta.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nombre-usuario" required>
              Nombre completo
            </Label>
            <Input
              id="nombre-usuario"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              autoFocus
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="correo-usuario" required={!esEdicion}>
                Correo electrónico
              </Label>
              <Input
                id="correo-usuario"
                type="email"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
                disabled={esEdicion}
                invalid={correo.length > 0 && !correoValido}
              />
              {esEdicion && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  El correo es la identidad de la cuenta y no se cambia desde aquí.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="telefono-usuario">Teléfono</Label>
              <Input
                id="telefono-usuario"
                value={telefono}
                onChange={(evento) => setTelefono(evento.target.value)}
              />
            </div>
          </div>

          {/* --- Rol --- */}
          <div className="space-y-2">
            <Label>Rol</Label>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setRol('TECHNICIAN')}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors',
                  rol === 'TECHNICIAN'
                    ? 'border-primary bg-primary/5'
                    : 'hover:border-primary/40',
                )}
              >
                <Wrench className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Técnico</p>
                  <p className="text-2xs leading-relaxed text-muted-foreground">
                    Órdenes y documentación. Puede tomar órdenes, mover su estado,
                    registrar la solución y adjuntar evidencias.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRol('ADMIN')}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors',
                  rol === 'ADMIN' ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                )}
              >
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-medium">Administrador</p>
                  <p className="text-2xs leading-relaxed text-muted-foreground">
                    Acceso completo: clientes, inventario, precios, ventas, reportes,
                    auditoría y gestión de cuentas.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {cambiaRol && (
            <div className="flex gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/[0.06] p-3">
              <Info className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-xs leading-relaxed">
                Al cambiar el rol se cerrarán las sesiones abiertas de esta persona, para
                que el cambio surta efecto de inmediato y no cuando expire su token.
              </p>
            </div>
          )}

          {/* --- Contraseña inicial --- */}
          {!esEdicion && (
            <div className="space-y-1.5">
              <Label htmlFor="password-inicial" required>
                Contraseña inicial
              </Label>
              <Input
                id="password-inicial"
                type="text"
                value={password}
                onChange={(evento) => setPassword(evento.target.value)}
                autoComplete="new-password"
                invalid={password.length > 0 && !passwordValida}
              />
              <PasswordRules value={password} />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Comunícala por un medio seguro y pídele que la cambie al entrar.
              </p>
            </div>
          )}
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
            {esEdicion ? 'Guardar cambios' : 'Crear la cuenta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
