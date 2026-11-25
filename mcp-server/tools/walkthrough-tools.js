import {
    GOAL_ID,
    observeGoalState,
    evaluateGoal
} from "../../core/usability/goal-verifier.js";

import * as z from "zod/v4";

import { chromium } from "playwright";

import { randomUUID } from "node:crypto";

import { mkdir } from "node:fs/promises";

import { join } from "node:path";

import { fileURLToPath } from "node:url";


import {

    observeInterface,

    performInteraction,

    releaseObservation

} from "../../core/usability/interaction-observer.js";


import {

    writeJsonAtomic

} from "../../core/storage/json-storage.js";


// Sistemas autorizados para esta primera evaluación.

const TARGETS = {

    "1.0.0": "http://127.0.0.1:3000/v1/",

    "1.0.1": "http://127.0.0.1:3000/v2/"

};


const VIEWPORTS = {

    desktop: {

        width: 1440,

        height: 900

    },

    mobile: {

        width: 390,

        height: 844

    }

};


const MAX_ACTIONS = 8;


const REPORTS_DIRECTORY = fileURLToPath(

    new URL(

        "../../reports/agent-walkthrough/",

        import.meta.url

    )

);


// Formato de respuesta MCP.

function response(data) {

    return {

        content: [

            {

                type: "text",

                text: JSON.stringify(data)

            }

        ]

    };

}


// Registra las herramientas en nuestro servidor MCP.

export function registerWalkthroughTools(server, { reportsDirectory = REPORTS_DIRECTORY, launch = options => chromium.launch(options), planned = false } = {}) {

    let session = null;

    let busy = false;


    // Evita operaciones simultáneas sobre la sesión.

    function exclusive(handler) {

        return async args => {

            if (busy) {

                throw new Error(
                    "Existe una operación en curso"
                );

            }

            busy = true;


            try {

                return await handler(args);

            } finally {

                busy = false;

            }

        };

    }


    // Comprueba que la sesión solicitada existe.

    function requireSession(sessionId) {

        if (

            !session ||

            session.report.sessionId !== sessionId

        ) {

            throw new Error(
                "Sesión inexistente o cerrada"
            );

        }

        return session;

    }


    // Persiste el historial de la sesión.

    async function persist(current) {

        await writeJsonAtomic(

            join(current.directory, "walkthrough.json"),

            current.report

        );

    }


    async function verifyCurrentGoal(current, phase) {

        const report = current.report;

        const completedInteractions = report.history.filter(

            item =>

                item.event === "INTERACTION" &&

                item.execution.attempted === true &&

                item.execution.status === "ACTION_COMPLETED"

        ).length;


        const final = report.goalId

            ? await observeGoalState(

                current.page,

                report.targetUrl

            )

            : null;


        const verification = evaluateGoal({

            goalId: report.goalId,

            initial: report.goalBaseline,

            final,

            completedInteractions

        });


        report.goalVerified =
            verification.goalVerified;

        report.goalVerification =
            verification;


        report.history.push({

            event: "GOAL_VERIFICATION",

            phase,

            recordedAt: new Date().toISOString(),

            verification

        });


        return verification;

    }

    // HERRAMIENTA 1: ABRIR UNA SESIÓN.

    server.registerTool(

        "open_walkthrough",

        {

            title: "Abrir recorrido de usabilidad",

            description:
                "Abre UXA Store y observa los controles disponibles. " +
                "Utiliza esta herramienta para descubrir la interfaz " +
                "antes de seleccionar acciones. Devuelve sessionId " +
                "y observationId. Solo opera sobre el laboratorio autorizado.",

            inputSchema: z.object({
                version: z.enum(["1.0.0", "1.0.1"]),
                device: z.enum(["desktop", "mobile"]),
                goal: z.string().min(1).max(250),
                goalId: z.literal(GOAL_ID).optional(),
                headed: z.boolean().optional()
            })

        },


        exclusive(async ({
            version,
            device,
            goal,
            goalId = null,
            headed = false,
            planBinding = null
        }) => {

            if (session) {

                throw new Error(

                    "Cierra la sesión anterior antes de abrir otra"

                );

            }


            const sessionId = randomUUID();

            const directory = join(
                reportsDirectory,
                sessionId
            );


            const url = TARGETS[version];


            await mkdir(directory, {

                recursive: true

            });


            let browser;


            try {

                browser = await launch({

                    headless: !headed

                });


                const context = await browser.newContext({

                    viewport: VIEWPORTS[device],

                    locale: "es-CO",

                    serviceWorkers: "block"

                });


                // Bloquea peticiones HTTP externas
                // al origen local autorizado.

                await context.route("**/*", async route => {

                    const requestUrl = new URL(
                        route.request().url()
                    );


                    if (

                        requestUrl.origin ===

                        new URL(url).origin &&
                        (!planned || !route.request().isNavigationRequest() ||
                            (requestUrl.pathname === new URL(url).pathname && requestUrl.search === new URL(url).search))

                    ) {

                        await route.continue();

                    } else {

                        await route.abort();

                    }

                });


                const page = await context.newPage();

                page.setDefaultTimeout(5000);


                const navigation = await page.goto(

                    url,

                    {

                        waitUntil: "load",

                        timeout: 15000

                    }

                );


                if (

                    navigation?.status() !== 200 ||

                    page.url() !== url

                ) {

                    throw new Error(
                        "No se pudo abrir la aplicación esperada"
                    );

                }


                const snapshot = await observeInterface(page);

                const goalBaseline = goalId

                    ? await observeGoalState(page, url)

                    : null;


                const report = {

                    type: "AGENT_WALKTHROUGH",
                    ...(planned ? { planBinding } : {}),

                    sessionId,

                    goal,

                    version,

                    device,

                    targetUrl: url,

                    browserVersion: browser.version(),

                    measurementMode: "AGENT_ASSISTED",

                    headed,

                    status: "ACTIVE",

                    startedAt: new Date().toISOString(),

                    finishedAt: null,

                    goalId,

                    goalBaseline,

                    goalVerification: null,

                    goalVerified: null,


                    maxActions: MAX_ACTIONS,

                    actionRequests: 0,

                    history: [

                        {

                            event: "INITIAL_OBSERVATION",

                            observation: snapshot.observation

                        }

                    ],

                    limitations: [

                        "No participaron usuarios humanos.",

                        "El agente inspecciona una representación parcial del DOM.",

                        "Completar una acción no demuestra alcanzar el objetivo.",

                        "No se realiza una medición de satisfacción humana."

                    ]

                };


                const current = {

                    browser,

                    context,

                    page,

                    snapshot,

                    directory,

                    report

                };


                await persist(current);

                session = current;


                return response({

                    sessionId,

                    goal,

                    goalId,

                    goalBaseline,

                    status: report.status,

                    remainingActions: MAX_ACTIONS,

                    observation: snapshot.observation

                });


            } catch (error) {

                if (browser) {

                    await browser.close();

                }

                throw error;

            }

        })

    );


    // HERRAMIENTA 2: INTERACTUAR CON LA APLICACIÓN.

    server.registerTool(

        "perform_interaction",

        {

            title: "Ejecutar interacción de usabilidad",

            description:

                "Realiza una acción sobre un control de la observación actual. " +

                "Selecciona el control usando su controlId y utiliza únicamente " +

                "sus allowedActions. Devuelve el nuevo estado de la interfaz. " +

                "ACTION_COMPLETED no equivale a una prueba aprobada.",


            inputSchema: z.object({

                sessionId: z.string().uuid(),

                observationId: z.string().uuid(),

                controlId: z.string().regex(/^C\d+$/),

                action: z.enum(["click", "fill"]),

                value: z.string().max(120).optional()

            })

        },


        exclusive(async request => {

            const current = requireSession(
                request.sessionId
            );


            if (

                current.report.status !== "ACTIVE" ||

                !current.snapshot

            ) {

                throw new Error(
                    "La sesión no permite nuevas interacciones"
                );

            }


            if (current.report.actionRequests >= MAX_ACTIONS) {

                throw new Error(

                    "Se alcanzó el límite de interacciones"

                );

            }


            current.report.actionRequests++;

            current.report.goalVerified = null;

            current.report.goalVerification = null;


            const previous = current.snapshot;
                if (planned && current.page.url().split("#")[0] !== current.report.targetUrl) throw new Error("Navegación fuera del alcance aprobado");


            const execution = await performInteraction(

                previous,

                request

            );


            const event = {

                event: "INTERACTION",

                step: current.report.actionRequests,

                recordedAt: new Date().toISOString(),

                request: {

                    observationId: request.observationId,

                    controlId: request.controlId,

                    action: request.action,

                    value: request.value ?? null,
                    ...(planned ? { agentRationale: request.rationale } : {})

                },

                execution,

                observation: null

            };


            current.report.history.push(event);


            await releaseObservation(previous);

            current.snapshot = null;


            // Observa el estado posterior a la acción.

            try {

                current.snapshot = await observeInterface(
                    current.page
                );


                event.observation =

                    current.snapshot.observation;


            } catch (error) {

                event.observationError = error.message;

                current.report.status = "OBSERVATION_ERROR";

            }


            await persist(current);


            return response({

                sessionId: request.sessionId,

                status: current.report.status,

                execution,

                remainingActions:

                    MAX_ACTIONS -

                    current.report.actionRequests,

                observation: event.observation,

                observationError:

                    event.observationError ?? null

            });

        })

    );


    // HERRAMIENTA 3: CERRAR LA SESIÓN.


    server.registerTool(

        "verify_walkthrough_goal",

        {

            title: "Verificar objetivo del recorrido",

            description:

                "Comprueba independientemente el objetivo " +

                "configurado para la sesión. Consulta el " +

                "estado real del sistema y las interacciones " +

                "registradas. Devuelve VERIFIED, NOT_ACHIEVED, " +

                "INCONCLUSIVE o NOT_CONFIGURED. " +

                "No permite que el agente asigne el veredicto.",


            inputSchema: z.object({

                sessionId: z.string().uuid()

            })

        },


        exclusive(async ({ sessionId }) => {

            const current = requireSession(sessionId);


            const verification = await verifyCurrentGoal(

                current,

                "REQUESTED_BY_AGENT"

            );


            await persist(current);


            return response({
                sessionId,
                goalId: current.report.goalId,
                verification
            });

        })

    );

    // HERRAMIENTA 4: CERRAR LA SESIÓN.

    server.registerTool(
        "close_walkthrough",

        {

            title: "Cerrar recorrido de usabilidad",

            description:

                "Verifica el objetivo configurado, finaliza la sesión, " +

                "cierra el navegador y conserva el historial. " +

                "El resultado depende del verificador independiente.",

            inputSchema: z.object({

                sessionId: z.string().uuid()

            })

        },


        exclusive(async ({ sessionId }) => {

            const current = requireSession(sessionId);


            const finalVerification = await verifyCurrentGoal(

                current,

                "BEFORE_CLOSE"

            );


            await persist(current);


            await releaseObservation(current.snapshot);

            await current.browser.close();


            current.report.status = "CLOSED";

            current.report.finishedAt =
                new Date().toISOString();


            session = null;


            await persist(current);


            const interactions = current.report.history.filter(

                item => item.event === "INTERACTION"

            );


            return response({

                sessionId,

                status: current.report.status,

                goal: current.report.goal,

                goalId: current.report.goalId,

                goalVerified: finalVerification.goalVerified,

                goalVerification: finalVerification,

                interactionRequests: interactions.length,

                attempted: interactions.filter(

                    item => item.execution.attempted

                ).length,

                completed: interactions.filter(

                    item =>

                        item.execution.status === "ACTION_COMPLETED"

                ).length,

                report: join(
                    current.directory,
                    "walkthrough.json"
                )

            });

        })

    );

    // Solo para el controlador privado; no se expone al cliente MCP.
    return { abort: exclusive(async () => {
        if (!session) return;
        const current = session;
        try { await current.browser.close(); }
        finally { session = null; }
        current.report.status = "ABORTED";
        current.report.finishedAt = new Date().toISOString();
        current.report.goalVerified = null;
        current.report.goalVerification = null;
        await persist(current);
    }) };
}

// Instancia separada: las sesiones exploratorias nunca se importan a un plan.
export function createPlannedWalkthroughDriver(options) {
    const handlers = new Map();
    const controller = registerWalkthroughTools({registerTool(name, config, fn) {
        handlers.set(name, fn);
    }}, {...options, planned:true});
    const call = async (name, args) => {
        const reply = await handlers.get(name)(args);
        return JSON.parse(reply.content[0].text);
    };
    return {
        open: (args, planBinding) => call("open_walkthrough", {...args, planBinding}),
        interact: args => call("perform_interaction", args),
        verify: args => call("verify_walkthrough_goal", args),
        close: args => call("close_walkthrough", args),
        abort: controller.abort
    };
}
