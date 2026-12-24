import { tr } from "../../shared/locale";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { t } from "../strings";
import { Comanda } from "../ui/bits";
import { ThemeToggle } from "../ui/ThemeToggle";
import { useEscuro } from "../tema";
import pluma from "../assets/pluma.svg";
import rio from "../assets/rio.svg";
import petrol from "../assets/rio-petrol.svg";

export function EntryBrand({ welcome = false }: { welcome?: boolean }) {
  const dark = useEscuro();
  const Logo = welcome ? "h1" : "strong";
  return (
    <>
      <Logo className="entrada-marca">{t.app.nome}</Logo>
      <span className="assinatura">by <img src={pluma} alt="" />PlumaByte</span>
      <img className="paisagem" src={dark ? petrol : rio} alt="" width="352" height="215" />
    </>
  );
}

type Props = { children: ReactNode; back?: string; onBack?: () => void };

export function EntryLayout({ children, back = "/entrar", onBack }: Props) {
  return (
    <main className="entrada">
      <header>
        {onBack ? (
          <button type="button" className="botao-icone" aria-label={tr("Voltar ao convite", "Back to invitation")} onClick={onBack}><ArrowLeft /></button>
        ) : (
          <Link className="botao-icone" aria-label={tr("Voltar", "Back")} to={back}><ArrowLeft /></Link>
        )}
        <ThemeToggle />
      </header>
      <div className="entrada-arte">
        <EntryBrand />
        <Comanda className="entrada__comanda">
          <p className="comanda__titulo">{t.vitrine.titulo}</p>
          <div className="comanda__linha">
            <span>{t.vitrine.total}</span>
            <strong>{tr("R$ 96,00", "R$96.00")}</strong>
          </div>
          <div className="comanda__linha">
            <span>{t.vitrine.pessoas}</span>
            <strong>÷ 4</strong>
          </div>
          <div className="comanda__linha">
            <span>{t.vitrine.porPessoa}</span>
            <strong>{tr("R$ 24,00", "R$24.00")}</strong>
          </div>
        </Comanda>
      </div>
      <div className="entrada-conteudo">{children}</div>
    </main>
  );
}
