import { Component, type ReactNode } from "react";
import { t } from "../strings";

/**
 * Se uma tela quebrar, a pessoa vê uma saída em vez de uma página em branco
 * que nem recarregando volta (o endereço quebrado continua o mesmo).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(erro: Error) {
    console.error("tela quebrou", erro);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="entrada">
        <div className="entrada__form pilha pilha--folgada">
          <h1>{t.quebra.titulo}</h1>
          <p className="texto-2">{t.quebra.texto}</p>
          <p className="pequeno texto-2">{this.state.erro.message}</p>
          <div className="linha-acoes">
            <a className="botao" href="/">
              {t.quebra.inicio}
            </a>
          </div>
        </div>
      </div>
    );
  }
}
