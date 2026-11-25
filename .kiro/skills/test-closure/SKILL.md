---
name: test-closure
description: Evalúa criterios de salida de corridas formales revisadas y verifica cierre documental humano externo, sin liberar productos.
---
# Cierre documental y criterios de salida
1. Consulta la corrida existente, no inicies ni repitas pruebas. Carga el esquema real de evaluate_execution_exit.
2. Evalúa y presenta cada criterio y sus valores. Las tasas usan todos los casos planificados como denominador. Un error o ausencia de evidencia no se convierte en aprobación.
3. Distingue criterios MET/NOT_MET/UNKNOWN de closureEligible y releaseRecommendation. Conserva defectos abiertos, resultados y brechas. Ausencia de críticos registrados no significa ausencia universal de defectos.
4. Si closureEligible es false, informa blockers y detente. Si true, entrega evaluationHash y solicita revisión humana externa. El humano decide ejecutar pnpm close:execution; el agente jamás lo ejecuta ni simula su resultado.
5. Tras confirmación del usuario, consulta verify_execution_closure. Solo un resultado VERIFIED permite afirmar que se verificó el sello v2; no equivale a conformidad WCAG ni autorización de liberación. Si falla, detente sin reparar o borrar registros.
6. El sello cubre plan, aprobación, resultados, evidencias registradas y propuesta/revisión de triage. No abarca PNG referenciados externamente, informes derivados externos, ni protege frente a una reescritura completa por un actor con acceso al almacenamiento.
