import { LockKeyhole, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { ThemeToggle } from "../ui/ThemeToggle";

const labels = { scan: "Leituras de recibos", live: "Divisões ao vivo", mail: "Códigos por e-mail" };
type Quota = Record<keyof typeof labels, number>;
type Metrics = {
  accounts: number;
  groups: number;
  sessions: number;
  expenses: number;
  demo: boolean;
  month: string;
  limits: Quota;
  usage: Partial<Quota>;
};

const numero = (n: number) => n.toLocaleString("pt-BR");
const mes = (month: string) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Painel técnico, só de consulta. A chave fica na memória desta página e some ao fechar. */
export function OpsPage() {
  const [token, setToken] = useState("");
  const [stats, setStats] = useState<Metrics>();
  const [at, setAt] = useState<Date>();
  const [error, setError] = useState("");
  const [state, setState] = useState<"abrindo" | "consultando" | "pronto">("abrindo");

  const refresh = useCallback(async (key: string, silent = false) => {
    if (!silent) setState("consultando");
    try {
      const response = await fetch("/api/ops", {
        credentials: "omit",
        cache: "no-store",
        headers: key ? { authorization: "Bearer " + key } : {},
      });
      if (response.status === 403) {
        setStats(undefined);
        setError(silent ? "" : "Chave incorreta. Confira se copiou inteira.");
      } else if (!response.ok) throw Error();
      else {
        setStats(await response.json());
        setAt(new Date());
        setError("");
      }
    } catch {
      setError("Não foi possível consultar o serviço agora. Tente de novo.");
    }
    setState("pronto");
  }, []);

  // O ambiente de teste local abre sem chave.
  useEffect(() => void refresh("", true), [refresh]);

  function lock() {
    setToken("");
    setStats(undefined);
    setError("");
  }

  const busy = state === "consultando";
  const aviso = error && <p className="aviso" role="alert">{error}</p>;
  return (
    <main className="operacao">
      <header className="operacao__topo">
        <div>
          <span className="marca">Zerup</span>
          <h1>Operação do serviço</h1>
        </div>
        <ThemeToggle />
      </header>

      {state === "abrindo" ? <Loading /> : !stats ? (
        <form className="operacao__cartao operacao__entrada" onSubmit={(e) => { e.preventDefault(); void refresh(token.trim()); }}>
          <p className="texto-2">Informe a chave técnica para ver os números do serviço.</p>
          {aviso}
          <Field type="password" rotulo="Chave técnica" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <Button type="submit" largo icone={<LockKeyhole />} ocupado={busy} disabled={!token.trim()}>Abrir painel</Button>
        </form>
      ) : (
        <>
          <div className="operacao__barra">
            <p className="texto-2">
              {stats.demo ? "Ambiente de teste · " : ""}Banco disponível
              {at && " · atualizado às " + at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </p>
            <div className="linha-acoes">
              <Button variante="contorno" pequeno icone={<RefreshCw />} ocupado={busy} onClick={() => void refresh(token.trim())}>Atualizar</Button>
              {!stats.demo && <Button variante="quieto" pequeno onClick={lock}>Fechar painel</Button>}
            </div>
          </div>
          {aviso}
          <dl className="operacao__numeros">
            {Object.entries({
              Contas: stats.accounts,
              "Sessões válidas": stats.sessions,
              Grupos: stats.groups,
              Lançamentos: stats.expenses,
            }).map(([name, n]) => (
              <div key={name} className="operacao__cartao">
                <dt>{name}</dt>
                <dd>{numero(n)}</dd>
              </div>
            ))}
          </dl>
          <h2>Consumo de {mes(stats.month)}</h2>
          <div className="operacao__cotas">
            {(Object.keys(labels) as (keyof Quota)[]).map((k) => {
              const used = stats.usage[k] ?? 0;
              const limit = stats.limits[k];
              const part = limit ? Math.min(1, used / limit) : 1;
              const alerta = part >= 0.8;
              return (
                <section key={k} className="operacao__cartao" aria-label={labels[k]}>
                  <h3>{labels[k]}</h3>
                  <p className="operacao__uso"><strong>{numero(used)}</strong> de {numero(limit)}</p>
                  <div className="operacao__trilho" role="progressbar" aria-label={labels[k]} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
                    <span style={{ width: part * 100 + "%" }} data-alerta={alerta || undefined} />
                  </div>
                  <p className={alerta ? "pequeno tom-pagar" : "pequeno texto-2"}>
                    {part >= 1 ? "Bloqueado pelo limite" : alerta ? "Atenção ao consumo" : "Restam " + numero(limit - used)}
                  </p>
                </section>
              );
            })}
          </div>
          <p className="pequeno texto-2 operacao__nota">
            Contagem de solicitações reservadas, incluindo tentativas com erro. Os limites controlam o uso dos
            recursos e não representam a fatura da Cloudflare.
          </p>
        </>
      )}
    </main>
  );
}
