
# UXA Store — Especificación de requisitos

## Objetivo

Permitir que un usuario consulte, busque y agregue
productos a un carrito, y complete una compra simulada.

## Contexto de uso

- Aplicación web de comercio electrónico.
- Usuarios con diferentes capacidades y experiencia tecnológica.
- Uso mediante ratón, teclado y tecnologías de asistencia.
- Navegación desde computadores y dispositivos móviles.
- No se realizan pagos ni transacciones comerciales reales.

## Requisitos funcionales

- REQ-001: Visualizar los productos disponibles.
- REQ-002: Buscar productos por nombre.
- REQ-003: Agregar productos al carrito.
- REQ-004: Mostrar cantidades y valor total del carrito.
- REQ-005: Permitir vaciar el carrito.
- REQ-006: Completar una compra simulada.
- REQ-007: Validar los datos del formulario.
- REQ-008: Informar el resultado de la compra.

## Requisitos de accesibilidad

Referencia: WCAG 2.2, niveles A y AA.

- REQ-009: Alternativas textuales para imágenes informativas.
  Criterio: 1.1.1.

- REQ-010: Contraste suficiente de los textos.
  Criterio: 1.4.3.

- REQ-011: Operación de funcionalidades mediante teclado.
  Criterio: 2.1.1.

- REQ-012: Indicador de foco visible.
  Criterio: 2.4.7.

- REQ-013: Identificación del idioma principal.
  Criterio: 3.1.1.

- REQ-014: Etiquetas e instrucciones para los campos.
  Criterio: 3.3.2.

- REQ-015: Identificación textual de errores.
  Criterio: 3.3.1.

- REQ-016: Nombres y roles accesibles para los controles.
  Criterio: 4.1.2.

- REQ-017: Mensajes de estado accesibles.
  Criterio: 4.1.3.

## Requisitos de usabilidad

Referencia: ISO 9241-11:2018.

- REQ-018: Completar satisfactoriamente una compra.
  Dimensión: eficacia.

- REQ-019: Localizar productos sin dificultades innecesarias.
  Dimensión: eficiencia.

- REQ-020: Comprender y corregir los errores del formulario.
  Dimensiones: eficacia y eficiencia.

- REQ-021: Percibir la interfaz como clara y fácil de utilizar.
  Dimensión: satisfacción.

## Datos de prueba

Productos disponibles:

- Audífonos inalámbricos: 89900 COP.
- Teclado mecánico: 129900 COP.
- Ratón inalámbrico: 49900 COP.

Datos válidos de compra:

- Nombre: Usuario de prueba.
- Correo: usuario@ejemplo.com.
- Carrito: al menos un producto.

## Limitaciones

- No existe procesamiento real de pagos.
- No existe autenticación.
- El carrito se conserva en memoria durante el uso de la página.
- No existe persistencia de pedidos.
- La evaluación automatizada no demuestra por sí sola
  conformidad completa con WCAG 2.2.
- La satisfacción requiere evaluación humana.
