export type TasaIva = 16 | 0;

export type CotizacionLinea = {
  codigo: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  /** Texto libre cuando no hay existencia ("3 semanas"); vacío = aplica el tiempo de entrega de la cotización. */
  tiempoEntrega: string;
  /** Precio unitario capturado en la cotización (editable). */
  precioUnitario: number;
  tasaIva: TasaIva;
};

export type CotizacionTotales = {
  partidas: number;
  piezas: number;
  subtotal: number;
  importeTasa16: number;
  importeTasa0: number;
  iva16: number;
  total: number;
};

export const TASAS_IVA: readonly TasaIva[] = [16, 0];

export const MONEDAS_BASE: readonly string[] = ['MXN', 'USD'];

export const VIGENCIA_DIAS_DEFAULT = 15;

/** Condiciones comerciales del pie; la vigencia se completa con la fecha "válida hasta". */
export function cotizacionNotas(validaHasta: string): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(validaHasta.trim());
  const fecha = match ? `${match[3]}/${match[2]}/${match[1]}` : '___';
  return [
    `Precios en moneda nacional. Vigencia de la cotización hasta el ${fecha}.`,
    'Precios sujetos a disponibilidad de inventario al momento de confirmar el pedido.',
    'Los productos con tasa 0% de IVA se indican en la columna IVA; el resto causa IVA al 16%.',
    'Para facturación se requiere constancia de situación fiscal, uso de CFDI y forma de pago.',
    'Cambios o devoluciones únicamente en empaque original y dentro de los 5 días posteriores a la entrega.',
    'Existencias al día de la cotización.',
  ];
}

export const EJECUTIVO_PIE = 'Ejecutivo de ventas · PROMACSON, S.A. DE C.V.';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function importeLinea(linea: Pick<CotizacionLinea, 'cantidad' | 'precioUnitario'>): number {
  return round2((Number(linea.cantidad) || 0) * (Number(linea.precioUnitario) || 0));
}

export function calcTotales(lineas: readonly CotizacionLinea[]): CotizacionTotales {
  let piezas = 0;
  let importeTasa16 = 0;
  let importeTasa0 = 0;
  for (const linea of lineas) {
    piezas += Number(linea.cantidad) || 0;
    const importe = importeLinea(linea);
    if (linea.tasaIva === 16) importeTasa16 += importe;
    else importeTasa0 += importe;
  }
  importeTasa16 = round2(importeTasa16);
  importeTasa0 = round2(importeTasa0);
  const subtotal = round2(importeTasa16 + importeTasa0);
  const iva16 = round2(importeTasa16 * 0.16);
  return {
    partidas: lineas.length,
    piezas,
    subtotal,
    importeTasa16,
    importeTasa0,
    iva16,
    total: round2(subtotal + iva16),
  };
}

/**
 * Tasa de la cotización a partir de CIMPUESTO1 de Contpaq.
 * Solo se admiten 16% y 0%; cualquier otra se marca para revisión.
 */
export function tasaDesdeCatalogo(tasa: number): { tasa: TasaIva; soportada: boolean } {
  if (tasa === 0) return { tasa: 0, soportada: true };
  if (tasa === 16) return { tasa: 16, soportada: true };
  return { tasa: 16, soportada: false };
}

export function addDays(day: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (!match) return '';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() + (Math.floor(Number(days)) || 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function yearOf(day: string): number {
  const year = Number(day.slice(0, 4));
  return Number.isInteger(year) && year > 1900 ? year : new Date().getFullYear();
}

export function folioProvisional(day: string): string {
  return `COT-${yearOf(day)}-XXXX`;
}

export function formatFolio(year: number, seq: number): string {
  return `COT-${year}-${String(seq).padStart(4, '0')}`;
}

/** Extrae `{ year, seq }` de un folio `COT-AAAA-NNNN`; null si no cumple el formato. */
export function parseFolio(folio: string): { year: number; seq: number } | null {
  const match = /^COT-(\d{4})-(\d{4,})$/.exec(folio.trim());
  if (!match) return null;
  return { year: Number(match[1]), seq: Number(match[2]) };
}

export function formatMoney(value: number, moneda = 'MXN'): string {
  const currency = /^[A-Z]{3}$/.test(moneda) ? moneda : 'MXN';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(Number(value) || 0);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-MX').format(Number(value) || 0);
}

export function isVencida(validaHasta: string, today: string): boolean {
  return Boolean(validaHasta) && validaHasta < today;
}
