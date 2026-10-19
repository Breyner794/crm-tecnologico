import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, MailCheck } from 'lucide-react';
import { toast } from 'sonner';

import { authApi } from '@/api';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';

const esquema = z.object({
  email: z.string().min(1, 'Escribe tu correo').email('Ese correo no es válido'),
  code: z
    .string()
    .min(4, 'El código es más largo')
    .max(12)
    .regex(/^\d+$/, 'El código solo tiene números'),
});

type Formulario = z.infer<typeof esquema>;

/**
 * Confirmación de la cuenta con el código que llega por correo. Sin este
 * paso el backend no permite iniciar sesión, aunque la contraseña sea
 * correcta.
 */
export function VerifyEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const emailInicial = (location.state as { email?: string } | null)?.email ?? '';

  const [confirmado, setConfirmado] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: { email: emailInicial, code: '' },
  });

  const confirmar = useMutation({
    mutationFn: (datos: Formulario) => authApi.confirmEmail(datos.email, datos.code),
    onSuccess: (respuesta) => {
      setConfirmado(true);
      toast.success(respuesta.message);

      // Un momento para que se lea el mensaje antes de cambiar de pantalla.
      setTimeout(() => navigate('/entrar', { replace: true }), 1800);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo confirmar');
    },
  });

  const reenviar = useMutation({
    mutationFn: () => authApi.requestEmailVerification(getValues('email')),
    onSuccess: (respuesta) => toast.success(respuesta.message),
  });

  if (confirmado) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/10">
          <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">Cuenta confirmada</h1>
          <p className="text-sm text-muted-foreground">
            Ya puedes iniciar sesión. Te llevamos a la pantalla de acceso…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10">
          <MailCheck className="size-5 text-primary" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Confirma tu correo</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Te enviamos un código a tu bandeja de entrada. Escríbelo aquí para activar tu
          cuenta y poder entrar.
        </p>
      </div>

      <form
        onSubmit={handleSubmit((datos) => confirmar.mutate(datos))}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-1.5">
          <Label htmlFor="email" required>
            Correo electrónico
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            invalid={!!errors.email}
            {...register('email')}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="code" required>
            Código recibido
          </Label>
          <Input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={12}
            autoFocus={!!emailInicial}
            className="text-center font-mono text-lg tracking-[0.3em]"
            invalid={!!errors.code}
            {...register('code')}
          />
          {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
        </div>

        <Button type="submit" className="w-full" loading={confirmar.isPending}>
          Confirmar mi cuenta
        </Button>
      </form>

      <div className="space-y-3 text-center">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => reenviar.mutate()}
          loading={reenviar.isPending}
          className="text-xs"
        >
          No recibí el código — enviar otro
        </Button>

        <div>
          <Link
            to="/entrar"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <ArrowLeft className="size-3" />
            Volver al acceso
          </Link>
        </div>
      </div>
    </div>
  );
}
