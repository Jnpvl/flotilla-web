import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../services/alert.service';
import { AuthService } from '../../services/auth.service';
import { type Cotizacion, CotizacionService } from '../../services/cotizacion.service';
import { formatMoney, isVencida } from '../../utils/cotizacion';
import { formatWallClockDay, todayLocalDay } from '../../utils/local-datetime';

type FiltroVigencia = '' | 'vigente' | 'vencida';

@Component({
  selector: 'app-cotizaciones-page',
  imports: [FormsModule, RouterLink],
  templateUrl: './cotizaciones-page.html',
})
export class CotizacionesPage implements OnInit {
  private readonly api = inject(CotizacionService);
  private readonly alerts = inject(AlertService);
  private readonly auth = inject(AuthService);

  readonly cotizaciones = signal<Cotizacion[]>([]);
  readonly loading = signal(true);
  readonly searchQ = signal('');
  readonly filterVendedorId = signal<number | null>(null);
  readonly filterVigencia = signal<FiltroVigencia>('');

  readonly isAdmin = computed(() => this.auth.user()?.rol === 'admin');
  readonly isVendedor = computed(() => this.auth.user()?.rol === 'vendedor');

  /** Vendedores que aparecen en el listado (filtro solo para admin). */
  readonly vendedores = computed(() => {
    const byId = new Map<number, string>();
    for (const c of this.cotizaciones()) byId.set(c.vendedorId, c.vendedorNombre);
    return [...byId.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  });

  readonly filtradas = computed(() => {
    const vendedorId = this.filterVendedorId();
    const vigencia = this.filterVigencia();
    const today = todayLocalDay();
    return this.cotizaciones().filter((c) => {
      if (vendedorId != null && c.vendedorId !== vendedorId) return false;
      if (vigencia === 'vencida') return isVencida(c.validaHasta, today);
      if (vigencia === 'vigente') return !isVencida(c.validaHasta, today);
      return true;
    });
  });

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const user = this.auth.user();
    this.api
      .list({
        q: this.searchQ(),
        ...(user?.rol === 'vendedor' ? { vendedorId: user.id } : {}),
      })
      .subscribe({
        next: (items) => {
          this.cotizaciones.set(items);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          void this.alerts.error('Error', this.errorMessage(err));
        },
      });
  }

  onSearchInput(value: string): void {
    this.searchQ.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  }

  onFilterVendedor(value: number | null): void {
    this.filterVendedorId.set(value);
  }

  onFilterVigencia(value: FiltroVigencia): void {
    this.filterVigencia.set(value);
  }

  async askRemove(cotizacion: Cotizacion): Promise<void> {
    const confirmed = await this.alerts.confirm(
      '¿Eliminar cotización?',
      `Se eliminará ${cotizacion.folio} de ${cotizacion.cliente.razonSocial}.`,
    );
    if (!confirmed) return;
    this.api.remove(cotizacion.id).subscribe({
      next: async () => {
        await this.alerts.success('Cotización eliminada');
        this.load();
      },
      error: (err: unknown) => {
        void this.alerts.error('No se pudo eliminar', this.errorMessage(err));
      },
    });
  }

  vencida(cotizacion: Cotizacion): boolean {
    return isVencida(cotizacion.validaHasta, todayLocalDay());
  }

  money(cotizacion: Cotizacion): string {
    return formatMoney(cotizacion.total, cotizacion.moneda);
  }

  day(value: string): string {
    return formatWallClockDay(value);
  }

  private errorMessage(err: unknown): string {
    return err instanceof Error ? err.message : 'Ocurrió un error';
  }
}
