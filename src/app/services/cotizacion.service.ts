import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import type { CotizacionLinea } from '../utils/cotizacion';
import { ApiClient } from './api-client';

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

export type CotizacionResumen = {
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
  subtotal: number;
  importeTasa16: number;
  importeTasa0: number;
  iva16: number;
  total: number;
  vendedorId: number;
  vendedorNombre: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CotizacionListItem = CotizacionResumen & { partidas: number };

export type Cotizacion = CotizacionResumen & { lineas: CotizacionLinea[] };

/** Lo que captura el usuario; folio, totales, vendedor y "elaboró" los asigna el servidor. */
export type CotizacionInput = {
  fecha: string;
  vigenciaDias: number;
  cliente: Pick<
    CotizacionCliente,
    'codigo' | 'direccion' | 'telefono' | 'correo' | 'ciudad' | 'estado'
  >;
  atencionA: string;
  atencionContacto: string;
  lugarEntrega: string;
  zonaVendedor: string;
  moneda: string;
  condicionesPago: string;
  tiempoEntrega: string;
  observaciones: string;
  lineas: CotizacionLinea[];
};

export type CotizacionListResult = {
  items: CotizacionListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type CotizacionListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  vendedorId?: number;
  vigencia?: 'vigente' | 'vencida';
};

@Injectable({ providedIn: 'root' })
export class CotizacionService {
  private readonly api = inject(ApiClient);

  list(params?: CotizacionListParams): Observable<CotizacionListResult> {
    return this.api.get<CotizacionListResult>('/cotizaciones', {
      params: {
        ...(params?.page != null ? { page: params.page } : {}),
        ...(params?.pageSize != null ? { pageSize: params.pageSize } : {}),
        ...(params?.q ? { q: params.q } : {}),
        ...(params?.vendedorId != null ? { vendedorId: params.vendedorId } : {}),
        ...(params?.vigencia ? { vigencia: params.vigencia } : {}),
      },
    });
  }

  getById(id: number): Observable<Cotizacion> {
    return this.api.get<Cotizacion>(`/cotizaciones/${id}`);
  }

  create(input: CotizacionInput): Observable<Cotizacion> {
    return this.api.post<Cotizacion>('/cotizaciones', input);
  }

  update(id: number, input: CotizacionInput): Observable<Cotizacion> {
    return this.api.put<Cotizacion>(`/cotizaciones/${id}`, input);
  }

  /** Descarga el PDF generado en el API (mismo documento que mobile). */
  async downloadPdf(id: number, folio: string): Promise<void> {
    const blob = await firstValueFrom(this.api.getBlob(`/cotizaciones/${id}/pdf`));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${folio || `cotizacion-${id}`}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
