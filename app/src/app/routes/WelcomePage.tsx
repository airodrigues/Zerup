import { tr } from "../../shared/locale";
import { Language } from "../ui/Language";
import { ArrowRight, LogIn } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatMoney } from "../../shared/money";
import { computeSplit } from "../../shared/split";
import { BiometricLogin } from "../biometria";
import { InstallButton } from "../instalar";
import { classeBotao } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { MoneyField } from "../ui/ledger";
import { ThemeToggle } from "../ui/ThemeToggle";
import { EntryBrand } from "./EntryLayout";

export function WelcomePage({ install }: { install: boolean }) {
  const [demo, setDemo] = useState(false);
  const [cost, setCost] = useState<number | null>(16800);
  const [people, setPeople] = useState([tr("Você", "You"), "Ana", "Bruno", "Clara"]);
  const split = cost && people.length ? computeSplit(cost, { type:"equal", userIds:people }) : null;
  return (
    <main className="boas">
      <header>
        <Language />
        {import.meta.env.ZERUP_HOMOLOGACAO && <small>{tr("Homologação", "Staging")}</small>}
        <ThemeToggle />
      </header>
      <section>
        <EntryBrand welcome />
        <h2>{tr("Divida as despesas.", "Split expenses.")}<br />{tr("Aproveite a viagem.", "Enjoy the trip.")}</h2>
        <p>{tr("Organize os gastos da turma e veja", "Track your group's spending and see")}<br />{tr("quem paga quanto a quem.", "who owes what to whom.")}</p>
      </section>
      <div className="boas-acoes">
        <Link className={classeBotao({ largo:true })} to={install ? "/instalar" : "/entrar?login=1"}>
          <LogIn size={19}/>{install ? tr("Configurar o Zerup", "Set up Zerup") : tr("Entrar", "Sign in")}
        </Link>
        {!install && <Link className={classeBotao({ variante:"contorno", largo:true })} to="/entrar?cadastro=1">{tr("Criar conta", "Create account")}</Link>}
        {!install && <BiometricLogin disabled={false} />}
        <button className="experimentar" onClick={() => setDemo(true)}>{tr("Experimentar sem cadastro", "Try without an account")} <ArrowRight size={19}/></button>
        <InstallButton variante="quieto" largo />
        <Link className="pequeno texto-2" to="/privacidade">{tr("Privacidade e termos de uso","Privacy and terms")}</Link>
      </div>
      <Sheet aberta={demo} aoFechar={() => setDemo(false)} titulo={tr("Almoço na praia", "Lunch at the beach")}>
        <div className="pilha">
          <p>{tr("Você pagou a conta. Selecione quem participou para calcular a parte de cada um. Nada será salvo.", "You paid the bill. Choose who took part to calculate each share. Nothing will be saved.")}</p>
          <MoneyField rotulo={tr("Valor da despesa", "Expense amount")} moeda="BRL" valorMinor={cost} aoMudar={setCost}/>
          {[tr("Você", "You"),"Ana","Bruno","Clara"].map(name => <label className="divisao__linha" key={name}>
            <input className="divisao__marcar" type="checkbox" checked={people.includes(name)}
              onChange={e => setPeople(e.target.checked ? [...people,name] : people.filter(n => n !== name))}/>
            <span className="divisao__nome">{name}</span>
            <strong>{split?.ok && people.includes(name) ? formatMoney(split.owed[name]!, "BRL") : "—"}</strong>
          </label>)}
          <p role="status">{cost && split?.ok ? tr("Você recebe ", "You receive ") + formatMoney(cost - (split.owed[tr("Você", "You")] ?? 0), "BRL") : tr("Informe o valor e selecione pelo menos uma pessoa.", "Enter an amount and select at least one person.")}</p>
        </div>
      </Sheet>
    </main>
  );
}
