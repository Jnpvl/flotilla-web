import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { todayLocalDay, nowLocalWallClock } from '../utils/local-datetime';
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
  requisicion: string;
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
  /** Solo datos de demostración del almacenamiento local. */
  esEjemplo?: boolean;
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
  | 'esEjemplo'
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
const EJEMPLO_VENDEDOR_ID = -1;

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
          return { nextId: parsed.nextId, items: parsed.items };
        }
      }
    } catch {
      // Almacenamiento corrupto: se reinicia con los datos de ejemplo.
    }
    const seeded = this.seedStore();
    this.writeStore(seeded);
    return seeded;
  }

  private writeStore(store: Store): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }

  private seedStore(): Store {
    const user = this.auth.user();
    const today = todayLocalDay();
    const year = yearOf(today);
    const lineas = (base: Array<[string, string, number, number]>): CotizacionLinea[] =>
      base.map(([codigo, descripcion, cantidad, precioUnitario]) => ({
        codigo,
        descripcion,
        unidad: 'PZA',
        marcaLinea: 'EJEMPLO',
        claveSat: '00000000',
        cantidad,
        precioUnitario,
        tasaIva: 16,
      }));

    const make = (
      id: number,
      diasAtras: number,
      vigenciaDias: number,
      razonSocial: string,
      vendedorId: number,
      vendedorNombre: string,
      partidas: Array<[string, string, number, number]>,
    ): Cotizacion => {
      const fecha = addDays(today, -diasAtras);
      const items = lineas(partidas);
      return {
        id,
        folio: formatFolio(year, id),
        fecha,
        vigenciaDias,
        validaHasta: addDays(fecha, vigenciaDias),
        cliente: {
          codigo: `EJ-${String(id).padStart(3, '0')}`,
          razonSocial,
          rfc: 'XAXX010101000',
          clasificacion: 'EJEMPLO',
          direccion: 'Calle de Ejemplo 123, Col. Centro, C.P. 00000',
          telefono: '0000000000',
          correo: 'ejemplo@example.com',
          ciudad: 'Ciudad de ejemplo',
          estado: 'Estado de ejemplo',
        },
        atencionA: '',
        atencionContacto: '',
        lugarEntrega: '',
        requisicion: '',
        zonaVendedor: vendedorNombre,
        moneda: 'MXN',
        condicionesPago: 'Contado',
        tiempoEntrega: '',
        elaboro: vendedorNombre,
        observaciones: '',
        lineas: items,
        total: calcTotales(items).total,
        vendedorId,
        vendedorNombre,
        esEjemplo: true,
        createdAt: `${fecha} 09:00:00.000`,
        updatedAt: `${fecha} 09:00:00.000`,
      };
    };

    const ownerId = user?.id ?? EJEMPLO_VENDEDOR_ID;
    const ownerName = user?.nombre ?? 'Vendedor de ejemplo';
    const items = [
      make(1, 3, 15, 'Cliente de Ejemplo, S.A. de C.V.', ownerId, ownerName, [
        ['EJ-0001', 'Producto de ejemplo A', 10, 125.5],
        ['EJ-0002', 'Producto de ejemplo B', 4, 310],
      ]),
      make(2, 30, 15, 'Clínica Demo del Norte', ownerId, ownerName, [
        ['EJ-0003', 'Producto de ejemplo C', 24, 48.9],
      ]),
      make(
        3,
        5,
        30,
        'Distribuidora Demo del Pacífico',
        EJEMPLO_VENDEDOR_ID,
        'Vendedor de ejemplo',
        [['EJ-0004', 'Producto de ejemplo D', 100, 19.9]],
      ),
    ];
    return { nextId: items.length + 1, items };
  }
}
