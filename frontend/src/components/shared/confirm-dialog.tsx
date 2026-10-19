import { useState, type ReactNode } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface ConfirmDialogProps {
  trigger: ReactNode;
  title: string;
  /**
   * Debe decir qué va a pasar exactamente, incluidos los efectos
   * colaterales: devolver inventario, anular garantías, cerrar sesiones.
   */
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

/**
 * Confirmación para acciones difíciles de deshacer.
 *
 * El diálogo queda abierto mientras la operación corre, para que el
 * usuario no crea que terminó antes de tiempo.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [abierto, setAbierto] = useState(false);
  const [procesando, setProcesando] = useState(false);

  const confirmar = async (evento: React.MouseEvent) => {
    // Se evita el cierre automático: primero debe terminar la operación.
    evento.preventDefault();
    setProcesando(true);

    try {
      await onConfirm();
      setAbierto(false);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <AlertDialog open={abierto} onOpenChange={setAbierto}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={procesando}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            onClick={confirmar}
            disabled={procesando}
          >
            {procesando ? 'Procesando…' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
