# Versión en inglés (diseño corto)

Fecha: 2026-11-28. Aprobado por el usuario en la conversación.

## Intención

Que la app se pueda usar en inglés: para evaluadores y usuarios que no hablan español.

## Objetivos

- Un selector **ES | EN** en la cabecera. La elección se guarda en una cookie `lang` y las URLs no cambian.
- Por defecto, español. En la primera visita, si el navegador prefiere inglés (`Accept-Language`), sale en inglés.
- Toda la interfaz traducida: páginas, componentes, etiquetas de estado, avisos (toasts) y errores de la API.

## No objetivos

- Rutas `/en/...` y `/es/...`: es lo que propone Next 16, pero aquí casi todo se ejecuta en el navegador y el SEO no
  importa todavía.
- Traducir lo que escriben los usuarios (títulos, descripciones), las alertas de INDECI y SENAMHI (vienen en español
  desde la fuente) o el modal de Pollar (ya está en inglés).

## Enfoques considerados

1. **Cookie y selector, sin cambiar las rutas (elegido).** Es liviano y no obliga a mover todas las páginas.
2. Segmento `[lang]` en las rutas, con un proxy que redirige (la guía de Next 16). Sirve para SEO, pero exige mover
   cada página y cada enlace.

## Cómo

- `lib/i18n/en.ts`: un diccionario con el texto en español como clave y su traducción al inglés como valor (estilo
  gettext). En español se usa la clave tal cual. `t()` solo acepta claves que existen en `en`, así que un texto sin
  traducir hace fallar la compilación. Admite variables: `t("Hace {n} min", { n })`.
- `I18nProvider` (cliente) envuelve la app. `app/layout.tsx` lee la cookie, o `Accept-Language` si no hay cookie,
  le pasa el idioma inicial y pone `<html lang>`.
- `useT()` devuelve `{ t, lang, setLang }`. `setLang` escribe la cookie y refresca.
- Errores de la API: `authFetch` traduce por el código del error (`errors.<CODE>`). Si el código no está en el
  diccionario, muestra el mensaje del servidor. Límite conocido: los códigos con mensajes que llevan datos (por
  ejemplo, los modelos de dron) se muestran en inglés con un texto genérico.
- Fechas y números según el idioma (`es-PE` / `en-US`).
