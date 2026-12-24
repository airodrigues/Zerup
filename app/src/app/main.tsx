import { locale } from "../shared/locale";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import "./styles/shell.css";
import "./styles/pages.css";
import "./styles/pulso.css";
import "./styles/comanda.css";
import "./styles/zerup.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { ApiError } from "./api";
import { App } from "./App";
// importado cedo: o navegador avisa que dá para instalar antes de a tela existir
import "./instalar";
import { registrarErrosGlobais } from "./diag";
import { manterCache, restaurarCache } from "./offline";
import { aplicarLayout, lerLayout } from "./layout";
import { aplicarTema, lerTema } from "./tema";
import { UpdatePrompt } from "./pwa";
import { ToastProvider } from "./ui/bits";
import { ErrorBoundary } from "./ui/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // dado guardado continua disponível por uma semana, para leitura sem rede
      gcTime: 7 * 24 * 60 * 60 * 1000,
      // erro de regra (4xx) não melhora tentando de novo; só falha de rede merece nova tentativa
      retry: (count, err) => count < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
  },
});

document.documentElement.lang = locale;
aplicarLayout(lerLayout());
aplicarTema(lerTema());
registrarErrosGlobais();

// o que já foi visto volta do aparelho antes da primeira tela; depois, cada mudança é guardada
await restaurarCache(queryClient);
manterCache(queryClient);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
          <UpdatePrompt />
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
