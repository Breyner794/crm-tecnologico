import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Eye, EyeOff, MailCheck } from 'lucide-react';
import { toast } from 'sonner';

import { useAuthStore } from '@/stores/auth-store';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';

const esquema = z.object({
  email: z
    .string()
    .min(1, 'Escribe tu correo')
    .email('Ese correo no tiene un formato válido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

type Formulario = z.infer<typeof esquema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((estado) => estado.login);
  const loggingIn = useAuthStore((estado) => estado.loggingIn);

  const [verPassword, setVerPassword] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  /** Caso aparte: la cuenta existe pero falta confirmar el correo. */
  const [requiereVerificacion, setRequiereVerificacion] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: { email: '', password: '' },
  });

  const enviar = async (datos: Formulario) => {
    setErrorGeneral(null);
    setRequiereVerificacion(false);

    try {
      const usuario = await login(datos.email, datos.password);

      toast.success(`Bienvenido, ${usuario.fullName.split(' ')[0]}`);

      // Se vuelve a la ruta que se intentaba abrir, si la hubo.
      const destino =
        (location.state as { from?: string } | null)?.from ??
        (usuario.role === 'ADMIN' ? '/panel' : '/ordenes');

      navigate(destino, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorGeneral(error.message);

        // El backend responde 403 cuando la cuenta está sin confirmar, y
        // envía un código nuevo solo si no queda ninguno vigente: el que
        // la persona ya tiene en el correo sigue sirviendo.
        if (error.isForbidden && error.message.toLowerCase().includes('confirmar')) {
          setRequiereVerificacion(true);
        }

        return;
      }

      setErrorGeneral('No se pudo iniciar sesión. Intenta de nuevo.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight">Entrar al sistema</h1>
        <p className="text-sm text-muted-foreground">
          Acceso para el personal del taller.
        </p>
      </div>

      {errorGeneral && (
        <div
          role="alert"
          className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/5 p-3"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="space-y-2 text-sm">
            <p className="leading-relaxed text-destructive">{errorGeneral}</p>

            {requiereVerificacion && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() =>
                  navigate('/verificar-correo', {
                    state: { email: getValues('email') },
                  })
                }
              >
                <MailCheck className="size-3.5" />
                Escribir el código que recibí
              </Button>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(enviar)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email" required>
            Correo electrónico
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            autoFocus
            placeholder="tu.correo@taller.com"
            invalid={!!errors.email}
            {...register('email')}
          />
          {errors.email && (
            <p className="text-xs text-destructive">{errors.email.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" required>
              Contraseña
            </Label>
            <Link
              to="/recuperar"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              ¿La olvidaste?
            </Link>
          </div>

          <div className="relative">
            <Input
              id="password"
              type={verPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••••"
              className="pr-10"
              invalid={!!errors.password}
              {...register('password')}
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

          {errors.password && (
            <p className="text-xs text-destructive">{errors.password.message}</p>
          )}
        </div>

        <Button type="submit" className="w-full" loading={loggingIn}>
          Entrar
        </Button>
      </form>

      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Las cuentas las crea el administrador. Si no tienes acceso, pídeselo a quien
        administra el taller.
      </p>
    </div>
  );
}
