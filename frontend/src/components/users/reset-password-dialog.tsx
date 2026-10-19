import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';

import { usersApi } from '@/api';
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
import { Label, Switch } from '@/components/ui/primitives';
import { PasswordRules, REGLA_PASSWORD } from '@/components/shared/password-rules';
import type { User } from '@/types';

interface ResetPasswordDialogProps {
  user: User;
  trigger: ReactNode;
}

/**
 * Asignación de una contraseña nueva por parte del administrador.
 *
 * Es para cuando alguien pierde el acceso y no puede usar el flujo de
 * recuperación por correo. Por defecto cierra todas sus sesiones: si la
 * contraseña se cambió porque se sospecha un acceso indebido, dejar
 * sesiones abiertas anularía el propósito.
 */
export function ResetPasswordDialog({ user, trigger }: ResetPasswordDialogProps) {
  const [abierto, setAbierto] = useState(false);
  const [password, setPassword] = useState('');
  const [cerrarSesiones, setCerrarSesiones] = useState(true);

  const asignar = useMutation({
    mutationFn: () => usersApi.resetPassword(user.id, password, cerrarSesiones),
    onSuccess: (resultado) => {
      toast.success(resultado.message);
      setPassword('');
      setAbierto(false);
    },
  });

  const valida = REGLA_PASSWORD.test(password);

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (!valor) setPassword('');
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar contraseña a {user.fullName}</DialogTitle>
          <DialogDescription>
            Úsalo cuando la persona perdió el acceso y no puede recuperarlo por correo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="password-nueva" required>
              Contraseña nueva
            </Label>
            <Input
              id="password-nueva"
              type="text"
              value={password}
              onChange={(evento) => setPassword(evento.target.value)}
              autoComplete="new-password"
              autoFocus
              invalid={password.length > 0 && !valida}
            />
            <PasswordRules value={password} />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="cerrar-sesiones">Cerrar sus sesiones abiertas</Label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Recomendado. Si cambias la contraseña por una sospecha de acceso indebido,
                dejar sesiones abiertas no resolvería nada.
              </p>
            </div>

            <Switch
              id="cerrar-sesiones"
              checked={cerrarSesiones}
              onCheckedChange={setCerrarSesiones}
            />
          </div>

          <p className="rounded-md bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
            Comunícale la contraseña por un medio seguro y pídele que la cambie al entrar.
            El sistema no la envía por correo.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!valida}
            loading={asignar.isPending}
            onClick={() => asignar.mutate()}
          >
            Asignar contraseña
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
