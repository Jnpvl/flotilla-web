import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../services/alert.service';
import { AuthService } from '../../services/auth.service';
import {
  type BackorderResumen,
  type BackorderResumenItem,
  PedidoComercialService,
} from '../../services/pedido-comercial.service';
import { formatWallClock } from '../../utils/local-datetime';

const PAGE_SIZE = 20;
/** Alcance amplio para no perder pendientes viejos. */
const BACKORDER_DIAS = 365;

export type BackorderFiltro =
  | 'pendientes'
  | 'por_avisar'
  | 'esperando'
  | 'confirmados'
  | 'todos';

/** 0 = falta avisar al vendedor, 1 = esperando que el vendedor confirme, 2 = ya confirmó. */
function etapaSeguimiento(item: BackorderResumenItem): number {
  if (item.contactadoAt) return 2;
  if (item.disponibleAt) return 1;
  return 0;
}

function compararBackorder(a: BackorderResumenItem, b: BackorderResumenItem): number {
  const etapa = etapaSeguimiento(a) - etapaSeguimiento(b);
  if (etapa !== 0) return etapa;
  if (etapaSeguimiento(a) === 0) {
    const alcanza = Number(b.alcanza) - Number(a.alcanza);
    if (alcanza !== 0) return alcanza;
  }
  const fecha = String(b.fechaPedido).localeCompare(String(a.fechaPedido));
  if (fecha !== 0) return fecha;
  return b.id - a.id;
}

function pasaFiltro(item: BackorderResumenItem, filtro: BackorderFiltro): boolean {
  const etapa = etapaSeguimiento(item);
  switch (filtro) {
    case 'pendientes':
      return etapa < 2;
    case 'por_avisar':
      return etapa === 0;
    case 'esperando':
      return etapa === 1;
    case 'confirmados':
      return etapa === 2;
    case 'todos':
      return true;
  }
}

@Component({
  selector: 'app-home-page',
  imports: [RouterLink],
  templateUrl: './home-page.html',
})
export class HomePage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly pedidosComerciales = inject(PedidoComercialService);
  private readonly alerts = inject(AlertService);

  readonly backorder = signal<BackorderResumen | null>(null);
  readonly backorderLoading = signal(true);
  readonly backorderError = signal(false);
  readonly page = signal(1);
  readonly pageSize = PAGE_SIZE;
  readonly filtro = signal<BackorderFiltro>('pendientes');

  readonly conteos = computed(() => {
    const items = this.backorder()?.items ?? [];
    let pendientes = 0;
    let porAvisar = 0;
    let esperando = 0;
    let confirmados = 0;
    for (const item of items) {
      const etapa = etapaSeguimiento(item);
      if (etapa === 0) {
        porAvisar += 1;
        pendientes += 1;
      } else if (etapa === 1) {
        esperando += 1;
        pendientes += 1;
      } else {
        confirmados += 1;
      }
    }
    return {
      pendientes,
      por_avisar: porAvisar,
      esperando,
      confirmados,
      todos: items.length,
    };
  });

  readonly itemsFiltrados = computed(() => {
    const filtro = this.filtro();
    return [...(this.backorder()?.items ?? [])]
      .filter((item) => pasaFiltro(item, filtro))
      .sort(compararBackorder);
  });

  readonly totalPages = computed(() => {
    const total = this.itemsFiltrados().length;
    return Math.max(1, Math.ceil(total / this.pageSize));
  });

  readonly pageItems = computed(() => {
    const page = Math.min(this.page(), this.totalPages());
    const start = (page - 1) * this.pageSize;
    return this.itemsFiltrados().slice(start, start + this.pageSize);
  });

  ngOnInit(): void {
    this.loadBackorder();
  }

  setFiltro(filtro: BackorderFiltro): void {
    this.filtro.set(filtro);
    this.page.set(1);
  }

  loadBackorder(): void {
    this.backorderLoading.set(true);
    this.backorderError.set(false);
    this.pedidosComerciales.backordersResumen(BACKORDER_DIAS).subscribe({
      next: (data) => {
        this.backorder.set(data);
        this.page.set(1);
        this.backorderLoading.set(false);
      },
      error: () => {
        this.backorderError.set(true);
        this.backorderLoading.set(false);
      },
    });
  }

  prevPage(): void {
    this.page.update((p) => Math.max(1, p - 1));
  }

  nextPage(): void {
    this.page.update((p) => Math.min(this.totalPages(), p + 1));
  }

  toggleDisponible(item: BackorderResumenItem): void {
    const disponible = !item.disponibleAt;
    const pageActual = this.page();
    this.pedidosComerciales.marcarBackorderDisponible(item.id, disponible).subscribe({
      next: () => {
        this.pedidosComerciales.backordersResumen(BACKORDER_DIAS).subscribe({
          next: (data) => {
            this.backorder.set(data);
            const total = data.items.filter((i) => pasaFiltro(i, this.filtro())).length;
            const maxPage = Math.max(1, Math.ceil(total / this.pageSize));
            this.page.set(Math.min(pageActual, maxPage));
          },
          error: () => this.loadBackorder(),
        });
      },
      error: (err: unknown) => {
        void this.alerts.error(
          'Error',
          err instanceof HttpErrorResponse && typeof err.error?.message === 'string'
            ? err.error.message
            : 'No se pudo actualizar el faltante',
        );
      },
    });
  }

  formatMomento(value: string | null): string {
    return value ? formatWallClock(value) : '—';
  }

  /** Pedido levantado por el usuario actual (admin actuando como vendedor). */
  esMio(item: BackorderResumenItem): boolean {
    return this.auth.user()?.id === item.vendedorId;
  }
}
