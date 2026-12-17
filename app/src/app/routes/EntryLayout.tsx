import type { ReactNode } from "react";
import { t } from "../strings";
import { Comanda, Marca } from "../ui/bits";
import { ThemeToggle } from "../ui/ThemeToggle";

/**
 * Moldura das telas sem sessão (entrar, instalar, convite). A vitrine mostra o
 * produto fazendo o que ele faz: uma comanda rachada em quatro.
 */
export function EntryLayout({ children }: { children: ReactNode }) {
  return (
    <div className="entrada">
      <div className="entrada__tema">
        <ThemeToggle />
      </div>
      <div className="entrada__vitrine">
        <Marca />
        <p className="entrada__lema">{t.app.lema}</p>
        <Comanda className="entrada__comanda">
          <p className="comanda__titulo">{t.vitrine.titulo}</p>
          <div className="comanda__linha">
            <span>{t.vitrine.total}</span>
            <strong>R$ 96,00</strong>
          </div>
          <div className="comanda__linha">
            <span>{t.vitrine.pessoas}</span>
            <strong>÷ 4</strong>
          </div>
          <div className="comanda__linha">
            <span>{t.vitrine.porPessoa}</span>
            <strong>R$ 24,00</strong>
          </div>
        </Comanda>
      </div>
      <div className="entrada__form">{children}</div>
    </div>
  );
}
