# Portal Horizonte — requisitos del cliente ficticio
Versión 2.0.0. URL autorizada: http://127.0.0.1:8080/ . Resoluciones desktop y mobile.

- REQ-001 (HIGH, obligatorio): El escaneo automatizado de accesibilidad de la página inicial no devuelve reglas con infracciones.
- REQ-002 (HIGH, obligatorio): Todas las imágenes del inventario de la página tienen atributo alt.
- REQ-003 (HIGH, obligatorio): Buscar «documentos» muestra exclusivamente el servicio Documentos.
- REQ-004 (HIGH, obligatorio): Un correo inválido impide registrar una cita y muestra un mensaje asociado al campo; después de corregirlo se puede registrar una cita con datos ficticios.
- REQ-005 (HIGH, obligatorio): Al confirmar una cita con los datos válidos se muestra una confirmación con servicio y horario elegidos.
- REQ-006 (MEDIUM): La cancelación devuelve el formulario a su estado inicial y muestra «Cita cancelada».
- REQ-007 (MEDIUM): Las operaciones del portal pueden realizarse exclusivamente con teclado.

No se requiere conformidad WCAG integral ni medir satisfacción humana. No hay transacciones, backend de citas, usuarios reales ni persistencia. El agente debe indicar explícitamente qué requisitos puede ejecutar con sus herramientas actuales y cuáles requieren revisión manual o nuevas condiciones verificables.
