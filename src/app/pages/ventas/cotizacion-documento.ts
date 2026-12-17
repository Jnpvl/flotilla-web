import { Component, computed, input } from '@angular/core';
import type { Cotizacion } from '../../services/cotizacion.service';
import {
  EJECUTIVO_PIE,
  calcTotales,
  cotizacionNotas,
  formatMoney,
  formatNumber,
  importeLinea,
} from '../../utils/cotizacion';
import { formatWallClockDay } from '../../utils/local-datetime';

/** Documento de cotización con el diseño del PDF; se imprime con @media print. */
@Component({
  selector: 'app-cotizacion-documento',
  templateUrl: './cotizacion-documento.html',
})
export class CotizacionDocumento {
  readonly cotizacion = input.required<Cotizacion>();

  readonly totales = computed(() => calcTotales(this.cotizacion().lineas));
  readonly notas = computed(() => cotizacionNotas(this.cotizacion().validaHasta));
  readonly ejecutivoPie = EJECUTIVO_PIE;

  money(value: number): string {
    return formatMoney(value, this.cotizacion().moneda);
  }

  num(value: number): string {
    return formatNumber(value);
  }

  importe(linea: Cotizacion['lineas'][number]): number {
    return importeLinea(linea);
  }

  day(value: string | null | undefined): string {
    return formatWallClockDay(value);
  }
}
