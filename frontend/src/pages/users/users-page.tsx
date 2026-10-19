import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Lock,
  LockOpen,
  MailWarning,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';

import { usersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDate, formatRelative, initials } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Avatar,
  AvatarFallback,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { UserDialog } from '@/components/users/user-dialog';
import { ResetPasswordDialog } from '@/components/users/reset-password-dialog';

type Vista = 'todos' | 'tecnicos' | 'administradores' | 'pendientes' | 'inactivos';

/**
 * Gestión del personal.
 *
 * Solo el administrador crea cuentas: no hay registro público porque los
 * clientes no entran a la plataforma, consultan por enlace. Cada cuenta
 * nueva recibe un código por correo y no puede entrar hasta confirmarlo.
 */
export function UsersPage() {
  const queryClient = useQueryClient();
  const actual = useAuthStore((estado) => estado.user);

  const [vista, setVista] = useState<Vista>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    role:
      vista === 'tecnicos'
        ? 'TECHNICIAN'
        : vista === 'administradores'
          ? 'ADMIN'
          : undefined,
    onlyActive: vista === 'inactivos' ? false : undefined,
    sortBy: 'fullName',
    sortOrder: 'asc' as const,
  };

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.users.list(filtros),
    queryFn: () => usersApi.list(filtros),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
  };

  const cambiarEstado = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      usersApi.update(id, { isActive }),
    onSuccess: (usuario) => {
      toast.success(
        usuario.isActive
          ? `${usuario.fullName} puede volver a entrar`
          : `${usuario.fullName} ya no puede entrar`,
        {
          description: usuario.isActive
            ? undefined
            : 'Sus sesiones abiertas se cerraron de inmediato.',
        },
      );
      invalidar();
    },
  });

  const desbloquear = useMutation({
    mutationFn: (id: string) => usersApi.unlock(id),
    onSuccess: (resultado) => {
      toast.success(resultado.message);
      invalidar();
    },
  });

  const reenviar = useMutation({
    mutationFn: (id: string) => usersApi.resendVerification(id),
    onSuccess: (resultado) => toast.success(resultado.message),
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => {
      toast.success('Cuenta dada de baja');
      invalidar();
    },
  });

  // "Pendientes" compara contra un campo que no filtra el backend, así
  // que se aplica sobre la página ya cargada.
  const usuarios = (data?.data ?? []).filter((usuario) =>
    vista === 'pendientes' ? !usuario.emailVerifiedAt : true,
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Personal"
        description="Cuentas de técnicos y administradores. Cada cuenta nueva debe confirmar su correo antes de poder entrar."
        actions={
          <UserDialog
            trigger={
              <Button size="sm">
                <UserPlus />
                Crear cuenta
              </Button>
            }
            onSaved={invalidar}
          />
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs
            value={vista}
            onValueChange={(valor) => {
              setVista(valor as Vista);
              setPagina(1);
            }}
          >
            <TabsList>
              <TabsTrigger value="todos">Todos</TabsTrigger>
              <TabsTrigger value="tecnicos">Técnicos</TabsTrigger>
              <TabsTrigger value="administradores">Administradores</TabsTrigger>
              <TabsTrigger value="pendientes">Sin confirmar</TabsTrigger>
              <TabsTrigger value="inactivos">Inactivos</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative flex-1 lg:max-w-xs lg:justify-self-end">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(evento) => {
                setBusqueda(evento.target.value);
                setPagina(1);
              }}
              placeholder="Nombre o correo…"
              className="h-8 pl-8 text-sm"
            />
          </div>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando el personal…" />
        ) : usuarios.length === 0 ? (
          <EmptyState
            icon={UserCog}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'No hay cuentas en esta vista'
            }
            description={
              vista === 'pendientes'
                ? 'Todas las cuentas confirmaron su correo.'
                : vista === 'inactivos'
                  ? 'Todas las cuentas están activas.'
                  : 'Crea las cuentas del personal que va a usar el sistema.'
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Persona</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Última entrada</TableHead>
                  <TableHead className="text-center">Carga</TableHead>
                  <TableHead className="w-32" />
                </TableRow>
              </TableHeader>

              <TableBody>
                {usuarios.map((usuario) => {
                  const esYo = usuario.id === actual?.id;
                  const bloqueado =
                    usuario.lockedUntil && new Date(usuario.lockedUntil) > new Date();
                  const sinConfirmar = !usuario.emailVerifiedAt;

                  return (
                    <TableRow key={usuario.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Avatar className="size-8">
                            <AvatarFallback
                              className={cn(
                                'text-2xs',
                                usuario.role === 'ADMIN'
                                  ? 'bg-primary/10 text-primary'
                                  : 'bg-muted',
                              )}
                            >
                              {initials(usuario.fullName)}
                            </AvatarFallback>
                          </Avatar>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {usuario.fullName}
                              {esYo && (
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                  (tú)
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {usuario.email}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge variant={usuario.role === 'ADMIN' ? 'default' : 'secondary'}>
                          {usuario.role === 'ADMIN' ? (
                            <>
                              <ShieldCheck className="size-2.5" />
                              Administrador
                            </>
                          ) : (
                            <>
                              <Wrench className="size-2.5" />
                              Técnico
                            </>
                          )}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {usuario.deletedAt ? (
                            <Badge variant="destructive">Dada de baja</Badge>
                          ) : !usuario.isActive ? (
                            <Badge variant="secondary">Inactiva</Badge>
                          ) : sinConfirmar ? (
                            <Badge variant="warning">Sin confirmar</Badge>
                          ) : (
                            <Badge variant="success">Activa</Badge>
                          )}

                          {bloqueado && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge variant="destructive">
                                  <Lock className="size-2.5" />
                                  Bloqueada
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent>
                                Bloqueada por intentos fallidos hasta{' '}
                                {formatDate(usuario.lockedUntil)}
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        {usuario.lastLoginAt ? (
                          <>
                            <p className="text-sm">{formatRelative(usuario.lastLoginAt)}</p>
                            <p className="text-2xs text-muted-foreground">
                              {formatDate(usuario.lastLoginAt)}
                            </p>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Nunca ha entrado
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="text-center">
                        {usuario._count ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-help font-mono text-sm tabular-nums">
                                {usuario._count.ordersAssigned}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              {usuario._count.ordersAssigned} orden(es) asignadas en total ·{' '}
                              {usuario._count.salesAsSeller} venta(s)
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          '—'
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          {sinConfirmar && !usuario.deletedAt && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  loading={
                                    reenviar.isPending && reenviar.variables === usuario.id
                                  }
                                  onClick={() => reenviar.mutate(usuario.id)}
                                  aria-label="Reenviar código"
                                >
                                  <MailWarning />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                Reenviar el código de confirmación
                              </TooltipContent>
                            </Tooltip>
                          )}

                          {bloqueado && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  loading={
                                    desbloquear.isPending &&
                                    desbloquear.variables === usuario.id
                                  }
                                  onClick={() => desbloquear.mutate(usuario.id)}
                                  aria-label="Desbloquear cuenta"
                                >
                                  <LockOpen />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Quitar el bloqueo ahora</TooltipContent>
                            </Tooltip>
                          )}

                          <ResetPasswordDialog
                            user={usuario}
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Asignar contraseña"
                              >
                                <KeyRound />
                              </Button>
                            }
                          />

                          <UserDialog
                            user={usuario}
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Editar usuario"
                              >
                                <UserCog />
                              </Button>
                            }
                            onSaved={invalidar}
                          />

                          {/* Nadie puede desactivarse ni eliminarse a sí mismo:
                              el sistema quedaría sin quien administre. */}
                          {!esYo && !usuario.deletedAt && (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span>
                                    <Switch
                                      checked={usuario.isActive}
                                      onCheckedChange={(valor) =>
                                        cambiarEstado.mutate({
                                          id: usuario.id,
                                          isActive: valor,
                                        })
                                      }
                                      aria-label="Activar o desactivar la cuenta"
                                    />
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {usuario.isActive
                                    ? 'Desactivar: cierra sus sesiones al instante'
                                    : 'Reactivar la cuenta'}
                                </TooltipContent>
                              </Tooltip>

                              <ConfirmDialog
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="text-muted-foreground hover:text-destructive"
                                    aria-label="Dar de baja"
                                  >
                                    <Trash2 />
                                  </Button>
                                }
                                title={`¿Dar de baja a ${usuario.fullName}?`}
                                description={
                                  'La cuenta no podrá entrar y sus sesiones se cerrarán. Su historial ' +
                                  'en órdenes, ventas y auditoría se conserva. Si tiene órdenes sin ' +
                                  'cerrar, el sistema pedirá reasignarlas primero.'
                                }
                                confirmLabel="Dar de baja"
                                destructive
                                onConfirm={() =>
                                  eliminar.mutateAsync(usuario.id).then(() => undefined)
                                }
                              />
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {data && (
              <Pagination
                page={data.meta.page}
                limit={data.meta.limit}
                total={data.meta.total}
                totalPages={data.meta.totalPages}
                onPageChange={setPagina}
                onLimitChange={(valor) => {
                  setLimite(valor);
                  setPagina(1);
                }}
              />
            )}
          </>
        )}
      </Card>

      <p className="text-xs leading-relaxed text-muted-foreground">
        El rol de técnico da acceso únicamente a las órdenes de servicio y a la
        documentación. Las secciones de clientes, inventario, ventas, reportes y
        auditoría son exclusivas de administradores.
      </p>
    </div>
  );
}
