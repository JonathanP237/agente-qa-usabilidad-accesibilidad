# Informe de evaluación de usabilidad y accesibilidad

**Portal Horizonte · Versión 2.0.0**

- **Casos ejecutados:** 14 / 14
- **Tasa de aprobación:** 71,4 %
- **Defectos únicos:** 2

> **Recomendación de liberación:** No recomendada

## 1. Resumen ejecutivo

La evaluación de Portal Horizonte 2.0.0 cubrió siete requisitos en escritorio y móvil (resolución emulada). Las funcionalidades interactivas comprobadas (buscador de servicios, agendamiento con confirmación de servicio y horario, cancelación que restablece el formulario, validación de correo con recuperación del error y alcance de los controles por teclado) se observaron conforme a lo esperado dentro del alcance. Los dos incumplimientos se concentran en la accesibilidad del estado inicial: una imagen sin alternativa textual y un texto con contraste insuficiente. Con una tasa de aprobación del 71,4 % y cuatro casos obligatorios no aprobados, no se recomienda la liberación hasta corregir y reevaluar.

## 2. Objetivo y alcance

| Aspecto | Detalle |
| --- | --- |
| Producto | Portal Horizonte |
| Versión evaluada | 2.0.0 |
| Objetivo | Verificar los requisitos REQ-001 a REQ-007 mediante escaneos, inventario DOM y secuencias de interaccion declarativas sobre la pagina local autorizada, conservando resultados reales. |
| Dirección evaluada | http://127.0.0.1:8080/ |
| Entornos | escritorio, móvil |
| Fecha del informe | 27 de noviembre de 2026 a las 04:29 p. m. |

El alcance corresponde a las páginas y funcionalidades indicadas; los resultados no se extienden más allá de lo evaluado. El entorno móvil es una resolución emulada.

## 3. Indicadores generales de calidad

| Indicador | Valor |
| --- | --- |
| Casos planificados | 14 |
| Casos ejecutados | 14 |
| Aprobados | 10 |
| Fallidos | 4 |
| No ejecutados / bloqueados | 0 |
| Inconclusos / con error | 0 |
| Tasa de ejecución | 100,0 % |
| Tasa de aprobación | 71,4 % |
| Defectos únicos | 2 |

**Distribución de veredictos**

- Fallido: 4
- Aprobado: 10

_De 14 casos ejecutados, 10 se aprobaron y 4 fallaron. No hubo casos sin veredicto concluyente._

**Aprobación por categoría de prueba**

- Accesibilidad (4/8): 50,0 %
- Usabilidad (6/6): 100,0 %

_Accesibilidad concentra los fallos con 4 de 8 casos aprobados (50,0 %); el resto de categorías aprueban por encima de ese nivel._

**Defectos únicos por severidad**

- Alta: 1
- Media: 1

_De 2 defectos, 1 es de severidad alta o crítica y exige corrección prioritaria; el resto se planifica según impacto._

**Aprobación por entorno**

- escritorio (5/7): 71,4 %
- móvil (5/7): 71,4 %

_Escritorio y móvil presentan la misma aprobación (71,4 %); los fallos no dependen de la resolución._

Las tasas corresponden a las pruebas automatizadas dentro del alcance; no representan conformidad normativa integral. Los casos no ejecutados, bloqueados o inconclusos se cuentan y no se ocultan.

## 4. Análisis de resultados por requisito

| Requisito | Descripción | Resultado | Entornos |
| --- | --- | --- | --- |
| REQ-001 | Sin infracciones en escaneo automatizado de accesibilidad | Fallido | escritorio, móvil |
| REQ-002 | Imagenes con alternativas textuales apropiadas | Fallido | escritorio, móvil |
| REQ-003 | El buscador filtra correctamente los servicios | Aprobado | escritorio, móvil |
| REQ-004 | El formulario impide correo invalido y permite corregir | Aprobado | escritorio, móvil |
| REQ-005 | Confirmacion de agendamiento con servicio y horario | Aprobado | escritorio, móvil |
| REQ-006 | La cancelacion devuelve el formulario al estado inicial | Aprobado | escritorio, móvil |
| REQ-007 | Controles principales operables por teclado | Aprobado | escritorio, móvil |

**Resultados por requisito (casos aprobados / asociados)**

- REQ-001 (0/2): 0,0 %
- REQ-002 (0/2): 0,0 %
- REQ-003 (2/2): 100,0 %
- REQ-004 (2/2): 100,0 %
- REQ-005 (2/2): 100,0 %
- REQ-006 (2/2): 100,0 %
- REQ-007 (2/2): 100,0 %

_REQ-001, REQ-002 no alcanzan el 100 % de aprobación; REQ-003, REQ-004, REQ-005, REQ-006, REQ-007 aprueban todas sus comprobaciones._

### REQ-001 — Sin infracciones en escaneo automatizado de accesibilidad

Resultado dentro del alcance: Fallido (escritorio y móvil).

Comportamiento esperado: El escaneo reporta cero reglas con infracciones en desktop.

Comportamiento observado: Se encontró una imagen (img) sin atributo alt ni nombre accesible equivalente: <img src="agenda.svg" width="360" height="240">.

El escaneo automatizado del estado inicial reportó reglas con infracciones en escritorio y móvil, por lo que el requisito de no presentar infracciones no se satisface. Este requisito tiene dos defectos asociados (imagen sin alternativa textual y contraste insuficiente): ambos deben corregirse; resolver solo uno no satisface el requisito. No es un fallo funcional del portal, sino atributos de accesibilidad del marcado inicial.

### REQ-002 — Imagenes con alternativas textuales apropiadas

Resultado dentro del alcance: Fallido (escritorio y móvil).

Comportamiento esperado: Cero imagenes sin atributo alt con al menos una imagen inventariada.

Comportamiento observado: Se encontró una imagen (img) sin atributo alt ni nombre accesible equivalente: <img src="agenda.svg" width="360" height="240">.

El inventario del DOM encontró una imagen sin atributo alt ni nombre accesible equivalente en ambos entornos. El requisito de alternativas textuales apropiadas no se cumple porque esa imagen no ofrece ninguna alternativa. Añadir un alt es necesario, pero la prueba automatizada solo verifica la presencia del atributo, no que el texto sea apropiado; la pertinencia requiere revisión humana.

### REQ-003 — El buscador filtra correctamente los servicios

Resultado dentro del alcance: Aprobado (escritorio y móvil).

Comportamiento esperado: Queda visible unicamente la tarjeta del servicio Documentos.

Comportamiento observado: Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.

Al buscar un servicio específico quedó visible únicamente la tarjeta correspondiente (un resultado) y su texto coincidió con el término buscado, en escritorio y móvil. El comportamiento observado coincide con el esperado dentro del alcance comprobado.

### REQ-004 — El formulario impide correo invalido y permite corregir

Resultado dentro del alcance: Aprobado (escritorio y móvil).

Comportamiento esperado: Rechazo verificado con mensaje de correo invalido y recuperacion verificada tras la correccion (confirmacion visible).

Comportamiento observado: Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.

Con un correo inválido, el formulario mostró el mensaje de error y no completó el agendamiento; tras corregir el correo, el proceso se completó y apareció la confirmación. La recuperación del error quedó verificada en ambos entornos para el escenario de correo evaluado; no cubre todas las variantes de correo inválido.

### REQ-005 — Confirmacion de agendamiento con servicio y horario

Resultado dentro del alcance: Aprobado (escritorio y móvil).

Comportamiento esperado: Confirmacion visible que contiene el servicio Documentos y el horario 09:00.

Comportamiento observado: Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.

Tras agendar con datos válidos, la confirmación visible contuvo el texto del servicio (Documentos) y del horario (09:00), en escritorio y móvil. La comprobación verifica el texto mostrado en el DOM, no la persistencia ni el envío real; dentro de ese alcance, el comportamiento coincide con el esperado.

### REQ-006 — La cancelacion devuelve el formulario al estado inicial

Resultado dentro del alcance: Aprobado (escritorio y móvil).

Comportamiento esperado: Tras cancelar, la confirmacion queda oculta y los campos nombre y correo quedan vacios.

Comportamiento observado: Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.

Después de confirmar y cancelar, la confirmación quedó oculta y los campos de nombre y correo volvieron a estar vacíos, en ambos entornos. La cancelación devuelve al estado inicial los campos verificados; la comprobación cubre esos campos declarados, no necesariamente todo el estado de la página.

### REQ-007 — Controles principales operables por teclado

Resultado dentro del alcance: Aprobado (escritorio y móvil).

Comportamiento esperado: El campo de busqueda recibe foco tras la navegacion por teclado y, continuando con Tab, el campo de nombre del formulario tambien recibe foco.

Comportamiento observado: Todas las comprobaciones asociadas se observaron conforme a lo esperado en el alcance evaluado.

La navegación con Tab alcanzó el campo de búsqueda y, continuando, el campo de nombre del formulario, sin ratón, en escritorio y móvil. La comprobación verifica el ALCANCE de foco por teclado de los controles declarados en el orden observado; no equivale a demostrar la operabilidad completa por teclado (activación y uso de todos los controles) ni el comportamiento con lectores de pantalla.

## 5. Análisis de cumplimiento normativo

| Criterio | Resultado | Procedencia |
| --- | --- | --- |
| WCAG-1.1.1 — Contenido no textual (texto alternativo) | Incumplimiento observado | referenciado en el plan y confirmado por una regla |
| WCAG-1.4.3 — Contraste mínimo | Incumplimiento observado | descubierto durante la ejecución |
| WCAG-4.1.2 — Nombre, función, valor | Sin evidencia suficiente | referenciado en el plan |
| ISO25010-INTERACTION — Capacidad de interacción (ISO/IEC 25010) | Satisfecho en el alcance | referenciado en el plan |
| ISO9241-EFFECTIVENESS — Eficacia (ISO 9241-11) | Satisfecho en el alcance | referenciado en el plan |
| WCAG-2.1.1 — Operable por teclado | Satisfecho en el alcance | referenciado en el plan |
| WCAG-3.3.1 — Identificación de errores | Satisfecho en el alcance | referenciado en el plan |

### WCAG-1.1.1 — Contenido no textual (texto alternativo)

Resultado de las comprobaciones realizadas: Incumplimiento observado (referenciado en el plan y confirmado por una regla).

Contenido no textual: incumplimiento comprobado por el escaneo (regla image-alt) y el inventario del DOM; la imagen agenda.svg no tiene alternativa textual, en escritorio y móvil. La prueba confirma la ausencia del atributo; no evalúa si una eventual alternativa sería apropiada.

### WCAG-1.4.3 — Contraste mínimo

Resultado de las comprobaciones realizadas: Incumplimiento observado (descubierto durante la ejecución).

Contraste mínimo: criterio descubierto durante la ejecución (no referenciado explícitamente en el plan). La regla color-contrast midió una relación de 1,52:1 frente al mínimo exigido de 4,5:1. Se incluye porque la evidencia lo respalda.

### WCAG-4.1.2 — Nombre, función, valor

Resultado de las comprobaciones realizadas: Sin evidencia suficiente (referenciado en el plan).

Nombre, función, valor: referenciado en el plan para los casos de escaneo, pero ninguna regla infringida corresponde a 4.1.2. No se declara su incumplimiento por falta de evidencia específica; las infracciones observadas pertenecen a 1.1.1 y 1.4.3.

### ISO25010-INTERACTION — Capacidad de interacción (ISO/IEC 25010)

Resultado de las comprobaciones realizadas: Satisfecho en el alcance (referenciado en el plan).

Capacidad de interacción: la cancelación restableció los campos verificados de forma consistente; sin incumplimientos observados en ese alcance.

### ISO9241-EFFECTIVENESS — Eficacia (ISO 9241-11)

Resultado de las comprobaciones realizadas: Satisfecho en el alcance (referenciado en el plan).

Eficacia: las tareas de búsqueda y agendamiento se completaron con el resultado esperado en el DOM dentro del alcance; indicador técnico, no medición de satisfacción humana.

### WCAG-2.1.1 — Operable por teclado

Resultado de las comprobaciones realizadas: Satisfecho en el alcance (referenciado en el plan).

Operable por teclado: las comprobaciones verificaron que los controles declarados reciben foco con Tab en el orden observado. Es un indicador de alcance por teclado, no una demostración de operabilidad completa; no se observaron incumplimientos dentro de ese alcance.

### WCAG-3.3.1 — Identificación de errores

Resultado de las comprobaciones realizadas: Satisfecho en el alcance (referenciado en el plan).

Identificación de errores: ante un correo inválido se mostró un error identificable y se permitió corregirlo, para el escenario evaluado; no se observaron incumplimientos en ese alcance.

Las comprobaciones automatizadas cubren una parte de cada criterio; un caso fallido no implica incumplimiento de todos sus criterios planificados. Solo se declara incumplimiento cuando una regla o contrato lo respalda con evidencia. No se afirma conformidad integral con WCAG, ISO 25010 ni ISO 9241.

## 6. Defectos únicos encontrados

| Defecto | Severidad | Elemento | Criterio | Entornos | Ocurrencias |
| --- | --- | --- | --- | --- | --- |
| DEF-001 | Alta | una imagen (img) | WCAG-1.1.1 — Contenido no textual (texto alternativo) | escritorio, móvil | 4 |
| DEF-002 | Media | un párrafo de texto (.low-contrast) | WCAG-1.4.3 — Contraste mínimo | escritorio, móvil | 2 |

### DEF-001 — Imagen sin alternativa textual

Se detectó una imagen sin atributo alt ni nombre accesible equivalente (\["img"\]). Corresponde al criterio de contenido no textual.

| Aspecto | Detalle |
| --- | --- |
| Elemento afectado | una imagen (img) |
| Comportamiento esperado | Cada imagen con significado debe ofrecer una alternativa textual (atributo alt) o declararse decorativa. |
| Resultado observado | Se encontró una imagen (img) sin atributo alt ni nombre accesible equivalente: <img src="agenda.svg" width="360" height="240">. |
| Criterio aplicable | WCAG-1.1.1 — Contenido no textual (texto alternativo) |

Explicación del incumplimiento: La imagen del estado inicial no tiene alt, por lo que las personas que usan lectores de pantalla no reciben alternativa para su contenido; es un impacto comprobado por la evidencia. No consta si la imagen es informativa o decorativa, de modo que la corrección adecuada (alt descriptivo o marcado decorativo) debe decidirse con esa información. Severidad alta por afectar un requisito obligatorio. Corregirlo es necesario para REQ-002 y contribuye a REQ-001, pero REQ-001 también depende del defecto de contraste.

### DEF-002 — Contraste de color insuficiente

Se detectó texto con contraste de color insuficiente respecto a su fondo (\[".low-contrast"\]).

| Aspecto | Detalle |
| --- | --- |
| Elemento afectado | un párrafo de texto (.low-contrast) |
| Comportamiento esperado | El texto debe alcanzar al menos la relación de contraste mínima exigida (4.5:1) respecto a su fondo. |
| Resultado observado | El texto presenta una relación de contraste de 1.52:1 (color \#c5cbd0 sobre fondo \#f4f7fa), insuficiente para su tamaño. |
| Medición | Relación de contraste: observado 1.52:1, esperado 4.5:1 |
| Magnitud del incumplimiento | 2.98 por debajo del mínimo |
| Detalle | texto \#c5cbd0; fondo \#f4f7fa; tamaño 12.0pt (16px); peso normal |
| Criterio aplicable | WCAG-1.4.3 — Contraste mínimo |

**Relación de contraste: observado vs mínimo exigido**

- Observado: 1,52
- Mínimo exigido: 4,50

_El valor observado (1,52) queda por debajo del mínimo exigido (4,50); la corrección debe alcanzar o superar ese umbral._

Explicación del incumplimiento: El texto con clase .low-contrast presenta una relación de contraste de 1,52:1 (color \#c5cbd0 sobre fondo \#f4f7fa, 12 pt), por debajo del mínimo de 4,5:1 (2,98 por debajo). El impacto comprobado es la dificultad de lectura para personas con baja visión. Severidad media por su alcance localizado y prioridad alta por su visibilidad en el estado inicial.

Cada defecto se registra una sola vez aunque se detecte por varias comprobaciones o entornos; las ocurrencias reflejan las veces que se observó, no defectos distintos.

## 7. Impacto y riesgos

- Impacto comprobado: la imagen sin alternativa textual deja sin información a quienes usan lectores de pantalla, en escritorio y móvil; prioridad alta.
- Impacto comprobado: el texto de bajo contraste dificulta la lectura a personas con baja visión; alcance localizado al bloque afectado, prioridad alta por su visibilidad.
- Riesgo potencial de cumplimiento: liberar con incumplimientos confirmados de WCAG 1.1.1 y 1.4.3 puede comprometer la conformidad de accesibilidad; el alcance normativo integral no se evaluó.

## 8. Acciones correctivas priorizadas

| \# | Acción propuesta | Defecto | Prioridad | Criterio de aceptación |
| --- | --- | --- | --- | --- |
| 1 | Agregar un atributo alt descriptivo a la imagen, o declararla decorativa con alt vacío o role="presentation" para que las tecnologías de apoyo la omitan. | DEF-001 | Alta | Tras la corrección, una imagen (img) debe tener un alt descriptivo (o alt vacío si es decorativa) y el escaneo no debe reportar imágenes sin alternativa textual. |
| 2 | Ajustar el color del texto o del fondo para alcanzar al menos la relación de contraste mínima exigida por el criterio aplicable. | DEF-002 | Alta | Tras la corrección, un párrafo de texto (.low-contrast) debe alcanzar una relación de contraste de al menos 4.5:1 (o el mínimo aplicable según tamaño) y el escaneo no debe reportar la regla de contraste. |

## 9. Evaluación de criterios de salida

| Criterio | Estado |
| --- | --- |
| Tasa de ejecución | Cumplido |
| Tasa de aprobación | No cumplido |
| Obligatorios de prioridad alta aprobados | No cumplido |
| Sin defectos críticos abiertos | Cumplido |
| Evidencia requerida | Cumplido |

Estado global de los criterios de salida: No cumplido.

## 10. Conclusiones

- En las interacciones comprobadas (búsqueda, agendamiento, confirmación, cancelación, recuperación de error y alcance por teclado) el portal se comportó como se esperaba dentro del alcance; el alcance por teclado no equivale a operabilidad completa.
- Los dos incumplimientos son de accesibilidad del estado inicial, están localizados y son corregibles con cambios de marcado y estilos; REQ-001 depende de ambos, por lo que no basta corregir uno.
- La atribución normativa se apoya en las reglas realmente infringidas (WCAG 1.1.1 y 1.4.3); WCAG 4.1.2 no se declara incumplido por ausencia de evidencia específica.
- Antes de establecer que los criterios de salida se cumplen, tras corregir ambos defectos deben ejecutarse pruebas de confirmación de las correcciones y pruebas de regresión de las funcionalidades aprobadas, y volver a evaluar los criterios.

## 11. Recomendación de liberación

Recomendación: No recomendada.

Los criterios de salida no se cumplen: la tasa de aprobación (71,4 %) es inferior al 100 % exigido y cuatro casos obligatorios de prioridad alta (ACC-001 a ACC-004) no se aprobaron por los dos defectos de accesibilidad. No hay defectos críticos abiertos y la evidencia está completa, pero los incumplimientos confirmados de WCAG 1.1.1 y 1.4.3 justifican no recomendar la liberación. No se garantiza el resultado de las correcciones: deben verificarse con pruebas de confirmación y de regresión antes de reevaluar los criterios. La decisión final corresponde al responsable del producto.

El cierre documental y la verificación de integridad no constituyen una autorización de liberación.

## 12. Limitaciones relevantes

- Los resultados corresponden a comprobaciones automatizadas dentro del alcance evaluado; no miden satisfacción humana ni certifican conformidad normativa integral.
- El entorno móvil es una resolución emulada; no sustituye pruebas en dispositivos reales.
- Las ocurrencias de un defecto no equivalen a defectos distintos; cada defecto se consolida una sola vez.
- La evaluación cubre las páginas y funcionalidades indicadas; no se extiende a navegación entre páginas ni a envíos reales de formularios.
- Las métricas son técnicas, no tiempos de usuarios humanos. Satisfacción no evaluada.
- Las referencias WCAG no prueban cumplimiento individual ni integral. Ocurrencias no equivalen a defectos únicos.
- No se compara con otras versiones sin corridas equivalentes verificadas.
- Las tasas usan todos los casos planificados como denominador; no se excluyen casos no aplicables, bloqueados o sin veredicto.

Este informe incorpora un análisis interpretativo asistido por IA, validado contra los resultados deterministas; la IA no modifica veredictos, métricas ni evidencias.
