import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { authApi } from '@/api';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { PasswordRules, REGLA_PASSWORD } from '@/components/shared/password-rules';

const esquema = z
  .object({
    email: z.string().min(1, 'Escribe tu correo').email('Ese correo no es válido'),
    code: z
      .string()
      .min(4, 'El código es más largo')
      .regex(/^\d+$/, 'El código solo tiene números'),
    newPassword: z
      .string()
      .regex(
        REGLA_PASSWORD,
        'Debe tener 10 caracteres o más, con mayúscula, minúscula, número y un símbolo',
      ),
    confirmPassword: z.string(),
  })
  .refine((datos) => datos.newPassword === datos.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

type Formulario = z.infer<typeof esquema>;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const emailInicial = (location.state as { email?: string } | null)?.email ?? '';

  const [verPassword, setVerPassword] = useState(false);
  const [listo, setListo] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: {
      email: emailInicial,
      code: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const passwordActual = watch('newPassword');

  const restablecer = useMutation({
    mutationFn: (datos: Formulario) =>
      authApi.confirmPasswordReset(datos.email, datos.code, datos.newPassword),
    onSuccess: (respuesta) => {
      setListo(true);
      toast.success(respuesta.message);
      setTimeout(() => navigate('/entrar', { replace: true }), 2200);
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError ? error.message : 'No se pudo cambiar la contraseña',
      );
    },
  });

  if (listo) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/10">
          <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">Contraseña actualizada</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Por seguridad cerramos todas tus sesiones. Entra de nuevo con la contraseña
            nueva.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10">
          <ShieldCheck className="size-5 text-primary" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Nueva contraseña</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Escribe el código que recibiste y elige una contraseña nueva.
        </p>
      </div>

      <form
        onSubmit={handleSubmit((datos) => restablecer.mutate(datos))}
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

        <div className="space-y-1.5">
          <Label htmlFor="newPassword" required>
            Contraseña nueva
          </Label>

          <div className="relative">
            <Input
              id="newPassword"
              type={verPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className="pr-10"
              invalid={!!errors.newPassword}
              {...register('newPassword')}
            />
            <button
              type="button"
              onClick={() => setVerPassword((valor) => !valor)}
              className="absolute right-0 top-0 flex h-9 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              {verPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          <PasswordRules value={passwordActual} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword" required>
            Repite la contraseña
          </Label>
          <Input
            id="confirmPassword"
            type={verPassword ? 'text' : 'password'}
            autoComplete="new-password"
            invalid={!!errors.confirmPassword}
            {...register('confirmPassword')}
          />
          {errors.confirmPassword && (
            <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
          )}
        </div>

        <Button type="submit" className="w-full" loading={restablecer.isPending}>
          Guardar la contraseña nueva
        </Button>
      </form>

      <div className="text-center">
        <Link
          to="/recuperar"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3" />
          Pedir un código nuevo
        </Link>
      </div>
    </div>
  );
}
