import { HttpErrorResponse } from '@angular/common/http';

/** Mensaje del API (`{ message }`) o uno genérico si no hay conexión/respuesta útil. */
export function httpErrorMessage(err: unknown, fallback = 'Ocurrió un error'): string {
  if (err instanceof HttpErrorResponse) {
    if (typeof err.error?.message === 'string') return err.error.message;
    if (err.status === 0) return 'No hay conexión con el servidor';
  }
  return fallback;
}
