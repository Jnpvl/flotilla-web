import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ApiClient } from './api-client';

export type CatalogItem = {
  codigo: string;
  nombre: string;
};

export type CatalogAgente = {
  id: number;
  codigo: string;
  nombre: string;
  /** Clasificación 1 del agente en Contpaq (zona de venta). */
  zona: string;
};

export type CatalogClienteDetalle = {
  codigo: string;
  nombre: string;
  rfc: string;
  clasificacion: string;
  direccion: {
    calle: string;
    numeroExterior: string;
    numeroInterior: string;
    colonia: string;
    codigoPostal: string;
    municipio: string;
    ciudad: string;
    estado: string;
    pais: string;
    texto: string;
  };
  telefono: string;
  correo: string;
  /** Clave SAT de la moneda (MXN, USD…); vacío si Contpaq no la define. */
  moneda: string;
  diasCredito: number;
  listaPrecio: number;
  agente: {
    id: number | null;
    codigo: string;
    nombre: string;
    zona: string;
  };
};

export type CatalogProductoDetalle = {
  codigo: string;
  nombre: string;
  descripcion: string;
  unidad: string;
  marcaLinea: string;
  claveSat: string;
  /** CIMPUESTO1 en porcentaje, sin interpretar (16, 0…). */
  tasaIva: number;
  /**
   * Precio de la lista de precios del cliente, tal cual está en Contpaq.
   * Pendiente confirmar si incluye IVA. null si la lista no tiene precio.
   */
  precio: number | null;
  listaPrecio: number;
  /** Existencia en almacenes vendibles; null si el producto no controla existencias. */
  existencia: number | null;
};

export type FacturaPartida = {
  codigoProducto: string;
  producto: string;
  cantidad: number;
  precioUnitario: number;
  totalPartida: number;
  entregado?: boolean;
};

export type FacturaDocumento = {
  idDocumento: number;
  factura: number;
  serie: string;
  fechaDocumento: string | null;
  totalFactura: number;
  uuid: string;
  fechaTimbrado: string | null;
  horaTimbrado: string | null;
  estadoTimbrado: number | null;
  idCliente: number | null;
  codigoCliente: string;
  cliente: string;
  rfc: string;
  partidas: FacturaPartida[];
};

type CatalogListResponse<T> = {
  items: T[];
};

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private readonly api = inject(ApiClient);

  searchClientes(
    q: string,
    limit = 8,
    agenteId?: number,
  ): Observable<CatalogItem[]> {
    const params: Record<string, string | number> = { q, limit };
    if (agenteId != null && agenteId > 0) {
      params['agenteId'] = agenteId;
    }
    return this.api
      .get<CatalogListResponse<CatalogItem>>('/catalogos/clientes', { params })
      .pipe(
        map((res) => res.items ?? []),
        catchError(() => of([])),
      );
  }

  searchProductos(q: string, limit = 8): Observable<CatalogItem[]> {
    return this.api
      .get<CatalogListResponse<CatalogItem>>('/catalogos/productos', {
        params: { q, limit },
      })
      .pipe(
        map((res) => res.items ?? []),
        catchError(() => of([])),
      );
  }

  /** Ficha del cliente; null si no existe o no pertenece al agente del vendedor. */
  getCliente(codigo: string): Observable<CatalogClienteDetalle | null> {
    return this.api
      .get<CatalogClienteDetalle>(
        `/catalogos/clientes/${encodeURIComponent(codigo)}`,
      )
      .pipe(catchError(() => of(null)));
  }

  /** Ficha del producto con el precio de la lista del cliente (si se indica). */
  getProducto(
    codigo: string,
    clienteCodigo?: string | null,
  ): Observable<CatalogProductoDetalle | null> {
    return this.api
      .get<CatalogProductoDetalle>(
        `/catalogos/productos/${encodeURIComponent(codigo)}`,
        clienteCodigo ? { params: { clienteCodigo } } : undefined,
      )
      .pipe(catchError(() => of(null)));
  }

  listAgentes(): Observable<CatalogAgente[]> {
    return this.api
      .get<CatalogListResponse<CatalogAgente>>('/catalogos/agentes')
      .pipe(
        map((res) => res.items ?? []),
        catchError(() => of([])),
      );
  }

  lookupFactura(folio: number): Observable<FacturaDocumento[]> {
    return this.api
      .get<CatalogListResponse<FacturaDocumento>>('/catalogos/facturas', {
        params: { folio },
      })
      .pipe(map((res) => res.items ?? []));
  }
}
