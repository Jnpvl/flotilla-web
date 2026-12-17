import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { startWith } from 'rxjs';
import { AlertService } from '../../services/alert.service';
import { AuthService } from '../../services/auth.service';
import {
  type CatalogClienteDetalle,
  type CatalogItem,
  type CatalogProductoDetalle,
  CatalogoService,
} from '../../services/catalogo.service';
import {
  type Cotizacion,
  type CotizacionInput,
  CotizacionService,
} from '../../services/cotizacion.service';
import {
  EJECUTIVO_PIE,
  MONEDAS_BASE,
  TASAS_IVA,
  type CotizacionLinea,
  type TasaIva,
  VIGENCIA_DIAS_DEFAULT,
  addDays,
  calcTotales,
  cotizacionNotas,
  folioProvisional,
  formatMoney,
  formatNumber,
  importeLinea,
  round2,
  tasaDesdeCatalogo,
} from '../../utils/cotizacion';
import { httpErrorMessage } from '../../utils/http-error-message';
import { formatWallClockDay, todayLocalDay } from '../../utils/local-datetime';

type ClienteSeleccionado = {
  codigo: string;
  razonSocial: string;
  rfc: string;
  clasificacion: string;
};

@Component({
  selector: 'app-cotizacion-form-page',
  imports: [ReactiveFormsModule, FormsModule, RouterLink],
  templateUrl: './cotizacion-form-page.html',
})
export class CotizacionFormPage implements OnInit {
  private readonly api = inject(CotizacionService);
  private readonly catalogo = inject(CatalogoService);
  private readonly alerts = inject(AlertService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private clienteSearchSeq = 0;
  private productoSearchSeq = 0;

  readonly tasas = TASAS_IVA;
  readonly ejecutivoPie = EJECUTIVO_PIE;

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly editing = signal<Cotizacion | null>(null);

  readonly clienteQuery = signal('');
  readonly clienteSuggestions = signal<CatalogItem[]>([]);
  readonly showClienteSuggestions = signal(false);
  readonly loadingCliente = signal(false);
  readonly cliente = signal<ClienteSeleccionado | null>(null);
  readonly listaPrecio = signal<number | null>(null);

  readonly productoQuery = signal('');
  readonly productoSuggestions = signal<CatalogItem[]>([]);
  readonly showProductoSuggestions = signal(false);
  readonly loadingProducto = signal(false);
  readonly productoSeleccionado = signal<CatalogProductoDetalle | null>(null);
  readonly productoAviso = signal<string | null>(null);
  readonly cantidadNueva = signal(1);
  readonly precioNuevo = signal<number | null>(null);
  readonly tasaNueva = signal<TasaIva>(16);
  readonly tiempoEntregaNuevo = signal('');

  readonly lineas = signal<CotizacionLinea[]>([]);

  readonly form = this.fb.nonNullable.group({
    fecha: [todayLocalDay(), [Validators.required]],
    vigenciaDias: [VIGENCIA_DIAS_DEFAULT, [Validators.required, Validators.min(1)]],
    direccion: [''],
    ciudad: [''],
    estado: [''],
    telefono: [''],
    correo: [''],
    atencionA: [''],
    atencionContacto: [''],
    lugarEntrega: [''],
    zonaVendedor: [''],
    moneda: ['MXN', [Validators.required]],
    condicionesPago: [''],
    tiempoEntrega: [''],
    observaciones: [''],
  });

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  private readonly direccionFiscal = signal('');

  readonly folio = computed(
    () => this.editing()?.folio ?? folioProvisional(this.formValue().fecha ?? todayLocalDay()),
  );
  readonly validaHasta = computed(() => {
    const value = this.formValue();
    return addDays(value.fecha ?? '', Number(value.vigenciaDias) || 0);
  });
  readonly notas = computed(() => cotizacionNotas(this.validaHasta()));
  readonly totales = computed(() => calcTotales(this.lineas()));
  /** Tiempo de entrega de la cotización; aplica a las partidas con existencia. */
  readonly tiempoEntregaGeneral = computed(() => (this.formValue().tiempoEntrega ?? '').trim());
  readonly moneda = computed(() => this.formValue().moneda || 'MXN');
  readonly monedaOptions = computed(() => {
    const current = this.moneda();
    return MONEDAS_BASE.includes(current) ? [...MONEDAS_BASE] : [...MONEDAS_BASE, current];
  });
  readonly elaboro = computed(() => this.editing()?.elaboro ?? this.auth.user()?.nombre ?? '');
  readonly pageTitle = computed(() => {
    const editing = this.editing();
    return editing ? `Cotización ${editing.folio}` : 'Nueva cotización';
  });
  /** Existencia aún sin comprometer en esta cotización; null si no controla existencias. */
  readonly disponible = computed(() => {
    const producto = this.productoSeleccionado();
    if (!producto || producto.existencia == null) return null;
    const comprometido = this.lineas()
      .filter((l) => l.codigo === producto.codigo && !l.tiempoEntrega.trim())
      .reduce((sum, l) => sum + l.cantidad, 0);
    return Math.max(0, producto.existencia - comprometido);
  });
  readonly faltante = computed(() => {
    const disponible = this.disponible();
    if (disponible == null) return 0;
    return Math.max(0, Math.floor(Number(this.cantidadNueva()) || 0) - disponible);
  });
  readonly productoSinPrecio = computed(() => {
    const producto = this.productoSeleccionado();
    return producto != null && producto.precio == null;
  });

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) {
      this.form.controls.zonaVendedor.setValue(this.auth.user()?.nombre ?? '');
      this.loading.set(false);
      return;
    }

    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) {
      this.leave('Cotización inválida');
      return;
    }

    this.api.getById(id).subscribe({
      next: (cotizacion) => {
        this.editing.set(cotizacion);
        this.form.reset({
          fecha: cotizacion.fecha,
          vigenciaDias: cotizacion.vigenciaDias,
          direccion: cotizacion.cliente.direccion,
          ciudad: cotizacion.cliente.ciudad,
          estado: cotizacion.cliente.estado,
          telefono: cotizacion.cliente.telefono,
          correo: cotizacion.cliente.correo,
          atencionA: cotizacion.atencionA,
          atencionContacto: cotizacion.atencionContacto,
          lugarEntrega: cotizacion.lugarEntrega,
          zonaVendedor: cotizacion.zonaVendedor,
          moneda: cotizacion.moneda,
          condicionesPago: cotizacion.condicionesPago,
          tiempoEntrega: cotizacion.tiempoEntrega,
          observaciones: cotizacion.observaciones,
        });
        this.cliente.set({
          codigo: cotizacion.cliente.codigo,
          razonSocial: cotizacion.cliente.razonSocial,
          rfc: cotizacion.cliente.rfc,
          clasificacion: cotizacion.cliente.clasificacion,
        });
        this.clienteQuery.set(`${cotizacion.cliente.codigo} — ${cotizacion.cliente.razonSocial}`);
        this.lineas.set(cotizacion.lineas.map((l) => ({ ...l })));
        this.loading.set(false);
      },
      error: (err: unknown) => this.leave(this.errorMessage(err, 'Cotización no encontrada')),
    });
  }

  onClienteInput(value: string): void {
    this.clienteQuery.set(value);
    if (this.cliente()) this.cliente.set(null);
    this.showClienteSuggestions.set(true);
    const seq = ++this.clienteSearchSeq;
    this.catalogo.searchClientes(value).subscribe((items) => {
      if (seq !== this.clienteSearchSeq) return;
      this.clienteSuggestions.set(items);
    });
  }

  selectCliente(item: CatalogItem): void {
    this.showClienteSuggestions.set(false);
    this.clienteSuggestions.set([]);
    this.clienteQuery.set(`${item.codigo} — ${item.nombre}`);
    this.loadingCliente.set(true);
    this.catalogo.getCliente(item.codigo).subscribe((detalle) => {
      this.loadingCliente.set(false);
      if (!detalle) {
        this.cliente.set(null);
        void this.alerts.error('Cliente', 'No se pudo cargar la ficha del cliente desde Contpaq.');
        return;
      }
      this.applyCliente(detalle);
    });
  }

  private applyCliente(detalle: CatalogClienteDetalle): void {
    const hadLineas = this.lineas().length > 0;
    this.cliente.set({
      codigo: detalle.codigo,
      razonSocial: detalle.nombre,
      rfc: detalle.rfc,
      clasificacion: detalle.clasificacion,
    });
    this.listaPrecio.set(detalle.listaPrecio);

    const fiscal = [detalle.direccion.texto, detalle.direccion.ciudad, detalle.direccion.estado]
      .filter(Boolean)
      .join(', ');
    this.direccionFiscal.set(fiscal);

    const zonaPartes = [detalle.agente.zona, detalle.agente.nombre].filter(Boolean);
    const zona =
      zonaPartes.length === 2 && zonaPartes[0]?.toLowerCase() === zonaPartes[1]?.toLowerCase()
        ? (zonaPartes[0] ?? '')
        : zonaPartes.join(' / ');
    const controls = this.form.controls;
    controls.direccion.setValue(detalle.direccion.texto);
    controls.ciudad.setValue(detalle.direccion.ciudad);
    controls.estado.setValue(detalle.direccion.estado);
    controls.telefono.setValue(detalle.telefono);
    controls.correo.setValue(detalle.correo);
    controls.moneda.setValue(detalle.moneda || 'MXN');
    controls.condicionesPago.setValue(
      detalle.diasCredito > 0 ? `Crédito ${detalle.diasCredito} días` : 'Contado',
    );
    controls.zonaVendedor.setValue(zona || (this.auth.user()?.nombre ?? ''));
    if (!controls.lugarEntrega.value.trim()) {
      controls.lugarEntrega.setValue(fiscal);
    }

    if (hadLineas) {
      void this.alerts.info(
        'Cliente cambiado',
        'Los precios de las partidas ya agregadas no se recalculan con la lista del nuevo cliente. Revísalos.',
      );
    }
  }

  usarDireccionFiscal(): void {
    const fiscal =
      this.direccionFiscal() ||
      [
        this.form.controls.direccion.value,
        this.form.controls.ciudad.value,
        this.form.controls.estado.value,
      ]
        .filter(Boolean)
        .join(', ');
    this.form.controls.lugarEntrega.setValue(fiscal);
  }

  onProductoInput(value: string): void {
    this.productoQuery.set(value);
    this.productoSeleccionado.set(null);
    this.productoAviso.set(null);
    this.showProductoSuggestions.set(true);
    const seq = ++this.productoSearchSeq;
    this.catalogo.searchProductos(value).subscribe((items) => {
      if (seq !== this.productoSearchSeq) return;
      this.productoSuggestions.set(items);
    });
  }

  selectProducto(item: CatalogItem): void {
    this.showProductoSuggestions.set(false);
    this.productoSuggestions.set([]);
    this.productoQuery.set(`${item.codigo} — ${item.nombre}`);
    this.loadingProducto.set(true);
    this.catalogo.getProducto(item.codigo, this.cliente()?.codigo).subscribe((detalle) => {
      this.loadingProducto.set(false);
      if (!detalle) {
        this.productoSeleccionado.set(null);
        void this.alerts.error(
          'Producto',
          'No se pudo cargar la ficha del producto desde Contpaq.',
        );
        return;
      }
      const tasa = tasaDesdeCatalogo(detalle.tasaIva);
      this.productoSeleccionado.set(detalle);
      this.precioNuevo.set(detalle.precio);
      this.tiempoEntregaNuevo.set('');
      this.tasaNueva.set(tasa.tasa);
      this.productoAviso.set(
        tasa.soportada
          ? null
          : `Contpaq tiene IVA ${detalle.tasaIva}% para este producto; la cotización solo admite 16% o 0%. Se propuso 16%: revísalo.`,
      );
    });
  }

  addProducto(): void {
    const producto = this.productoSeleccionado();
    if (!producto) {
      void this.alerts.error('Producto', 'Selecciona un producto del listado.');
      return;
    }
    const cantidad = Math.max(1, Math.floor(Number(this.cantidadNueva()) || 1));
    const precioRaw = this.precioNuevo();
    if (precioRaw == null || !Number.isFinite(precioRaw) || precioRaw <= 0) {
      void this.alerts.error('Falta precio', 'Indica el precio unitario del producto.');
      return;
    }
    const precio = round2(precioRaw);

    const disponible = this.disponible();
    const inmediata = disponible == null ? cantidad : Math.min(cantidad, disponible);
    const pendiente = cantidad - inmediata;
    const tiempoEntrega = this.tiempoEntregaNuevo().trim();
    if (pendiente > 0 && !tiempoEntrega) {
      void this.alerts.error(
        'Tiempo de entrega',
        `Solo hay ${this.num(inmediata)} en existencia. Indica en cuánto tiempo tendrás las ${this.num(pendiente)} restantes.`,
      );
      return;
    }

    const base = {
      codigo: producto.codigo,
      descripcion: producto.nombre,
      unidad: producto.unidad,
      precioUnitario: precio,
      tasaIva: this.tasaNueva(),
    };
    if (inmediata > 0) this.pushLinea({ ...base, cantidad: inmediata, tiempoEntrega: '' });
    if (pendiente > 0) this.pushLinea({ ...base, cantidad: pendiente, tiempoEntrega });

    this.productoSeleccionado.set(null);
    this.productoAviso.set(null);
    this.productoQuery.set('');
    this.cantidadNueva.set(1);
    this.precioNuevo.set(null);
    this.tasaNueva.set(16);
    this.tiempoEntregaNuevo.set('');
  }

  updateTiempoEntrega(index: number, value: string): void {
    this.patchLinea(index, { tiempoEntrega: String(value ?? '').slice(0, 120) });
  }

  updateCantidad(index: number, value: number | string): void {
    const qty = Math.max(1, Math.floor(Number(value) || 1));
    this.patchLinea(index, { cantidad: qty });
  }

  updatePrecio(index: number, value: number | string): void {
    const raw = String(value).trim();
    const precio = raw === '' ? 0 : Math.max(0, round2(Number(raw) || 0));
    this.patchLinea(index, { precioUnitario: precio });
  }

  updateTasa(index: number, value: number | string): void {
    this.patchLinea(index, { tasaIva: Number(value) === 0 ? 0 : 16 });
  }

  removeLinea(index: number): void {
    this.lineas.update((list) => list.filter((_, i) => i !== index));
  }

  importe(linea: CotizacionLinea): number {
    return importeLinea(linea);
  }

  money(value: number): string {
    return formatMoney(value, this.moneda());
  }

  num(value: number): string {
    return formatNumber(value);
  }

  day(value: string): string {
    return formatWallClockDay(value);
  }

  submit(imprimir = false): void {
    if (this.saving()) return;

    const cliente = this.cliente();
    if (!cliente) {
      void this.alerts.error('Cliente', 'Busca y selecciona un cliente del catálogo.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      void this.alerts.error(
        'Datos incompletos',
        'Revisa la fecha y que la vigencia sea de al menos 1 día.',
      );
      return;
    }
    if (this.lineas().length === 0) {
      void this.alerts.error('Sin partidas', 'Agrega al menos un producto.');
      return;
    }
    if (this.lineas().some((l) => !(l.precioUnitario > 0))) {
      void this.alerts.error('Falta precio', 'Todas las partidas deben tener precio unitario.');
      return;
    }

    const value = this.form.getRawValue();
    const input: CotizacionInput = {
      fecha: value.fecha,
      vigenciaDias: Math.floor(Number(value.vigenciaDias)),
      cliente: {
        codigo: cliente.codigo,
        direccion: value.direccion.trim(),
        telefono: value.telefono.trim(),
        correo: value.correo.trim(),
        ciudad: value.ciudad.trim(),
        estado: value.estado.trim(),
      },
      atencionA: value.atencionA.trim(),
      atencionContacto: value.atencionContacto.trim(),
      lugarEntrega: value.lugarEntrega.trim(),
      zonaVendedor: value.zonaVendedor.trim(),
      moneda: value.moneda,
      condicionesPago: value.condicionesPago.trim(),
      tiempoEntrega: value.tiempoEntrega.trim(),
      observaciones: value.observaciones.trim(),
      lineas: this.lineas(),
    };

    const editing = this.editing();
    this.saving.set(true);
    const request$ = editing ? this.api.update(editing.id, input) : this.api.create(input);
    request$.subscribe({
      next: async (saved) => {
        this.saving.set(false);
        await this.alerts.success(
          editing ? 'Cotización actualizada' : 'Cotización creada',
          editing ? undefined : `Folio ${saved.folio}`,
        );
        void this.router.navigateByUrl(
          imprimir ? `/ventas/cotizaciones/${saved.id}/imprimir` : '/ventas/cotizaciones',
        );
      },
      error: (err: unknown) => {
        this.saving.set(false);
        void this.alerts.error('No se pudo guardar', this.errorMessage(err));
      },
    });
  }

  /** Suma a la partida del mismo producto y mismo tiempo de entrega, o agrega una nueva. */
  private pushLinea(nueva: CotizacionLinea): void {
    const clave = (l: CotizacionLinea) =>
      `${l.codigo.toLowerCase()}|${l.tiempoEntrega.trim().toLowerCase()}`;
    const existing = this.lineas().find((l) => clave(l) === clave(nueva));
    if (existing) {
      this.lineas.update((list) =>
        list.map((l) => (l === existing ? { ...l, cantidad: l.cantidad + nueva.cantidad } : l)),
      );
    } else {
      this.lineas.update((list) => [...list, nueva]);
    }
  }

  private patchLinea(index: number, patch: Partial<CotizacionLinea>): void {
    this.lineas.update((list) => list.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  private leave(message: string): void {
    this.loading.set(false);
    void this.alerts.error('Cotización', message);
    void this.router.navigateByUrl('/ventas/cotizaciones');
  }

  private errorMessage(err: unknown, fallback = 'Ocurrió un error'): string {
    return httpErrorMessage(err, fallback);
  }
}
