import { useState, useEffect } from "react";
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
export function OpsPage() {
  const [token, setToken] = useState("");
  const [stats, setStats] = useState<Metrics>();
  const [error, setError] = useState("");
  async function refresh(key: string) {
    try {
      const response = await fetch("/api/ops", {
        credentials: "omit",
        cache: "no-store",
        headers: key ? { authorization: "Bearer " + key } : {},
      });
      if (!response.ok) throw Error();
      setStats(await response.json());
      setError("");
    } catch {
      setStats(undefined);
      setError("Acesso restrito ou serviço indisponível.");
    }
  }
  useEffect(() => {
    void refresh("");
  }, []);
  return (
    <main className="casca__conteudo pagina__bloco pilha pilha--folgada">
      <header className="pagina__topo">
        <strong className="marca">Zerup</strong>
        <ThemeToggle />
      </header>
      <h1>Operação do serviço</h1>
      {error && <p className="aviso">{error}</p>}
      {stats && (
        <>
          <p>
            {stats.demo ? "Ambiente de teste · " : ""}Banco disponível · {stats.month} UTC
          </p>
          <div className="formulario__duplo">
            {Object.entries({
              Contas: stats.accounts,
              "Sessões válidas": stats.sessions,
              Grupos: stats.groups,
              Lançamentos: stats.expenses,
            }).map(([name, n]) => (
              <section key={name} className="comanda">
                <p>{name}</p>
                <h2>{n}</h2>
              </section>
            ))}
          </div>
          <h2>Consumo mensal</h2>
          {(Object.keys(labels) as (keyof Quota)[]).map((k) => {
            const used = stats.usage[k] ?? 0,
              limit = stats.limits[k];
            return (
              <label key={k} className="campo">
                {labels[k]} · {used} / {limit}
                <progress style={{ width: "100%", accentColor: "var(--caneta)" }} max={limit || 1} value={used} />
                {used >= limit * 0.8 && (
                  <strong className="tom-pagar">
                    {used >= limit ? "Bloqueado pelo limite" : "Atenção ao consumo"}
                  </strong>
                )}
              </label>
            );
          })}
          <p className="pequeno texto-2">
            Contagem de solicitações reservadas, incluindo tentativas com erro. Os limites controlam o uso dos
            recursos e não representam a fatura da Cloudflare.
          </p>
        </>
      )}
      <form
        className="pilha"
        onSubmit={(e) => {
          e.preventDefault();
          void refresh(token);
        }}
      >
        {!stats?.demo && (
          <Field
            type="password"
            rotulo="Chave técnica"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        )}
        <Button type="submit">Atualizar</Button>
      </form>
    </main>
  );
}
