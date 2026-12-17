/*
 * Parte do service worker que cuida das notificações. O resto (cache do app)
 * é gerado pelo Workbox na compilação, que importa este arquivo.
 */

self.addEventListener("push", (event) => {
  let nota = {};
  try {
    nota = event.data ? event.data.json() : {};
  } catch {
    // conteúdo ilegível: ainda assim mostramos um aviso genérico
  }
  const titulo = typeof nota.title === "string" && nota.title ? nota.title : "Zerup";
  const url = typeof nota.url === "string" && nota.url.startsWith("/") ? nota.url : "/atividade";
  // Sempre mostrar algo: iPhone e Chrome cancelam a assinatura de quem recebe push e fica calado.
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(titulo, {
        body: typeof nota.body === "string" && nota.body ? nota.body : "Tem novidade nas suas contas.",
        icon: "/pwa-192x192.png",
        badge: "/badge-96x96.png",
        tag: typeof nota.tag === "string" ? nota.tag : undefined,
        renotify: Boolean(nota.tag),
        data: { url },
      });
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const j of janelas) {
        if (new URL(j.url).origin === self.location.origin) {
          j.postMessage({ tipo: "atualizar" });
        }
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const caminho = (event.notification.data && event.notification.data.url) || "/atividade";
  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin);
      if (aberta) {
        // o app já está aberto: ele mesmo navega, sem recarregar a página
        aberta.postMessage({ tipo: "abrir", url: caminho });
        await aberta.focus();
        return;
      }
      await self.clients.openWindow(caminho);
    })(),
  );
});

// O navegador trocou a assinatura por conta própria: registra a nova no servidor.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const opcoes = event.oldSubscription && event.oldSubscription.options;
      if (!opcoes || !opcoes.applicationServerKey) return;
      const nova =
        event.newSubscription ||
        (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: opcoes.applicationServerKey }));
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(nova.toJSON()),
      });
    })().catch(() => undefined),
  );
});
