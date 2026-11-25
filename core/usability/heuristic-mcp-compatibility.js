// Normaliza únicamente la omisión de referencias en propuestas MCP sin evidencia.
// Los validadores internos conservan sus reglas y reciben arreglos explícitos.
export function normalizeHeuristicMcpInput(input) {
    if (!input || !Array.isArray(input.review?.evaluations)) {
        throw new TypeError('Propuesta heurística MCP inválida');
    }
    const evaluations = input.review.evaluations.map(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new TypeError('Evaluación heurística inválida');
        }
        if (!Object.hasOwn(item, 'evidenceIds')) {
            if (item.status !== 'INSUFFICIENT_EVIDENCE') {
                throw new Error('No se admite una valoración sin evidencia');
            }
            return { ...item, evidenceIds: [] };
        }
        if (!Array.isArray(item.evidenceIds)) {
            throw new TypeError('evidenceIds debe ser un arreglo');
        }
        if (item.evidenceIds.length === 0 && item.status !== 'INSUFFICIENT_EVIDENCE') {
            throw new Error('No se admite una valoración sin evidencia');
        }
        return { ...item, evidenceIds: [...item.evidenceIds] };
    });
    return { ...input, review: { ...input.review, evaluations } };
}
