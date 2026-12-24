const APP = "https://zerup.plumabyte.app";

/**
 * zerup.plumabyte.com só encaminha. Sessão, biometria e app instalado pertencem a um endereço,
 * então o Zerup responde em um só.
 */
export default {
  fetch(request: Request): Response {
    const { pathname, search } = new URL(request.url);
    return new Response(null, { status: 302, headers: { location: APP + pathname + search, "referrer-policy": "no-referrer" } });
  },
};
