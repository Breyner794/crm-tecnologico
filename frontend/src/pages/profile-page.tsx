import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Monitor,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';

import { authApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { formatDateTime, formatRelative, initials } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PasswordRules, REGLA_PASSWORD } from '@/components/shared/password-rules';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Avatar,
  AvatarFallback,
  Label,
  Separator,
} from '@/components/ui/primitives';

/**
 * Perfil y seguridad de la cuenta.
 *
 * Además de los datos, muestra las sesiones abiertas: si alguien ve una
 * sesión que no reconoce, puede cerrarlas todas desde aquí sin esperar a
 * que un administrador lo haga.
 */
export function ProfilePage() {
  const navigate = useNavigate();
  const usuario = useAuthStore((estado) => estado.user);
  const logout = useAuthStore((estado) => estado.logout);

  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [verPassword, setVerPassword] = useState(false);

  const { data: perfil } = useQuery({
    queryKey: queryKeys.auth.profile,
    queryFn: authApi.profile,
  });

  const { data: sesiones } = useQuery({
    queryKey: queryKeys.auth.sessions,
    queryFn: authApi.sessions,
  });

  const cambiar = useMutation({
    mutationFn: () => authApi.changePassword(actual, nueva),
    onSuccess: async (resultado) => {
      toast.success(resultado.message);
      // El backend invalida todos los tokens al cambiar la contraseña,
      // así que hay que volver a entrar.
      await logout();
      navigate('/entrar', { replace: true });
    },
  });

  const cerrarTodo = useMutation({
    mutationFn: authApi.logoutAll,
    onSuccess: async (resultado) => {
      toast.success(resultado.message, {
        description: `Se cerraron ${resultado.sessionsClosed} sesión(es).`,
      });
      await logout();
      navigate('/entrar', { replace: true });
    },
  });

  if (!usuario) return null;

  const coinciden = nueva === repetida;
  const valida = REGLA_PASSWORD.test(nueva);
  const distinta = nueva !== actual;

  const puedeCambiar =
    actual.length > 0 && valida && coinciden && distinta;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mi perfil"
        description="Tus datos, tu contraseña y las sesiones que tienes abiertas."
      />

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        {/* ================= Datos ================= */}

        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar className="size-16">
                <AvatarFallback className="bg-primary/10 text-lg font-semibold text-primary">
                  {initials(usuario.fullName)}
                </AvatarFallback>
              </Avatar>

              <div className="space-y-1">
                <p className="font-semibold">{usuario.fullName}</p>
                <p className="text-sm text-muted-foreground">{usuario.email}</p>
                <Badge variant={usuario.role === 'ADMIN' ? 'default' : 'secondary'}>
                  {usuario.role === 'ADMIN' ? (
                    <>
                      <ShieldCheck className="size-2.5" />
                      Administrador
                    </>
                  ) : (
                    'Técnico'
                  )}
                </Badge>
              </div>
            </div>

            <Separator />

            <div className="space-y-3 text-sm">
              {perfil?.phone && <Dato label="Teléfono">{perfil.phone}</Dato>}

              <Dato label="Correo confirmado">
                {perfil?.emailVerifiedAt ? (
                  <Badge variant="success">
                    Sí · {formatDateTime(perfil.emailVerifiedAt)}
                  </Badge>
                ) : (
                  <Badge variant="warning">Pendiente</Badge>
                )}
              </Dato>

              <Dato label="Última entrada">
                {perfil?.lastLoginAt ? formatDateTime(perfil.lastLoginAt) : '—'}
              </Dato>

              <Dato label="Cuenta creada">
                {perfil?.createdAt ? formatDateTime(perfil.createdAt) : '—'}
              </Dato>
            </div>

            {usuario.role === 'TECHNICIAN' && (
              <p className="rounded-md bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
                Tu rol te da acceso a las órdenes de servicio y a la documentación. Si
                necesitas entrar a otra sección, pídeselo a un administrador.
              </p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {/* ================= Contraseña ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <KeyRound className="size-4" />
                Cambiar la contraseña
              </CardTitle>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Al cambiarla se cerrarán todas tus sesiones, incluida esta, y tendrás que
                entrar de nuevo.
              </p>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="password-actual" required>
                  Contraseña actual
                </Label>
                <Input
                  id="password-actual"
                  type="password"
                  autoComplete="current-password"
                  value={actual}
                  onChange={(evento) => setActual(evento.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password-nueva-perfil" required>
                  Contraseña nueva
                </Label>

                <div className="relative">
                  <Input
                    id="password-nueva-perfil"
                    type={verPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={nueva}
                    onChange={(evento) => setNueva(evento.target.value)}
                    className="pr-10"
                    invalid={nueva.length > 0 && !valida}
                  />
                  <button
                    type="button"
                    onClick={() => setVerPassword((valor) => !valor)}
                    className="absolute right-0 top-0 flex h-9 w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={verPassword ? 'Ocultar' : 'Mostrar'}
                  >
                    {verPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>

                <PasswordRules value={nueva} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password-repetida" required>
                  Repite la contraseña nueva
                </Label>
                <Input
                  id="password-repetida"
                  type={verPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={repetida}
                  onChange={(evento) => setRepetida(evento.target.value)}
                  invalid={repetida.length > 0 && !coinciden}
                />
                {repetida.length > 0 && !coinciden && (
                  <p className="text-xs text-destructive">Las contraseñas no coinciden.</p>
                )}
              </div>

              {nueva.length > 0 && !distinta && (
                <p className="text-xs text-destructive">
                  La contraseña nueva debe ser distinta de la actual.
                </p>
              )}

              <Button
                disabled={!puedeCambiar}
                loading={cambiar.isPending}
                onClick={() => cambiar.mutate()}
              >
                Cambiar contraseña
              </Button>
            </CardContent>
          </Card>

          {/* ================= Sesiones ================= */}

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div className="space-y-1">
                <CardTitle className="text-sm">Sesiones abiertas</CardTitle>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Dispositivos con tu cuenta iniciada. Si ves alguno que no reconoces,
                  ciérralas todas y cambia tu contraseña.
                </p>
              </div>

              <ConfirmDialog
                trigger={
                  <Button variant="outline" size="sm" className="shrink-0">
                    <LogOut />
                    Cerrar todas
                  </Button>
                }
                title="¿Cerrar todas tus sesiones?"
                description="Se cerrará tu cuenta en todos los dispositivos, incluido este. Tendrás que iniciar sesión de nuevo."
                confirmLabel="Cerrar todas"
                destructive
                onConfirm={() => cerrarTodo.mutateAsync().then(() => undefined)}
              />
            </CardHeader>

            <CardContent className="space-y-3">
              {!sesiones || sesiones.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No hay sesiones registradas.
                </p>
              ) : (
                sesiones.map((sesion) => {
                  const esMovil = /mobile|android|iphone/i.test(sesion.userAgent ?? '');

                  return (
                    <div
                      key={sesion.id}
                      className="flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                        {esMovil ? (
                          <Smartphone className="size-4 text-muted-foreground" />
                        ) : (
                          <Monitor className="size-4 text-muted-foreground" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-sm">
                          {sesion.userAgent?.slice(0, 80) ?? 'Dispositivo desconocido'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Iniciada {formatRelative(sesion.createdAt)}
                          {sesion.ipAddress && ` · IP ${sesion.ipAddress}`}
                        </p>
                        <p className="text-2xs text-muted-foreground">
                          Expira {formatDateTime(sesion.expiresAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="text-sm">{children}</div>
    </div>
  );
}
