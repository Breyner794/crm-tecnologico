import { useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import { toast } from 'sonner';

import { documentsApi } from '@/api';
import { formatDateTime, formatMoney } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  HistoryBranches,
  type Hito,
  type Rama,
} from '@/components/orders/history-branches';
import type { ServiceOrder } from '@/types';

type Tipo = 'ingreso' | 'salida';

/**
 * Pestaña Documentos.
 *
 * Cada entrega es un punto de control con sus dos formatos: el ingreso
 * con que entró el equipo y la salida con que se fue. El servicio
 * original va en el tronco y cada garantía en su rama, igual que en el
 * Historial, para que se vea qué documento corresponde a qué vuelta.
 */
export function OrderDocumentsTab({ order }: { order: ServiceOrder }) {
  const casos = [...order.warrantyCases].sort((a, b) => a.sequence - b.sequence);

  const tronco: Hito[] = [
    {
      key: 'ingreso',
      titulo: 'Formato de ingreso',
      meta: `Equipo recibido el ${formatDateTime(order.receivedAt)}`,
      detalle: <Acciones order={order} tipo="ingreso" />,
    },
    {
      key: 'salida',
      titulo: 'Formato de salida',
      meta: [
        order.deliveredAt
          ? `Entregado el ${formatDateTime(order.deliveredAt)}`
          : 'Pendiente de entrega',
        `Total ${formatMoney(order.totalCost, order.currency)}`,
      ].join(' · '),
      detalle: <Acciones order={order} tipo="salida" />,
    },
  ];

  const ramas: Rama[] = casos.map((caso) => ({
    key: caso.id,
    sequence: caso.sequence,
    abierta: caso.status === 'OPEN',
    subtitulo: `Reingresó el ${formatDateTime(caso.openedAt)}`,
    hitos: [
      {
        key: 'ingreso',
        titulo: 'Formato de ingreso — garantía',
        meta: 'La falla es el motivo con que se reabrió la orden',
        detalle: <Acciones order={order} tipo="ingreso" garantia={caso.sequence} />,
      },
      {
        key: 'salida',
        titulo: 'Formato de salida — garantía',
        meta: [
          caso.resolvedAt
            ? `Entregada el ${formatDateTime(caso.resolvedAt)}`
            : 'Pendiente de entrega',
          caso.surchargeTotal > 0
            ? `Excedente ${formatMoney(caso.surchargeTotal, order.currency)}`
            : 'Sin cargo',
        ].join(' · '),
        detalle: <Acciones order={order} tipo="salida" garantia={caso.sequence} />,
      },
    ],
  }));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <FileText className="size-4" />
          Documentos
        </CardTitle>
        <CardDescription>
          {casos.length > 0
            ? 'Un ingreso y una salida por cada vez que el equipo pasó por el taller: el servicio original y cada garantía.'
            : 'El ingreso se entrega al recibir el equipo y la salida al retirarlo.'}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <HistoryBranches
          tronco={tronco}
          ramas={ramas}
          etiquetaTronco="Servicio original"
        />
      </CardContent>
    </Card>
  );
}

function Acciones({
  order,
  tipo,
  garantia,
}: {
  order: ServiceOrder;
  tipo: Tipo;
  garantia?: number;
}) {
  const [ocupado, setOcupado] = useState<'ver' | 'descargar' | null>(null);

  const ejecutar = async (accion: 'ver' | 'descargar') => {
    setOcupado(accion);
    try {
      if (tipo === 'ingreso') {
        await (accion === 'ver'
          ? documentsApi.openIntake(order.id, garantia)
          : documentsApi.downloadIntake(order.id, order.orderNumber, garantia));
      } else {
        await (accion === 'ver'
          ? documentsApi.openOrder(order.id, garantia)
          : documentsApi.downloadOrder(order.id, order.orderNumber, garantia));
      }
    } catch {
      toast.error('No se pudo generar el documento');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        loading={ocupado === 'ver'}
        onClick={() => void ejecutar('ver')}
      >
        <Eye />
        Ver
      </Button>
      <Button
        variant="ghost"
        size="sm"
        loading={ocupado === 'descargar'}
        onClick={() => void ejecutar('descargar')}
      >
        <Download />
        Descargar
      </Button>
    </div>
  );
}
