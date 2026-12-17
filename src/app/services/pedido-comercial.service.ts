import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from './api-client';

export type PedidoComercialEstatus =
  | 'borrador'
  | 'capturado'
  | 'en_facturacion'
  | 'prefacturado'
  | 'facturado';

export type PedidoComercialBackorder = {
  codigo: string;
  nombre: string;
  cantidadSolicitada: number;
  cantidadNegada: number;
  /** Existencia que había al guardar el pedido. */
  existencia: number;
};

export type BackorderResumenItem = {
  id: number;
  pedidoId: number;
  vendedorId: number;
  clienteNombre: string;
  codigo: string;
  nombre: string;
  cantidadNegada: number;
  fechaPedido: string;
  existenciaActual: number | null;
  alcanza: boolean;
  disponibleAt: string | null;
  contactadoAt: string | null;
};

export type BackorderAviso = {
  id: number;
  pedidoId: number;
  clienteNombre: string;
  codigo: string;
  nombre: string;
  cantidadNegada: number;
  disponibleAt: string;
};

export type BackorderResumen = {
  dias: number;
  desde: string;
  items: BackorderResumenItem[];
};

export type PedidoComercial = {
  id: number;
  clienteNombre: string;
  clienteCodigo: string | null;
  detalle: string | null;
  fechaPedido: string;
  estatus: PedidoComercialEstatus;
  vendedorId: number;
  vendedorNombre: string | null;
  createdAt: string;
  updatedAt: string;
  capturadoAt: string | null;
  prefacturadoAt: string | null;
  facturadoAt: string | null;
  requiereRevision: boolean;
  modificadoEnPrefacturaAt: string | null;
  backorders: PedidoComercialBackorder[];
};

export type PedidoComercialListResult = {
  items: PedidoComercial[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type CreatePedidoComercialPayload = {
  clienteNombre: string;
  clienteCodigo?: string | null;
  detalle?: string | null;
  fechaPedido: string;
  estatus?: PedidoComercialEstatus;
  vendedorId?: number;
};

export type UpdatePedidoComercialPayload = {
  clienteNombre?: string;
  clienteCodigo?: string | null;
  detalle?: string | null;
  fechaPedido?: string;
  estatus?: PedidoComercialEstatus;
  /** Confirma revisión de productos del vendedor (si requiereRevision). */
  ackRevision?: boolean;
};

@Injectable({ providedIn: 'root' })
export class PedidoComercialService {
  private readonly api = inject(ApiClient);

  list(params?: {
    page?: number;
    pageSize?: number;
    estatus?: string;
    q?: string;
    vendedorId?: number;
  }): Observable<PedidoComercialListResult> {
    return this.api.get<PedidoComercialListResult>('/pedidos-comerciales', {
      params: {
        ...(params?.page != null ? { page: params.page } : {}),
        ...(params?.pageSize != null ? { pageSize: params.pageSize } : {}),
        ...(params?.estatus ? { estatus: params.estatus } : {}),
        ...(params?.q ? { q: params.q } : {}),
        ...(params?.vendedorId != null ? { vendedorId: params.vendedorId } : {}),
      },
    });
  }

  create(payload: CreatePedidoComercialPayload): Observable<PedidoComercial> {
    return this.api.post<PedidoComercial>('/pedidos-comerciales', payload);
  }

  getById(id: number): Observable<PedidoComercial> {
    return this.api.get<PedidoComercial>(`/pedidos-comerciales/${id}`);
  }

  update(
    id: number,
    payload: UpdatePedidoComercialPayload,
  ): Observable<PedidoComercial> {
    return this.api.put<PedidoComercial>(`/pedidos-comerciales/${id}`, payload);
  }

  existenciasDisponibles(
    codigos: string[],
    excluirPedidoId?: number | null,
  ): Observable<
    { codigo: string; existencia: number | null; apartado: number; disponible: number | null }[]
  > {
    return this.api.get('/pedidos-comerciales/existencias-disponibles', {
      params: {
        codigos: codigos.join(','),
        ...(excluirPedidoId != null ? { excluirPedidoId } : {}),
      },
    });
  }

  backordersResumen(dias = 30): Observable<BackorderResumen> {
    return this.api.get<BackorderResumen>('/pedidos-comerciales/backorders/resumen', {
      params: { dias },
    });
  }

  backordersAvisos(): Observable<BackorderAviso[]> {
    return this.api.get<BackorderAviso[]>('/pedidos-comerciales/backorders/avisos');
  }

  marcarBackorderDisponible(id: number, disponible: boolean): Observable<void> {
    return this.api.patch<void>(`/pedidos-comerciales/backorders/${id}/disponible`, {
      disponible,
    });
  }

  marcarBackorderContactado(id: number): Observable<void> {
    return this.api.patch<void>(`/pedidos-comerciales/backorders/${id}/contactado`);
  }

  remove(id: number): Observable<void> {
    return this.api.delete<void>(`/pedidos-comerciales/${id}`);
  }
}
