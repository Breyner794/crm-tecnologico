import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';

import type { ApiErrorBody } from '@/types';

const API_URL = import.meta.env.VITE_API_URL ?? '/api/v1';

/**
 * Error normalizado de la API.
 *
 * El backend ya devuelve mensajes pensados para mostrarse, así que se
 * respetan tal cual en lugar de inventar textos genéricos en el cliente.
 */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly fieldErrors: string[];
  readonly incidentId?: string;
  readonly requestId?: string;

  constructor(body: Partial<ApiErrorBody>, fallback = 'Ocurrió un error inesperado') {
    super(body.message || fallback);
    this.name = 'ApiError';
    this.statusCode = body.statusCode ?? 0;
    this.fieldErrors = body.errors ?? [];
    this.incidentId = body.incidentId;
    this.requestId = body.requestId;
  }

  /** true cuando el problema es de credenciales y no del dato enviado. */
  get isAuthError(): boolean {
    return this.statusCode === 401;
  }

  get isForbidden(): boolean {
    return this.statusCode === 403;
  }

  get isNotFound(): boolean {
    return this.statusCode === 404;
  }

  get isConflict(): boolean {
    return this.statusCode === 409;
  }

  /** Fallo de infraestructura: tiene sentido reintentar. */
  get isServerError(): boolean {
    return this.statusCode >= 500;
  }
}

// ---------------------------------------------------------------------
//  Token de acceso en memoria
//
//  Deliberadamente NO se guarda en localStorage: cualquier script
//  inyectado podría leerlo. El token de refresco vive en una cookie
//  httpOnly que el JavaScript de la página no puede tocar, y al recargar
//  se obtiene un token de acceso nuevo con esa cookie.
// ---------------------------------------------------------------------

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** La capa de sesión registra aquí qué hacer cuando la sesión caduca. */
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

// ---------------------------------------------------------------------
//  Instancia
// ---------------------------------------------------------------------

export const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 30_000,
  // Necesario para que viaje la cookie httpOnly del token de refresco.
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// ---------------------------------------------------------------------
//  Renovación automática
//
//  Si varias peticiones fallan a la vez con 401, solo una llama a
//  /auth/refresh y las demás esperan ese resultado. Sin esta cola, diez
//  peticiones simultáneas provocarían diez rotaciones de token, y la
//  detección de reutilización del backend cerraría la sesión.
// ---------------------------------------------------------------------

let refreshing: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (refreshing) return refreshing;

  refreshing = axios
    .post<{ accessToken: string; refreshToken: string }>(
      `${API_URL}/auth/refresh`,
      {},
      { withCredentials: true },
    )
    .then((response) => {
      const nuevo = response.data.accessToken;
      setAccessToken(nuevo);
      return nuevo;
    })
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
}

/** Rutas en las que un 401 es la respuesta esperada, no una sesión caducada. */
const RUTAS_SIN_RENOVACION = [
  '/auth/login',
  '/auth/refresh',
  '/auth/recuperar',
  '/auth/verificar-correo',
];

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as InternalAxiosRequestConfig & { _retried?: boolean };

    // --- Sin respuesta del servidor ---
    if (!error.response) {
      const esTimeout = error.code === 'ECONNABORTED';

      throw new ApiError(
        {
          statusCode: 0,
          message: esTimeout
            ? 'El servidor tardó demasiado en responder. Revisa tu conexión y vuelve a intentarlo.'
            : 'No se pudo contactar al servidor. Comprueba que la API esté funcionando.',
          error: esTimeout ? 'Timeout' : 'NetworkError',
        },
      );
    }

    const { status, data } = error.response;
    const url = original?.url ?? '';
    const esRutaDeAuth = RUTAS_SIN_RENOVACION.some((ruta) => url.includes(ruta));

    // --- Token caducado: renovar y repetir una sola vez ---
    if (status === 401 && !original?._retried && !esRutaDeAuth) {
      original._retried = true;

      try {
        const nuevoToken = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${nuevoToken}`;
        return api.request(original);
      } catch {
        // La renovación falló: la sesión terminó de verdad.
        setAccessToken(null);
        onUnauthorized?.();

        throw new ApiError({
          statusCode: 401,
          message: 'Tu sesión expiró. Vuelve a iniciar sesión.',
          error: 'Unauthorized',
        });
      }
    }

    if (status === 401 && !esRutaDeAuth) {
      setAccessToken(null);
      onUnauthorized?.();
    }

    throw new ApiError(data ?? { statusCode: status });
  },
);

// ---------------------------------------------------------------------
//  Atajos
// ---------------------------------------------------------------------

export async function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const { data } = await api.get<T>(url, { params });
  return data;
}

export async function post<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await api.post<T>(url, body);
  return data;
}

export async function patch<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await api.patch<T>(url, body);
  return data;
}

export async function put<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await api.put<T>(url, body);
  return data;
}

export async function del<T>(url: string): Promise<T> {
  const { data } = await api.delete<T>(url);
  return data;
}

/** Descarga un archivo (PDF, Excel) respetando el nombre que envía la API. */
export async function download(
  url: string,
  nombrePorDefecto: string,
  params?: Record<string, unknown>,
): Promise<void> {
  const response = await api.get(url, { params, responseType: 'blob' });

  const disposicion = response.headers['content-disposition'] as string | undefined;
  const coincidencia = disposicion?.match(/filename="?([^"]+)"?/);
  const nombre = coincidencia?.[1] ?? nombrePorDefecto;

  const enlace = document.createElement('a');
  const objeto = URL.createObjectURL(response.data as Blob);

  enlace.href = objeto;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();

  // Se libera el objeto: si no, el blob queda en memoria del navegador.
  document.body.removeChild(enlace);
  URL.revokeObjectURL(objeto);
}

/** Abre un documento en una pestaña nueva, para revisarlo antes de imprimir. */
export async function openInNewTab(url: string): Promise<void> {
  const response = await api.get(url, { responseType: 'blob' });
  const objeto = URL.createObjectURL(response.data as Blob);

  window.open(objeto, '_blank', 'noopener,noreferrer');

  // Se revoca con retardo: si se hace de inmediato, la pestaña nueva
  // puede no haber terminado de cargar el documento.
  setTimeout(() => URL.revokeObjectURL(objeto), 60_000);
}

export async function uploadFile(
  file: File,
  carpeta: 'evidencias' | 'documentacion' | 'firmas',
  referencia?: string,
): Promise<{
  url: string;
  path: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const formulario = new FormData();
  formulario.append('file', file);

  const { data } = await api.post('/files/subir', formulario, {
    params: { carpeta, referencia },
    headers: { 'Content-Type': 'multipart/form-data' },
    // Los vídeos de evidencia pueden tardar más que el límite normal.
    timeout: 120_000,
  });

  return data;
}
