import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { nowLocalWallClock } from '../utils/local-datetime';
import {
  type CotizacionLinea,
  addDays,
  calcTotales,
  formatFolio,
  parseFolio,
  yearOf,
} from '../utils/cotizacion';
import { AuthService } from './auth.service';

export type CotizacionCliente = {
  codigo: string;
  razonSocial: string;
  rfc: string;
  clasificacion: string;
  direccion: string;
  telefono: string;
  correo: string;
  ciudad: string;
  estado: string;
};

export type Cotizacion = {
  id: number;
  /** COT-AAAA-NNNN, global y reinicia cada año. */
  folio: string;
  fecha: string;
  vigenciaDias: number;
  validaHasta: string;
  cliente: CotizacionCliente;
  atencionA: string;
  atencionContacto: string;
  lugarEntrega: string;
  zonaVendedor: string;
  moneda: string;
  condicionesPago: string;
  tiempoEntrega: string;
  elaboro: string;
  observaciones: string;
  lineas: CotizacionLinea[];
  /** Total con IVA; el backend lo calculará, aquí se guarda para el listado. */
  total: number;
  vendedorId: number;
  vendedorNombre: string;
  createdAt: string;
  updatedAt: string;
};

/** Lo que captura el usuario; folio, totales y dueño los asigna el servicio. */
export type CotizacionInput = Omit<
  Cotizacion,
  | 'id'
  | 'folio'
  | 'validaHasta'
  | 'total'
  | 'vendedorId'
  | 'vendedorNombre'
  | 'createdAt'
  | 'updatedAt'
>;

export type CotizacionListParams = {
  q?: string;
  vendedorId?: number;
};

type Store = {
  nextId: number;
  items: Cotizacion[];
};

const STORAGE_KEY = 'flotilla.cotizaciones.v1';

/**
 * Persistencia temporal en localStorage.
 * Mantiene firmas con Observable y reglas de acceso (admin todo, vendedor lo
 * suyo) para sustituirlo por HTTP sin tocar las páginas.
 */
@Injectable({ providedIn: 'root' })
export class CotizacionService {
  private readonly auth = inject(AuthService);

  list(params?: CotizacionListParams): Observable<Cotizacion[]> {
    const store = this.readStore();
    const q = params?.q?.trim().toLowerCase() ?? '';
    const items = store.items
      .filter((c) => this.canAccess(c))
      .filter((c) => (params?.vendedorId != null ? c.vendedorId === params.vendedorId : true))
      .filter((c) =>
        q
          ? [c.folio, c.cliente.razonSocial, c.cliente.codigo, c.cliente.rfc]
              .join(' ')
              .toLowerCase()
              .includes(q)
          : true,
      )
      .sort((a, b) => b.id - a.id);
    return of(items);
  }

  getById(id: number): Observable<Cotizacion> {
    const found = this.readStore().items.find((c) => c.id === id);
    if (!found || !this.canAccess(found)) {
      return throwError(() => new Error('Cotización no encontrada'));
    }
    return of(found);
  }

  create(input: CotizacionInput): Observable<Cotizacion> {
    const user = this.auth.user();
    if (!user) return throwError(() => new Error('No autorizado'));

    const store = this.readStore();
    const now = nowLocalWallClock();
    const cotizacion: Cotizacion = {
      ...input,
      id: store.nextId,
      folio: this.nextFolio(store, yearOf(input.fecha)),
      validaHasta: addDays(input.fecha, input.vigenciaDias),
      total: calcTotales(input.lineas).total,
      vendedorId: user.id,
      vendedorNombre: user.nombre,
      createdAt: now,
      updatedAt: now,
    };
    store.nextId += 1;
    store.items.push(cotizacion);
    this.writeStore(store);
    return of(cotizacion);
  }

  update(id: number, input: CotizacionInput): Observable<Cotizacion> {
    const store = this.readStore();
    const index = store.items.findIndex((c) => c.id === id);
    const current = store.items[index];
    if (!current || !this.canAccess(current)) {
      return throwError(() => new Error('Cotización no encontrada'));
    }

    const updated: Cotizacion = {
      ...current,
      ...input,
      validaHasta: addDays(input.fecha, input.vigenciaDias),
      total: calcTotales(input.lineas).total,
      updatedAt: nowLocalWallClock(),
    };
    store.items[index] = updated;
    this.writeStore(store);
    return of(updated);
  }

  remove(id: number): Observable<void> {
    const store = this.readStore();
    const current = store.items.find((c) => c.id === id);
    if (!current || !this.canAccess(current)) {
      return throwError(() => new Error('Cotización no encontrada'));
    }
    store.items = store.items.filter((c) => c.id !== id);
    this.writeStore(store);
    return of(undefined);
  }

  private canAccess(cotizacion: Cotizacion): boolean {
    const user = this.auth.user();
    if (!user) return false;
    if (user.rol === 'admin') return true;
    return user.rol === 'vendedor' && cotizacion.vendedorId === user.id;
  }

  private nextFolio(store: Store, year: number): string {
    let max = 0;
    for (const item of store.items) {
      const parsed = parseFolio(item.folio);
      if (parsed && parsed.year === year && parsed.seq > max) max = parsed.seq;
    }
    return formatFolio(year, max + 1);
  }

  private readStore(): Store {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Store>;
        if (Array.isArray(parsed.items) && typeof parsed.nextId === 'number') {
          // Versiones previas sembraban cotizaciones de demostración (esEjemplo).
          const items = parsed.items.filter((c) => !(c as { esEjemplo?: boolean }).esEjemplo);
          return { nextId: parsed.nextId, items };
        }
      }
    } catch {
      // Almacenamiento corrupto: se empieza vacío.
    }
    return { nextId: 1, items: [] };
  }

  private writeStore(store: Store): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }
}
