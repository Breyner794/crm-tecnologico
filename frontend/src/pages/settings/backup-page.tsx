import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eraser,
  Info,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { maintenanceApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { PageHeader } from '@/components/shared/page-header';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Checkbox, Label, Separator } from '@/components/ui/primitives';
import type {
  ClearDataOptions,
  MaintenanceGroup,
  MaintenanceTableSummary,
} from '@/types';

/** Lo que hay que escribir para que el botón de limpiar se active. */
const FRASE = 'LIMPIAR';

const TITULOS_GRUPO: Record<MaintenanceGroup, string> = {
  usuarios: 'Cuentas de usuario',
  operativo: 'Datos del día a día',
  configuracion: 'Configuración',
  registros: 'Registros de actividad',
  sesiones: 'Sesiones y códigos',
};

/**
 * Respaldo y limpieza.
 *
 * La pantalla para dejar el sistema en cero cuando terminan las pruebas
 * y empieza el trabajo real: primero se descarga el respaldo, después se
 * limpia. Las cuentas de usuario nunca se borran.
 */
export function BackupPage() {
  const queryClient = useQueryClient();
  const archivoRef = useRef<HTMLInputElement>(null);

  const [frase, setFrase] = useState('');
  const [opciones, setOpciones] = useState<ClearDataOptions>({});
  const [archivo, setArchivo] = useState<File | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.maintenance,
    queryFn: maintenanceApi.summary,
  });

  const respaldar = useMutation({
    mutationFn: maintenanceApi.downloadBackup,
    onSuccess: () => toast.success('Respaldo descargado'),
  });

  const limpiar = useMutation({
    mutationFn: () => maintenanceApi.clear(opciones),
    onSuccess: (resultado) => {
      toast.success('Datos borrados', {
        description:
          `${resultado.registrosBorrados} registros en ` +
          `${resultado.tablasVaciadas.length} tablas. ` +
          `${resultado.usuariosConservados} usuarios conservados.`,
      });
      setFrase('');
      void queryClient.invalidateQueries();
    },
  });

  const restaurar = useMutation({
    mutationFn: (file: File) => maintenanceApi.restore(file),
    onSuccess: (resultado) => {
      toast.success('Respaldo restaurado', {
        description:
          `${resultado.registrosInsertados} registros en ` +
          `${resultado.tablasRestauradas} tablas, del respaldo del ` +
          `${new Date(resultado.generadoEn).toLocaleString('es-CO')}.` +
          (resultado.cuentaReinsertada
            ? ' Tu cuenta no venía en el respaldo y se conservó.'
            : ''),
        duration: 10_000,
      });
      limpiarSeleccion();
      void queryClient.invalidateQueries();
    },
  });

  const limpiarSeleccion = () => {
    setArchivo(null);
    if (archivoRef.current) archivoRef.current.value = '';
  };

  if (isLoading) return <SectionLoader message="Revisando la base de datos…" />;
  if (!data) return null;

  const porGrupo = (grupo: MaintenanceGroup) =>
    data.tablas.filter((t) => t.grupo === grupo);

  /**
   * Se decide por tabla, no por grupo: dentro de «sesiones», los
   * códigos de verificación se van siempre y los tokens solo si se
   * pidió cerrar sesiones.
   */
  const seBorra = (tabla: MaintenanceTableSummary): boolean => {
    switch (tabla.grupo) {
      case 'usuarios':
        return false;
      case 'operativo':
        return true;
      case 'configuracion':
        return Boolean(opciones.incluirConfiguracion);
      case 'registros':
        return !opciones.conservarAuditoria;
      case 'sesiones':
        return (
          tabla.tabla === 'verification_codes' || Boolean(opciones.cerrarSesiones)
        );
    }
  };

  const aBorrar = data.tablas
    .filter(seBorra)
    .reduce((suma, t) => suma + t.filas, 0);

  const puedeLimpiar = frase === FRASE && aBorrar > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Respaldo y limpieza"
        description="Descarga una copia de todo, vacía los datos de prueba o vuelve atrás restaurando un respaldo."
        actions={
          <Button variant="ghost" size="sm" asChild>
            <Link to="/configuracion">
              <ArrowLeft />
              Configuración
            </Link>
          </Button>
        }
      />

      {/* ================= Qué hay ahora ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Qué hay en la base ahora</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          {(
            [
              'operativo',
              'configuracion',
              'registros',
              'sesiones',
              'usuarios',
            ] as MaintenanceGroup[]
          ).map((grupo) => {
            const tablas = porGrupo(grupo);
            if (tablas.length === 0) return null;

            // El grupo puede estar partido: dentro de «sesiones» unas
            // tablas se van y otras no, según las opciones marcadas.
            const borradas = tablas
              .filter(seBorra)
              .reduce((suma, t) => suma + t.filas, 0);
            const conservadas =
              tablas.reduce((suma, t) => suma + t.filas, 0) - borradas;

            return (
              <div key={grupo} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {TITULOS_GRUPO[grupo]}
                  </p>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {borradas > 0 && (
                      <Badge variant="destructive">Se borra · {borradas}</Badge>
                    )}
                    {(conservadas > 0 || borradas === 0) && (
                      <Badge variant="secondary">Se conserva · {conservadas}</Badge>
                    )}
                  </div>
                </div>

                <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                  {tablas.map((t) => (
                    <div
                      key={t.tabla}
                      className="flex items-baseline justify-between gap-2 text-sm"
                    >
                      <span className="truncate text-muted-foreground">{t.etiqueta}</span>
                      <span
                        className={
                          seBorra(t) && t.filas > 0
                            ? 'font-mono text-xs tabular-nums text-destructive'
                            : 'font-mono text-xs tabular-nums'
                        }
                      >
                        {t.filas}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* ================= Respaldo ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldCheck className="size-4" />
            Respaldo
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Descargar una copia de todo</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Un archivo JSON con clientes, equipos, órdenes, inventario, ventas,
                garantías, configuración y cuentas de usuario. Guárdalo antes de limpiar:
                es lo único que permite volver atrás.
              </p>
            </div>

            <Button
              size="sm"
              loading={respaldar.isPending}
              onClick={() => respaldar.mutate()}
              className="shrink-0"
            >
              <Download />
              Descargar respaldo
            </Button>
          </div>

          <div className="flex gap-2.5 rounded-md border border-sky-500/30 bg-sky-500/[0.05] p-3">
            <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              El respaldo incluye los datos de la base, no los archivos subidos (fotos de
              evidencia y firmas). Trátalo como información confidencial: trae los datos
              de contacto de los clientes.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* ================= Limpieza ================= */}

      <Card className="border-destructive/40">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Eraser className="size-4 text-destructive" />
            Limpiar los datos
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Borra los datos y deja las cuentas de usuario intactas, para que puedas seguir
            entrando. Los consecutivos de órdenes y ventas vuelven a empezar en uno.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-2.5">
            <Opcion
              id="incluir-configuracion"
              checked={Boolean(opciones.incluirConfiguracion)}
              onChange={(valor) =>
                setOpciones((previas) => ({ ...previas, incluirConfiguracion: valor }))
              }
              titulo="Borrar también la configuración"
              detalle="Ajustes, plantillas de documentos, categorías de inventario y centro de ayuda. Tendrás que volver a crearlos a mano."
            />

            <Opcion
              id="conservar-auditoria"
              checked={Boolean(opciones.conservarAuditoria)}
              onChange={(valor) =>
                setOpciones((previas) => ({ ...previas, conservarAuditoria: valor }))
              }
              titulo="Conservar la auditoría"
              detalle="Mantiene el historial de quién hizo qué y el registro de errores."
            />

            <Opcion
              id="cerrar-sesiones"
              checked={Boolean(opciones.cerrarSesiones)}
              onChange={(valor) =>
                setOpciones((previas) => ({ ...previas, cerrarSesiones: valor }))
              }
              titulo="Cerrar todas las sesiones"
              detalle="Todo el mundo tendrá que iniciar sesión de nuevo, tú incluido."
            />
          </div>

          <Separator />

          <div className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/[0.05] p-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="space-y-1 text-xs leading-relaxed">
              <p className="font-medium text-destructive">
                {aBorrar === 1
                  ? 'Se borrará 1 registro y no hay vuelta atrás.'
                  : `Se borrarán ${aBorrar} registros y no hay vuelta atrás.`}
              </p>
              <p className="text-muted-foreground">
                Si todavía no descargaste el respaldo, hazlo antes de continuar. Se
                conservan {data.usuarios}{' '}
                {data.usuarios === 1 ? 'cuenta de usuario' : 'cuentas de usuario'}.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="frase-limpieza">
                Escribe <span className="font-mono font-semibold">{FRASE}</span> para
                confirmar
              </Label>
              <Input
                id="frase-limpieza"
                value={frase}
                autoComplete="off"
                placeholder={FRASE}
                onChange={(evento) => setFrase(evento.target.value)}
              />
            </div>

            <Button
              variant="destructive"
              disabled={!puedeLimpiar}
              loading={limpiar.isPending}
              onClick={() => limpiar.mutate()}
              className="shrink-0"
            >
              <Eraser />
              Limpiar ahora
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ================= Restauración ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Upload className="size-4" />
            Restaurar un respaldo
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Reemplaza todo el contenido de la base por el del archivo, cuentas incluidas.
            Si algo falla a mitad de camino, nada se cambia.
          </p>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="archivo-respaldo">Archivo de respaldo (.json)</Label>
              <Input
                id="archivo-respaldo"
                ref={archivoRef}
                type="file"
                accept=".json,application/json"
                onChange={(evento) => setArchivo(evento.target.files?.[0] ?? null)}
              />
            </div>

            <Button
              variant="outline"
              disabled={!archivo}
              loading={restaurar.isPending}
              onClick={() => archivo && restaurar.mutate(archivo)}
              className="shrink-0"
            >
              <Upload />
              Restaurar
            </Button>
          </div>

          {archivo && (
            <p className="text-xs text-muted-foreground">
              {archivo.name} · {(archivo.size / 1024 / 1024).toFixed(2)} MB
            </p>
          )}

          <div className="flex gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/[0.05] p-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Al restaurar se cierran todas las sesiones abiertas y las contraseñas
              vuelven a ser las que tenían cuando se generó el respaldo. Si tu cuenta no
              existía entonces, se conserva para que no te quedes fuera.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Opcion({
  id,
  checked,
  onChange,
  titulo,
  detalle,
}: {
  id: string;
  checked: boolean;
  onChange: (valor: boolean) => void;
  titulo: string;
  detalle: string;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border p-3">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(valor) => onChange(valor === true)}
        className="mt-0.5"
      />

      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {titulo}
        </Label>
        <p className="text-xs leading-relaxed text-muted-foreground">{detalle}</p>
      </div>
    </div>
  );
}
