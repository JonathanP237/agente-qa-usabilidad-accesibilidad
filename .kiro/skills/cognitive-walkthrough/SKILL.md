---
name: cognitive-walkthrough
description: Realiza recorridos cognitivos y pruebas de usabilidad mediante observacion, seleccion de acciones, interaccion MCP y verificacion independiente de objetivos en aplicaciones web. Usar para evaluar tareas, navegacion, descubrimiento de controles y retroalimentacion.
---

# Recorrido cognitivo asistido por IA

## Propósito

Evaluar la capacidad del agente para descubrir y realizar
una tarea en una interfaz, identificando posibles barreras
de aprendizaje, comprensión e interacción.

No sustituye pruebas empíricas con usuarios humanos.

## Entradas

Identificar:

- Sistema y versión bajo prueba.
- Objetivo de la tarea.
- Contexto de interacción.
- Dispositivo o resolución.
- Identificador del objetivo verificable, si existe.
- Restricciones y alcance autorizado.

Si falta información imprescindible, solicitarla.

## Procedimiento

### 1. Observación inicial

Utilizar open_walkthrough para abrir el sistema.

Examinar:

- Texto de la interfaz.
- Controles disponibles.
- Etiquetas y contexto.
- Acciones permitidas.
- Estado inicial.
- Limitaciones de observación.

No consultar el código fuente para descubrir el camino
durante el recorrido cognitivo.

### 2. Análisis de la siguiente acción

Antes de actuar, considerar:

1. ¿Resulta identificable el objetivo intermedio?
2. ¿Existe una acción reconocible para alcanzarlo?
3. ¿El texto o contexto permite relacionar la acción
   con el objetivo?
4. ¿Qué retroalimentación debería producir el sistema?

Seleccionar una acción usando la observación actual.

### 3. Interacción

Utilizar perform_interaction.

- Utilizar sessionId y observationId vigentes.
- Seleccionar un control realmente observado.
- Respetar allowedActions.
- No inventar selectores.
- No repetir una acción sin justificación.

### 4. Retroalimentación

Examinar la observación posterior.

Comprobar si existe:

- Cambio observable del estado.
- Confirmación de la operación.
- Mensaje de error o advertencia.
- Información suficiente para continuar.
- Posibles dificultades de comprensión.

Si el resultado no es el esperado, reconsiderar la
siguiente acción dentro del presupuesto disponible.

### 5. Verificación independiente

Cuando exista un objetivo configurado, utilizar
verify_walkthrough_goal.

Interpretar:

- VERIFIED: objetivo comprobado.
- NOT_ACHIEVED: condiciones esperadas no satisfechas.
- INCONCLUSIVE: evidencia insuficiente o inconsistente.
- NOT_CONFIGURED: no existe un verificador aplicable.

No sustituir el veredicto por una conclusión propia.

### 6. Finalización

Utilizar close_walkthrough antes de terminar.

Registrar la ruta del informe y el identificador
de la sesión.

## Interpretación de usabilidad

Considerar:

- Eficacia técnica de la tarea.
- Cantidad de acciones necesarias.
- Reintentos y errores observados.
- Claridad de las etiquetas.
- Reconocimiento de acciones.
- Visibilidad del estado del sistema.
- Calidad de la retroalimentación.

Relacionar observaciones con las heurísticas de Nielsen
cuando exista evidencia suficiente.

Utilizar eficacia y eficiencia automatizadas como
indicadores técnicos relacionados con ISO 9241-11.

No presentarlos como mediciones empíricas humanas.

No inferir satisfacción humana ni conformidad WCAG
a partir de este recorrido.

## Presentación de resultados

Entregar un resumen que incluya:

- Objetivo.
- Identificador de sesión.
- Acciones realizadas.
- Resultado del verificador.
- Observaciones de usabilidad.
- Posibles dificultades y recomendaciones.
- Evidencias y ruta del informe.
- Limitaciones.

Conservar la distinción entre evidencia observada
e interpretación del agente.

## Dentro de un plan aprobado (prioridad sobre el procedimiento exploratorio)

Usa execute_test_case para abrir el caso AI_ASSISTED. Utiliza exclusivamente interact_planned_walkthrough, verify_planned_walkthrough y finish_planned_walkthrough con executionId, testCaseId y sessionId devueltos. Elige controles de la observación actual, nunca de ejemplos anteriores. No uses herramientas exploratorias directas para casos del plan. Si no puedes continuar, abort_planned_walkthrough; no inventes veredictos ni satisfacción humana. El resultado del cierre pertenece al verificador y al oráculo registrado.

En cada interacción planificada aporta rationale breve, basado en la observación vigente. Se registra como justificación declarada por el solicitante, no como evidencia independiente de la corrección de su razonamiento.
