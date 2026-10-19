import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';

import { App } from './App';
import { queryClient } from './lib/query-client';
import { TooltipProvider } from './components/ui/primitives';
import './styles/globals.css';

const contenedor = document.getElementById('root');

if (!contenedor) {
  throw new Error('No se encontró el elemento #root en index.html');
}

createRoot(contenedor).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <TooltipProvider delayDuration={300}>
          <App />
          <Toaster
            position="top-right"
            richColors
            closeButton
            // Los mensajes de error necesitan tiempo para leerse: suelen
            // explicar qué hacer a continuación.
            duration={5000}
            toastOptions={{ classNames: { toast: 'text-sm' } }}
          />
        </TooltipProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
