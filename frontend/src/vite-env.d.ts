/// <reference types="vite/client" />

/**
 * Variables de entorno del cliente.
 *
 * Solo las que llevan el prefijo VITE_ llegan al navegador. Tipar sus
 * nombres evita las erratas silenciosas, que en el cliente no fallan al
 * compilar: simplemente llegan como `undefined`.
 */
interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_API_PROXY_TARGET: string;
  readonly VITE_PORT: string;
  readonly VITE_APP_NAME: string;
  readonly VITE_CURRENCY: string;
  readonly VITE_BOARD_REFRESH_SECONDS: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
