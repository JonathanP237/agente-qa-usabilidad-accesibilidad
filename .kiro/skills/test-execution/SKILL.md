---
name: test-execution
description: Dirige la ejecución de planes de usabilidad y accesibilidad aprobados mediante MCP, conserva resultados verificables y evita modificaciones del alcance o de las evidencias.
---

# Ejecución planificada

1. Identifica el plan solicitado y consulta get_test_plan. Para planes nuevos revisa oracleContract, supported y oracleRegistered en todos los casos; si alguno no es válido, detente. Si falta aprobación o el hash no coincide, detente y solicita al responsable que revise el plan mediante el comando local de aprobación. Nunca lo ejecutes tú ni modifiques archivos.
2. Confirma que la ejecución fue solicitada por el usuario y que el laboratorio está disponible. Inicia start_test_execution con el planId y planHash consultados. Conserva executionId.
3. Utiliza execute_test_case con executionId y testCaseId, sin sustituir herramientas ni parámetros. Prioriza casos obligatorios y de prioridad alta según el plan revisado. En fase 12C hay seis adaptadores automatizados: analyze_keyboard, analyze_page, scan_accessibility, scan_accessibility_states, run_usability_tasks y analyze_error_recovery. Si execute_test_case abre PLANNED_WALKTHROUGH_STARTED, carga cognitive-walkthrough y usa las herramientas planificadas con los tres identificadores. No cierres la corrida con una sesión abierta. Si no hay oráculo concluyente, conserva INCONCLUSIVE; no sustituyas por herramientas directas.
4. No repitas casos ya procesados. Si existe un intento sin confirmar o error de persistencia, informa el problema; no borres bloqueos ni evidencias y no inicies otra corrida para ocultarlo.
5. Consulta get_execution_status. Distingue PASSED, FAILED, ERROR, INCONCLUSIVE, BLOCKED y pendientes. El veredicto de teclado se limita a su contrato técnico: no prueba contenido exacto del carrito ni conformidad normativa. No inventes resultados, métricas, defectos ni satisfacción humana.
6. Finaliza con finish_test_execution cuando corresponda. Los casos no ejecutados permanecen registrados como BLOCKED. COMPLETED no significa aprobación del producto; INTERRUPTED no equivale a un fallo del producto. No declares integridad sellada: la revisión de defectos es posterior.
7. Resume alcance, estados, evidencia, brechas y limitaciones. Conserva identificadores. No leas informes masivos si el resumen es suficiente.

## Análisis posterior de corrida (fase 12D)

Una vez finalizada la corrida, consulta analyze_execution_evidence con kind accessibility o metrics cuando existan los casos respectivos. No repitas las herramientas de navegador. Las métricas se calculan por invocación de tarea; no las confundas con tiempos del agente. Para un caso de recuperación utiliza prepare_execution_heuristic_review y luego validate_execution_heuristic_review con el hash del paquete, executionId, testCaseId y review.sourceInvocationId de recuperación. Conserva las limitaciones: H01/H05/H09 tienen evidencia parcial; las demás pueden quedar INSUFFICIENT_EVIDENCE. No declares defectos confirmados ni cambies veredictos. Las justificaciones son propuestas y requieren revisión. No uses resultados de corridas externas como evidencia del plan.

## WEB_UI_ASSERTIONS
En WEB, las operaciones run_usability_tasks, analyze_error_recovery y analyze_keyboard con este oráculo se ejecutan exclusivamente mediante execute_test_case, con el contrato ya aprobado. No llamar las herramientas directas históricas ni elegir acciones nuevas durante la corrida. Distingue el fallo de una comprobación (FAILED), error de interacción (ERROR) e historial insuficiente (INCONCLUSIVE). No ejecutar análisis derivados históricos de métricas o heurísticas sobre esta evidencia.
