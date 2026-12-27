
const CACHE = "shopping-list-v1.0.1";
const CACHE_PREFIX = "shopping-list-";

const FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./firebase.js",
    "./manifest.json",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];

// INSTALAÇÃO
self.addEventListener("install", event => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE);
            await cache.addAll(FILES);
            await self.skipWaiting();
        })()
    );
});

// ATIVAÇÃO
self.addEventListener("activate", event => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();

            await Promise.all(
                keys
                    .filter(key =>
                        key.startsWith(CACHE_PREFIX) &&
                        key !== CACHE
                    )
                    .map(key => caches.delete(key))
            );

            await self.clients.claim();
        })()
    );
});

// NETWORK FIRST PARA ARQUIVOS LOCAIS
self.addEventListener("fetch", event => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Não intercepta Firebase nem outros serviços externos.
    if (url.origin !== self.location.origin) return;

    event.respondWith(
        (async () => {
            try {
                // Primeiro tenta buscar no servidor.
                const response = await fetch(request);

                // Guarda somente respostas válidas.
                if (response.ok && response.type === "basic") {
                    const cache = await caches.open(CACHE);
                    await cache.put(request, response.clone());
                }

                return response;

            } catch (error) {
                // Se a rede falhar, tenta utilizar o cache.
                const cached = await caches.match(request);

                if (cached) return cached;

                // Se for uma navegação, tenta carregar a página inicial.
                if (request.mode === "navigate") {
                    const fallback = await caches.match("./index.html");

                    if (fallback) return fallback;
                }

                return new Response(
                    "Você está offline e este arquivo não está disponível no cache.",
                    {
                        status: 503,
                        headers: {
                            "Content-Type": "text/plain; charset=utf-8"
                        }
                    }
                );
            }
        })()
    );
});
