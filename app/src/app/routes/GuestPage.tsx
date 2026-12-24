import { useEffect, useState } from "react";
import { tr } from "../../shared/locale";
import { formatMoney } from "../../shared/money";
import { api, mensagemDe } from "../api";
import { ThemeToggle } from "../ui/ThemeToggle";
import { Language } from "../ui/Language";
import { Button } from "../ui/Button";
import { Loading } from "../ui/bits";

type Bill = {
  title: string;
  name: string;
  currency: string;
  total: number | null;
  adjustments: { name: string; amount: number }[];
  items: { id: string; name: string; amount: number; count: number; mine: boolean }[];
};
export function GuestPage() {
  const [token] = useState(() => location.hash.slice(1));
  const [bill, setBill] = useState<Bill>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, refresh] = useState(0);
  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer: number;
    async function poll() {
      try {
        const data = await api<Bill>("/guest/bill", { body: { token } });
        if (!active) return;
        setBill(data);
        setError("");
        timer = window.setTimeout(poll, 5000);
      } catch (e) {
        if (active) {
          setError(mensagemDe(e));
          setBill(undefined);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, busy, tick]);
  async function mark(itemId: string, on: boolean) {
    setBusy(true);
    try {
      setBill(await api<Bill>("/guest/bill", { body: { token, claim: { itemId, on } } }));
    } catch (e) {
      setError(mensagemDe(e));
      setBill(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="casca__conteudo">
      <header className="pagina__topo">
        <strong className="marca">Zerup</strong>
        <Language />
        <ThemeToggle />
      </header>
      {error ? (
        <div className="pagina__bloco pilha">
          <p role="alert">{error}</p>
          <Button onClick={() => refresh(tick + 1)}>{tr("Atualizar", "Refresh")}</Button>
        </div>
      ) : !bill ? (
        <Loading />
      ) : (
        <>
          <section className="resumo-geral">
            <h1>{bill.title}</h1>
            <p>
              {bill.name} · {tr("Marque o que consumiu", "Select your items")}
            </p>
            <h2>
              {bill.total === null
                ? tr("Divisão em andamento", "Split in progress")
                : formatMoney(bill.total, bill.currency)}
            </h2>
            {bill.total === null && (
              <p className="pequeno">
                {tr(
                  "Sua parte aparece quando todos os itens forem marcados.",
                  "Your total appears when every item has been claimed.",
                )}
              </p>
            )}
          </section>
          <ul className="caderneta">
            {bill.items.map((i) => (
              <li key={i.id}>
                <label className="caderneta__linha">
                  <input
                    type="checkbox"
                    className="divisao__marcar"
                    disabled={busy}
                    checked={i.mine}
                    onChange={() => mark(i.id, !i.mine)}
                  />
                  <span className="caderneta__corpo">
                    {i.name}
                    <br />
                    <small>
                      {tr("Pessoas", "People")} · {i.count}
                    </small>
                  </span>
                  <strong>{formatMoney(i.amount, bill.currency)}</strong>
                </label>
              </li>
            ))}
            {bill.adjustments.map((a, i) => (
              <li key={i} className="caderneta__linha">
                <span className="caderneta__corpo">{a.name}</span>
                <strong>{formatMoney(a.amount, bill.currency)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
