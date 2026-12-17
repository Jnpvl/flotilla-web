import { Injectable } from '@angular/core';
import Swal, { type SweetAlertIcon, type SweetAlertResult } from 'sweetalert2';

const ToastDefaults = Swal.mixin({
  allowOutsideClick: false,
  allowEscapeKey: false,
  confirmButtonColor: '#005f71',
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Separa líneas y bloques (doble salto) para que se lean bien en SweetAlert. */
function formatMultilineHtml(text: string): string {
  const blocks = text.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks
    .map((block) => {
      const lines = block.split('\n').map((line) => escapeHtml(line.trim()));
      const [head, ...rest] = lines;
      const body =
        rest.length > 0
          ? `<div style="margin-top:0.2rem;color:#4b5563;font-size:0.92em">${rest.join('<br>')}</div>`
          : '';
      return `<div style="text-align:left;margin:0.65rem 0;padding:0.55rem 0.7rem;border:1px solid #e5e7eb;border-radius:0.5rem;background:#f9fafb"><div style="font-weight:600;color:#111827">${head ?? ''}</div>${body}</div>`;
    })
    .join('');
}

@Injectable({ providedIn: 'root' })
export class AlertService {
  success(title: string, text?: string): Promise<SweetAlertResult> {
    return ToastDefaults.fire({
      icon: 'success',
      title,
      text,
    });
  }

  error(title: string, text?: string): Promise<SweetAlertResult> {
    return ToastDefaults.fire({
      icon: 'error',
      title,
      text,
    });
  }

  info(title: string, text?: string): Promise<SweetAlertResult> {
    const multiline = Boolean(text?.includes('\n'));
    return ToastDefaults.fire({
      icon: 'info',
      title,
      ...(multiline
        ? {
            html: formatMultilineHtml(text ?? ''),
          }
        : { text }),
    });
  }

  confirm(title: string, text?: string): Promise<boolean> {
    const multiline = Boolean(text?.includes('\n'));
    return ToastDefaults.fire({
      icon: 'warning' as SweetAlertIcon,
      title,
      ...(multiline
        ? {
            html: formatMultilineHtml(text ?? ''),
          }
        : { text }),
      showCancelButton: true,
      confirmButtonText: 'Sí, continuar',
      cancelButtonText: 'Cancelar',
      cancelButtonColor: '#6b7280',
      reverseButtons: true,
    }).then((result) => result.isConfirmed);
  }

  /** Sí / No; null si cancela. */
  askYesNo(title: string): Promise<boolean | null> {
    return ToastDefaults.fire({
      icon: 'question' as SweetAlertIcon,
      title,
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: 'Sí',
      denyButtonText: 'No',
      cancelButtonText: 'Volver',
      cancelButtonColor: '#6b7280',
      denyButtonColor: '#6b7280',
      reverseButtons: true,
    }).then((result) => {
      if (result.isConfirmed) return true;
      if (result.isDenied) return false;
      return null;
    });
  }

  /** Pide un motivo obligatorio (cancelar / eliminar visita, etc.). */
  promptMotivo(
    title: string,
    options?: { label?: string; confirmText?: string; placeholder?: string },
  ): Promise<string | null> {
    return ToastDefaults.fire({
      icon: 'warning' as SweetAlertIcon,
      title,
      input: 'textarea',
      inputLabel: options?.label ?? 'Motivo',
      inputPlaceholder: options?.placeholder ?? 'Escribe el motivo…',
      inputAttributes: { maxlength: '500' },
      showCancelButton: true,
      confirmButtonText: options?.confirmText ?? 'Confirmar',
      cancelButtonText: 'Volver',
      cancelButtonColor: '#6b7280',
      reverseButtons: true,
      inputValidator: (value) => {
        if (!value || !String(value).trim()) {
          return 'Este campo es obligatorio';
        }
        return null;
      },
    }).then((result) => {
      if (!result.isConfirmed) return null;
      return String(result.value ?? '').trim();
    });
  }
}
