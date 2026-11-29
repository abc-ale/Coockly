// lib/chatbot/sesion.ts
// Recuerdo del chef mientras la app sigue abierta. Se borra al cerrar sesión, no al salir de la pantalla.
import { limpiarCatalogoIngredientes } from './ingredientes';

let sesionViva: unknown = null;

export function leerSesionChat<T>(): T | null {
  return (sesionViva as T | null) ?? null;
}

export function guardarSesionChat(foto: unknown) {
  sesionViva = foto;
}

/** Limpia el hilo del chef y el catálogo de ingredientes. Para logout y 401, no para ir atrás. */
export function limpiarSesionChat() {
  sesionViva = null;
  limpiarCatalogoIngredientes();
}
