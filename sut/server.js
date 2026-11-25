
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

import { renderPage } from "./page.js";

const HOST = "127.0.0.1";
const PORT = 3000;

const assets = new Map([
    [
        "/styles.css",
        {
            file: new URL("./public/styles.css", import.meta.url),
            type: "text/css; charset=utf-8"
        }
    ],
    [
        "/app.js",
        {
            file: new URL("./public/app.js", import.meta.url),
            type: "text/javascript; charset=utf-8"
        }
    ]
]);

const server = createServer(async (request, response) => {

    try {

        const url = new URL(
            request.url,
            `http://${HOST}:${PORT}`
        );

        if (request.method !== "GET") {

            response.writeHead(405, {
                Allow: "GET"
            });

            response.end("Método no permitido");
            return;

        }

        if (url.pathname === "/") {

            response.writeHead(302, {
                Location: "/v1/"
            });

            response.end();
            return;

        }

        if (["/v1/", "/v2/"].includes(url.pathname)) {

            const improved = url.pathname === "/v2/";

            response.writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store"
            });

            response.end(renderPage(improved));
            return;

        }

        const asset = assets.get(url.pathname);

        if (asset) {

            const content = await readFile(asset.file);

            response.writeHead(200, {
                "Content-Type": asset.type,
                "Cache-Control": "no-store"
            });

            response.end(content);
            return;

        }

        response.writeHead(404, {
            "Content-Type": "text/plain; charset=utf-8"
        });

        response.end("Página no encontrada");

    } catch (error) {

        console.error(error);

        response.writeHead(500, {
            "Content-Type": "text/plain; charset=utf-8"
        });

        response.end("Error interno del servidor");

    }

});

server.listen(PORT, HOST, () => {

    console.log("UXA Store iniciada correctamente");

    console.log(`Versión 1.0.0: http://${HOST}:${PORT}/v1/`);

    console.log(`Versión 1.0.1: http://${HOST}:${PORT}/v2/`);

});
