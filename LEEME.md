# Portal Horizonte
Ejemplo local de un portal de citas para probar UXA-QA Agent. Sin npm, dependencias ni servicios externos. Requiere Node.js.

1. Abrir PowerShell en la carpeta `portal-horizonte/` y ejecutar `node server.cjs`.
2. Mantener abierta la terminal y abrir http://127.0.0.1:8080/ en el navegador.
3. Entregar al agente `requisitos.md`, la URL, la versión 2.0.0 y el alcance autorizado.

Usar datos ficticios: Ana Prueba, prueba@example.com, Documentos, 09:00. No envía ni almacena datos personales. Recargar reinicia la sesión. Para detenerlo, Ctrl+C.

La aplicación contiene deliberadamente problemas de accesibilidad. La hoja de requisitos no revela su ubicación ni los resultados esperados de cada prueba; sirve para una evaluación independiente. El agente original aún está restringido a UXA Store; se requiere la generalización antes de usar este portal en una ejecución formal.
