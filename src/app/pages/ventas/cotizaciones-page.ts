import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../services/alert.service';
import { AuthService } from '../../services/auth.service';
import { type CotizacionListItem, CotizacionService } from '../../services/cotizacion.service';
import { type Usuario, UsuarioService } from '../../services/usuario.service';
import { formatMoney, isVencida } from '../../utils/cotizacion';
import { httpErrorMessage } from '../../utils/http-error-message';
import { formatWallClockDay, todayLocalDay } from '../../utils/local-datetime';

type FiltroVigencia = '' | 'vigente' | 'vencida';

@Component({
  selector: 'app-cotizaciones-page',
  imports: [FormsModule, RouterLink],
  templateUrl: './cotizaciones-page.html',
})
export class CotizacionesPage implements OnInit {
  private readonly api = inject(CotizacionService);
  private readonly usuarios = inject(UsuarioService);
  private readonly alerts = inject(AlertService);
  private readonly auth = inject(AuthService);

  readonly cotizaciones = signal<CotizacionListItem[]>([]);
  readonly vendedores = signal<Usuario[]>([]);
  readonly loading = signal(true);
  readonly page = signal(1);
  readonly totalPages = signal(1);
  readonly total = signal(0);
  readonly searchQ = signal('');
  readonly filterVendedorId = signal<number | null>(null);
  readonly filterVigencia = signal<FiltroVigencia>('');

  readonly isAdmin = computed(() => this.auth.user()?.rol === 'admin');
  readonly isVendedor = computed(() => this.auth.user()?.rol === 'vendedor');

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    if (this.isAdmin()) {
      this.usuarios.list().subscribe({
        next: (list) =>
          this.vendedores.set(
            list
              .filter((u) => u.rol === 'vendedor')
              .sort((a, b) => a.nombre.localeCompare(b.nombre)),
          ),
        error: () => this.vendedores.set([]),
      });
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const vendedorId = this.filterVendedorId();
    const vigencia = this.filterVigencia();
    this.api
      .list({
        page: this.page(),
        q: this.searchQ(),
        ...(vendedorId != null ? { vendedorId } : {}),
        ...(vigencia ? { vigencia } : {}),
      })
      .subscribe({
        next: (result) => {
          this.cotizaciones.set(result.items);
          this.total.set(result.total);
          this.totalPages.set(result.totalPages);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          void this.alerts.error('Error', httpErrorMessage(err));
        },
      });
  }

  onSearchInput(value: string): void {
    this.searchQ.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.resetAndLoad(), 300);
  }

  onFilterVendedor(value: number | null): void {
    this.filterVendedorId.set(value);
    this.resetAndLoad();
  }

  onFilterVigencia(value: FiltroVigencia): void {
    this.filterVigencia.set(value);
    this.resetAndLoad();
  }

  prevPage(): void {
    if (this.page() <= 1) return;
    this.page.update((p) => p - 1);
    this.load();
  }

  nextPage(): void {
    if (this.page() >= this.totalPages()) return;
    this.page.update((p) => p + 1);
    this.load();
  }

  async askRemove(cotizacion: CotizacionListItem): Promise<void> {
    const confirmed = await this.alerts.confirm(
      '¿Eliminar cotización?',
      `Se eliminará ${cotizacion.folio} de ${cotizacion.cliente.razonSocial}.`,
    );
    if (!confirmed) return;
    this.api.remove(cotizacion.id).subscribe({
      next: async () => {
        await this.alerts.success('Cotización eliminada');
        if (this.cotizaciones().length === 1 && this.page() > 1) {
          this.page.update((p) => p - 1);
        }
        this.load();
      },
      error: (err: unknown) => {
        void this.alerts.error('No se pudo eliminar', httpErrorMessage(err));
      },
    });
  }

  vencida(cotizacion: CotizacionListItem): boolean {
    return isVencida(cotizacion.validaHasta, todayLocalDay());
  }

  money(cotizacion: CotizacionListItem): string {
    return formatMoney(cotizacion.total, cotizacion.moneda);
  }

  day(value: string): string {
    return formatWallClockDay(value);
  }

  private resetAndLoad(): void {
    this.page.set(1);
    this.load();
  }
}
