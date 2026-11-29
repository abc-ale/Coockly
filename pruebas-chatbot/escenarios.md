# Escenarios manuales del chatbot (sustitución de ingredientes)

Probar en la app, con una receta en pantalla (idealmente **Arroz zambito** o similar que lleve canela).

## 1. Flujo feliz de sustitución

| Paso | Entrada | Salida esperada |
| --- | --- | --- |
| 1 | Chip **Cambiar un ingrediente** | "¿Qué ingrediente quieres cambiar?" + chips de la receta |
| 2 | `Canela` | Pregunta si quita sin reemplazo o sugiere, con chips. **No** quita la canela todavía |
| 3 | `Por cuál lo sustituirías` | 2-3 opciones concretas (clavo de olor, nuez moscada, anís). No pregunta vacía |
| 4 | `Sí` | Avanza con esas sugerencias, no repite la pregunta |
| 5 | `Vainilla, azúcar, clave de olof` | Sustituye en **esta** receta (no busca un flan). "clave de olof" = clavo de olor. Aviso de que vale para el chat y la lista |

## 2. "Sí" suelto, sin tema pendiente

| Entrada | Salida esperada |
| --- | --- |
| `Sí` (sin haber pulsado Cambiar) | "¿Sobre qué quieres que te ayude?" — **no** sugiere sustitutos |

Igual con `ok`, `dale`, `ideas`.

## 3. Quitar sin reemplazo y enviar a la lista

| Paso | Entrada | Salida esperada |
| --- | --- | --- |
| 1 | Chip Cambiar → `Canela` | Pregunta quitar / sugerir |
| 2 | Chip **Quitarlo sin reemplazo** | Lista de ingredientes **sin canela**, línea quitada. Chip **Deshacer cambio** |
| 3 | Chip **Enviar a la lista** | Lista de compras **sin canela**. Menciona el cambio ("sin canela") |

## 4. "Otra receta" limpia el pendiente

| Paso | Entrada | Salida esperada |
| --- | --- | --- |
| 1 | Chip Cambiar → `Canela` | Queda pendiente de sustituto |
| 2 | `Otra receta` | Busca otra receta. El pendiente se limpia: un `Sí` posterior **no** sugiere sustitutos de canela |

## 5. Receta dulce: leche

Con **Arroz con leche**, **Mazamorra** o **Flan** en pantalla:

| Entrada | Salida esperada |
| --- | --- |
| Cambiar → `Leche` → sugerir | Leche evaporada, leche de coco o leche en polvo. **No** caldo, cebolla ni papa |

## 6. Servidor caído

Apagar o bloquear `cookly-chatbot`. El flujo local (chip Cambiar → Canela → sugerir / quitar / listar ingredientes) sigue funcionando. Si no hay diccionario para ese ingrediente: "No tengo una sugerencia segura…".

## 7. Deshacer cambio

| Paso | Entrada | Salida esperada |
| --- | --- | --- |
| 1 | Cambiar canela por clavo de olor | Lista con clavo marcado **(nuevo)** |
| 2 | Chip **Deshacer cambio** | Vuelve la canela. La lista original se restaura |

## 8. Tema nuevo mientras hay pendiente

| Paso | Entrada | Salida esperada |
| --- | --- | --- |
| 1 | Chip Cambiar (pendiente abierto) | Esperando un ingrediente |
| 2 | `Quiero un postre` | Limpia el pendiente y trata el mensaje como pedido nuevo (no insiste en "¿cuál cambias?") |

## 9. Caducidad

Dejar el pendiente más de 5 minutos, o enviar más de 4 mensajes sin cerrarlo. El siguiente mensaje ya no se interpreta como sustituto.

## 10. Corrección de tipeo

| Entrada (con pendiente de sustituto) | Salida esperada |
| --- | --- |
| `canella` | canela |
| `azucar` | azúcar |
| `clave de olof` | clavo de olor |
| `pollo` | se deja igual (palabra correcta) |
