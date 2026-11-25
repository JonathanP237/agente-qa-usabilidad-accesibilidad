# Guía de referencia WCAG 2.2

## Alcance

El objetivo del proyecto es evaluar criterios
WCAG 2.2 de niveles A y AA mediante métodos
automatizados y análisis asistido por IA.

La evaluación no constituye una certificación
ni una declaración integral de conformidad.

## Principios

- Perceptible.
- Operable.
- Comprensible.
- Robusto.

## Criterios de referencia iniciales

| Criterio | Nombre | Nivel |
|---|---|---|
| 1.1.1 | Contenido no textual | A |
| 1.3.1 | Información y relaciones | A |
| 1.4.3 | Contraste mínimo | AA |
| 1.4.10 | Reajuste del contenido | AA |
| 1.4.11 | Contraste no textual | AA |
| 2.1.1 | Teclado | A |
| 2.1.2 | Sin trampas para el foco del teclado | A |
| 2.4.3 | Orden del foco | A |
| 2.4.7 | Foco visible | AA |
| 2.4.11 | Foco no oculto mínimo | AA |
| 2.5.3 | Etiqueta en el nombre | A |
| 2.5.8 | Tamaño del objetivo mínimo | AA |
| 3.1.1 | Idioma de la página | A |
| 3.3.1 | Identificación de errores | A |
| 3.3.2 | Etiquetas o instrucciones | A |
| 3.3.3 | Sugerencias ante errores | AA |
| 4.1.2 | Nombre, función, valor | A |
| 4.1.3 | Mensajes de estado | AA |

Este catálogo es inicial y no representa todos
los criterios WCAG 2.2 A y AA.

La inclusión de un criterio no significa
que exista una herramienta capaz de verificarlo
completamente.

## Correspondencias de etiquetas

| Etiqueta axe-core | Criterio |
|---|---|
| wcag111 | 1.1.1 |
| wcag131 | 1.3.1 |
| wcag143 | 1.4.3 |
| wcag211 | 2.1.1 |
| wcag243 | 2.4.3 |
| wcag247 | 2.4.7 |
| wcag253 | 2.5.3 |
| wcag258 | 2.5.8 |
| wcag311 | 3.1.1 |
| wcag331 | 3.3.1 |
| wcag332 | 3.3.2 |
| wcag412 | 4.1.2 |
| wcag413 | 4.1.3 |

Utilizar las etiquetas devueltas por el motor
para establecer la relación real de cada regla.

No inventar relaciones normativas.

## Impacto y prioridad

axe-core utiliza categorías de impacto:

- critical
- serious
- moderate
- minor

Estas categorías no corresponden a los niveles
A, AA y AAA de WCAG.

La prioridad de corrección debe justificarse
considerando el impacto, las tareas afectadas,
el alcance y los riesgos del problema.

## Criterio 2.5.3: etiqueta en el nombre

El nombre accesible de un componente con etiqueta
textual visible debe incluir dicho texto.

Un nombre accesible más descriptivo puede ser útil,
pero debe preservar el texto de la etiqueta visible.

Ejemplo:

Texto visible: Agregar al carrito.

Nombre accesible propuesto:
Agregar al carrito: Teclado mecánico.

La corrección propuesta debe comprobarse
mediante una evaluación posterior.

## Limitaciones

Los escaneos automatizados no permiten determinar
por sí solos la conformidad integral.

La ausencia de infracciones detectadas no significa
ausencia de barreras de accesibilidad.

No confundir una evaluación automatizada
con una evaluación empírica con usuarios.

## Referencias oficiales

- WCAG 2.2:
  https://www.w3.org/TR/WCAG22/

- Referencia rápida WCAG:
  https://www.w3.org/WAI/WCAG22/quickref/

- Comprender el criterio 2.5.3:
  https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html

- Evaluación de accesibilidad:
  https://www.w3.org/WAI/test-evaluate/

- Documentación axe-core:
  https://github.com/dequelabs/axe-core/blob/develop/doc/API.md

- Catálogo de reglas axe-core:
  https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md