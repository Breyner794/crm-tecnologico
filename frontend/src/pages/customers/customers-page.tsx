import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Pencil, Search, UserPlus, Users } from 'lucide-react';

import { customersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { ETIQUETAS_TIPO_CLIENTE } from '@/components/shared/status-badge';
import { EditCustomerDialog } from '@/components/customers/edit-customer-dialog';
import { NewCustomerDialog } from '@/components/customers/new-customer-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { CustomerType } from '@/types';

type Vista = 'todos' | 'personas' | 'empresas' | 'distribuidores';

const TIPO_POR_VISTA: Partial<Record<Vista, CustomerType>> = {
  personas: 'INDIVIDUAL',
  empresas: 'BUSINESS',
  distribuidores: 'DISTRIBUTOR',
};

export function CustomersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [vista, setVista] = useState<Vista>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    type: TIPO_POR_VISTA[vista],
    sortBy: 'fullName',
    sortOrder: 'asc' as const,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.customers.list(filtros),
    queryFn: () => customersApi.list(filtros),
  });

  const clientes = data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clientes"
        description="Quién es cada cliente, qué equipos tiene registrados y todo lo que se le ha hecho."
        actions={
          <NewCustomerDialog
            trigger={
              <Button size="sm">
                <UserPlus />
                Registrar cliente
              </Button>
            }
            onCreated={(cliente) => navigate(`/clientes/${cliente.id}`)}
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
              <TabsTrigger value="personas">Personas</TabsTrigger>
              <TabsTrigger value="empresas">Empresas</TabsTrigger>
              <TabsTrigger value="distribuidores">Distribuidores</TabsTrigger>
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
              placeholder="Nombre, documento, teléfono, código…"
              className="h-8 pl-8 text-sm"
            />
          </div>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando clientes…" />
        ) : clientes.length === 0 ? (
          <EmptyState
            icon={Users}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'Todavía no hay clientes'
            }
            description={
              busquedaRetrasada
                ? 'Prueba con el documento o el teléfono. Si es un cliente nuevo, regístralo.'
                : 'Registra los clientes para poder abrir órdenes, enlazar sus equipos y llevar su historial.'
            }
            action={
              <NewCustomerDialog
                trigger={
                  <Button size="sm" variant="outline">
                    <UserPlus />
                    Registrar cliente
                  </Button>
                }
                defaultName={busquedaRetrasada}
                onCreated={(cliente) => {
                  void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
                  navigate(`/clientes/${cliente.id}`);
                }}
              />
            }
          />
        ) : (
          <>
            <Table containerClassName={cn(isFetching && 'opacity-60 transition-opacity')}>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead className="text-center">Equipos</TableHead>
                  <TableHead className="text-center">Órdenes</TableHead>
                  <TableHead className="text-center">Compras</TableHead>
                  <TableHead>Registrado</TableHead>
                  <TableHead className="w-10 text-right">
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {clientes.map((cliente) => (
                  <TableRow
                    key={cliente.id}
                    clickable
                    onClick={() => navigate(`/clientes/${cliente.id}`)}
                  >
                    <TableCell>
                      <p className="max-w-[240px] truncate text-sm font-medium">
                        {cliente.companyName ?? cliente.fullName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="font-mono text-2xs text-muted-foreground">
                          {cliente.code}
                        </span>
                        {cliente.documentId && (
                          <span className="text-2xs text-muted-foreground">
                            {cliente.documentId}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={cliente.type === 'DISTRIBUTOR' ? 'info' : 'secondary'}
                      >
                        {ETIQUETAS_TIPO_CLIENTE[cliente.type] ?? cliente.type}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      <p className="text-sm">{cliente.phone}</p>
                      {cliente.email && (
                        <p className="max-w-[180px] truncate text-xs text-muted-foreground">
                          {cliente.email}
                        </p>
                      )}
                      {cliente.city && (
                        <p className="text-2xs text-muted-foreground">{cliente.city}</p>
                      )}
                    </TableCell>

                    <TableCell className="text-center">
                      {cliente._count?.equipment ? (
                        <span className="inline-flex items-center gap-1 text-sm tabular-nums">
                          <Laptop className="size-3 text-muted-foreground" />
                          {cliente._count.equipment}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>

                    <TableCell className="text-center tabular-nums">
                      {cliente._count?.serviceOrders ?? 0}
                    </TableCell>

                    <TableCell className="text-center tabular-nums">
                      {cliente._count?.sales ?? 0}
                    </TableCell>

                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(cliente.createdAt)}
                    </TableCell>

                    {/* El clic en la fila abre la ficha: aquí se detiene
                        para que el botón solo abra el formulario. */}
                    <TableCell
                      className="text-right"
                      onClick={(evento) => evento.stopPropagation()}
                    >
                      <EditCustomerDialog
                        customer={cliente}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Editar ${cliente.fullName}`}
                          >
                            <Pencil />
                          </Button>
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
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
    </div>
  );
}
