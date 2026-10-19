import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';

import { authApi } from '@/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';

const esquema = z.object({
  email: z.string().min(1, 'Escribe tu correo').email('Ese correo no es válido'),
});

type Formulario = z.infer<typeof esquema>;

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [enviado, setEnviado] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: { email: '' },
  });

  const solicitar = useMutation({
    mutationFn: (datos: Formulario) => authApi.requestPasswordReset(datos.email),
    // La respuesta del backend es la misma exista o no la cuenta, para
    // no revelar qué correos están registrados. Aquí se respeta eso.
    onSuccess: (_respuesta, variables) => setEnviado(variables.email),
  });

  if (enviado) {
    return (
      <div className="space-y-5">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
          <MailCheck className="size-5 text-primary" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">Revisa tu correo</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Si <span className="font-medium text-foreground">{enviado}</span> corresponde a
            una cuenta del sistema, acabas de recibir un código para establecer una
            contraseña nueva.
          </p>
        </div>

        <div className="space-y-2">
          <Button
            className="w-full"
            onClick={() =>
              navigate('/recuperar/nueva-clave', { state: { email: enviado } })
            }
          >
            Ya tengo el código
          </Button>

          <Button
            variant="ghost"
            className="w-full"
            onClick={() => setEnviado(null)}
          >
            Usar otro correo
          </Button>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          El código vence a los pocos minutos y solo sirve una vez. Si no llega, revisa la
          carpeta de correo no deseado.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10">
          <KeyRound className="size-5 text-primary" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight">Recuperar el acceso</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Escribe el correo de tu cuenta y te enviamos un código para establecer una
          contraseña nueva.
        </p>
      </div>

      <form
        onSubmit={handleSubmit((datos) => solicitar.mutate(datos))}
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
            autoFocus
            placeholder="tu.correo@taller.com"
            invalid={!!errors.email}
            {...register('email')}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <Button type="submit" className="w-full" loading={solicitar.isPending}>
          Enviarme el código
        </Button>
      </form>

      <div className="text-center">
        <Link
          to="/entrar"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3" />
          Volver al acceso
        </Link>
      </div>
    </div>
  );
}
