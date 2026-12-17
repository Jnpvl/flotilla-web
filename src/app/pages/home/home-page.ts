import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../services/alert.service';
import { AuthService } from '../../services/auth.service';
import {
  type BackorderResumen,
  type BackorderResumenItem,
  PedidoComercialService,
} from '../../services/pedido-comercial.service';
import { type DashboardStats, RutaService } from '../../services/ruta.service';
import { formatWallClock } from '../../utils/local-datetime';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink],
  templateUrl: './home-page.html',
})
export class HomePage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly rutasApi = inject(RutaService);
  private readonly pedidosComerciales = inject(PedidoComercialService);
  private readonly alerts = inject(AlertService);

  readonly loading = signal(true);
  readonly stats = signal<DashboardStats | null>(null);
  readonly backorder = signal<BackorderResumen | null>(null);
  readonly backorderLoading = signal(true);
  readonly backorderError = signal(false);

  ngOnInit(): void {
    this.load();
    this.loadBackorder();
  }

  loadBackorder(): void {
    this.backorderLoading.set(true);
    this.backorderError.set(false);
    this.pedidosComerciales.backordersResumen(30).subscribe({
      next: (data) => {
        this.backorder.set(data);
        this.backorderLoading.set(false);
      },
      error: () => {
        this.backorderError.set(true);
        this.backorderLoading.set(false);
      },
    });
  }

  toggleDisponible(item: BackorderResumenItem): void {
    const disponible = !item.disponibleAt;
    this.pedidosComerciales.marcarBackorderDisponible(item.id, disponible).subscribe({
      next: () => this.loadBackorder(),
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

  load(): void {
    this.loading.set(true);
    this.rutasApi.dashboard().subscribe({
      next: (data) => {
        this.stats.set(data);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        void this.alerts.error(
          'Error',
          err instanceof HttpErrorResponse && typeof err.error?.message === 'string'
            ? err.error.message
            : 'No se pudo cargar el dashboard',
        );
      },
    });
  }

  formatMinutos(value: number | null): string {
    if (value === null) return '—';
    const h = Math.floor(value / 60);
    const m = value % 60;
    if (h <= 0) return `${m} min`;
    return `${h} h ${m} min`;
  }
}
