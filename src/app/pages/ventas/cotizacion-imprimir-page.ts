import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService } from '../../services/alert.service';
import { type Cotizacion, CotizacionService } from '../../services/cotizacion.service';
import { httpErrorMessage } from '../../utils/http-error-message';
import { CotizacionDocumento } from './cotizacion-documento';

@Component({
  selector: 'app-cotizacion-imprimir-page',
  imports: [RouterLink, CotizacionDocumento],
  templateUrl: './cotizacion-imprimir-page.html',
})
export class CotizacionImprimirPage implements OnInit {
  private readonly api = inject(CotizacionService);
  private readonly alerts = inject(AlertService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly cotizacion = signal<Cotizacion | null>(null);
  readonly loading = signal(true);
  readonly descargando = signal(false);

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      void this.router.navigateByUrl('/ventas/cotizaciones');
      return;
    }
    this.api.getById(id).subscribe({
      next: (cotizacion) => {
        this.cotizacion.set(cotizacion);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        void this.alerts.error(
          'No se pudo abrir',
          httpErrorMessage(err, 'Cotización no encontrada'),
        );
        void this.router.navigateByUrl('/ventas/cotizaciones');
      },
    });
  }

  async descargarPdf(cotizacion: Cotizacion): Promise<void> {
    this.descargando.set(true);
    try {
      await this.api.downloadPdf(cotizacion.id, cotizacion.folio);
    } catch (err: unknown) {
      void this.alerts.error(
        'No se pudo descargar el PDF',
        httpErrorMessage(err, 'Intenta de nuevo o usa Imprimir.'),
      );
    } finally {
      this.descargando.set(false);
    }
  }

  imprimir(): void {
    window.print();
  }
}
