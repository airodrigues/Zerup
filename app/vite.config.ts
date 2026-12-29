import { cloudflare } from "@cloudflare/vite-plugin";
import { hostname } from "node:os";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Com os dois instalados no celular, o nome mostra qual é o de teste.
const homologacao = process.env.CLOUDFLARE_ENV === "homologacao";
const appName = homologacao ? "Zerup Teste" : "Zerup";
const wifiHost = hostname().split(".")[0]!.toLowerCase() + ".local";

// Volta ao IP do servidor para aproveitar a sessão já aberta nesse aparelho.
const localSession: Connect.NextHandleFunction = (req, res, next) => {
  const address = req.socket.localAddress?.replace(/^::ffff:/, "");
  if (req.method !== "GET" || req.headers.host?.split(":")[0] !== wifiHost ||
      !address || !/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address) ||
      !/^\/(?:convite|g|grupos)\/[A-Za-z0-9_-]+$/.test(req.url ?? "")) return next();
  res.writeHead(302, {
    Location: `http://${address}:${req.socket.localPort}${req.url}`,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  res.end();
};

// `--mode teste` usa um banco local à parte (.wrangler/state-teste), para conferir
// telas sem tocar nos dados de quem está usando o app em desenvolvimento.
export default defineConfig(({ mode }) => ({
  define: {
    __ZERUP_TEST__: JSON.stringify(mode === "teste"),
    __ZERUP_WIFI_HOST__: JSON.stringify(mode === "teste" ? wifiHost : ""),
    "import.meta.env.ZERUP_HOMOLOGACAO": JSON.stringify(homologacao),
  },
  preview: { port: 4273, strictPort: true, allowedHosts: mode === "teste" ? [wifiHost] : [] },
  server: { port: 5273, strictPort: true, allowedHosts: mode === "teste" ? [wifiHost] : [] },
  plugins: [
    homologacao && {
      name: "zerup-titulo-homologacao",
      transformIndexHtml: (html) => html.replace("<title>Zerup</title>", `<title>${appName}</title>`),
    },
    mode === "teste" && {
      name: "zerup-wifi",
      enforce: "pre",
      configureServer(server) { server.middlewares.use(localSession); },
      configurePreviewServer(server) { server.middlewares.use(localSession); },
    },
    react(),
    cloudflare(mode === "teste" ? { persistState: { path: ".wrangler/state-teste" } } : {}),
    VitePWA({
      // a pessoa decide quando atualizar: um aviso aparece e ela toca em "Atualizar"
      registerType: "prompt",
      includeAssets: ["favicon.ico", "icon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        name: appName,
        short_name: appName,
        description: "Divida despesas e acerte os saldos com seus amigos.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f6f3ec",
        theme_color: "#141311",
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webp,ico,woff2}"],
        navigateFallback: "/index.html",
        // a API nunca passa pelo service worker: dado de saldo não pode vir de cache antigo
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // a parte das notificações (push, toque na notificação) fica em public/push-sw.js
        importScripts: ["push-sw.js"],
      },
    }),
  ],
}));
