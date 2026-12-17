import { ChartColumn, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { formatMoney } from "../../shared/money";
import type { ExpenseList, GroupDetail, Me } from "../../shared/schemas";
import { primeiroNome } from "../format";
import { useGroupTotals } from "../queries";
import { Avatar } from "../ui/bits";
import { Button } from "../ui/Button";

export const corPessoa = (indice: number) => `var(--p${indice % 6})`;

/**
 * Card principal da Comanda Brasileira Contemporânea v2:
 * resumo do total, link direto para os gráficos da viagem, barra de quanto cada um pagou,
 * picote lateral e saldo pessoal com atalho para acertos/saldos.
 */
export function GroupComandaCard({ group, list, me, members, openSaldo, onJoin }: {
  group: GroupDetail;
  list: ExpenseList;
  me: Me;
  members: () => void;
  openSaldo: () => void;
  onJoin: () => void;
}) {
  const [selected, setSelected] = useState("");
  const all = useGroupTotals(group.id, list.truncated);

  const currencies = list.truncated
    ? (all.data?.currencies.map((c) => c.currency) ?? [])
    : [...new Set(list.expenses.filter((e) => !e.isPayment).map((e) => e.currencyCode))];
  const currency = currencies.includes(selected) ? selected : (currencies[0] ?? me.defaultCurrency);

  const { total, paidEntries } = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of group.members) map.set(m.id, 0);

    let sum = 0;
    if (list.truncated && all.data) {
      const cur = all.data.currencies.find((c) => c.currency === currency);
      if (cur) {
        sum = cur.totalMinor;
        for (const p of cur.byPerson) {
          map.set(p.userId, (map.get(p.userId) ?? 0) + p.paidMinor);
        }
      }
    } else {
      for (const e of list.expenses) {
        if (e.isPayment || e.deletedAt != null || e.currencyCode !== currency) continue;
        sum += e.costMinor;
        for (const s of e.shares) {
          if (s.paidMinor > 0) map.set(s.userId, (map.get(s.userId) ?? 0) + s.paidMinor);
        }
      }
    }

    const nameMap = new Map(group.members.map((m) => [m.id, m.id === me.id ? "Você" : primeiroNome(m.name)]));
    for (const p of list.people) {
      if (!nameMap.has(p.id)) nameMap.set(p.id, p.id === me.id ? "Você" : primeiroNome(p.name));
    }

    const sorted = [...map.entries()]
      .map(([id, paidMinor]) => ({ id, name: nameMap.get(id) ?? "Participante", paidMinor }))
      .sort((a, b) => b.paidMinor - a.paidMinor || (a.id === me.id ? -1 : b.id === me.id ? 1 : a.name.localeCompare(b.name)));

    // Em grupos grandes, agrupa os menores para manter a legenda limpa
    const visible = sorted.length > 6
      ? [
          ...sorted.slice(0, 5),
          {
            id: "_outros",
            name: "Outros",
            paidMinor: sorted.slice(5).reduce((acc, x) => acc + x.paidMinor, 0),
          },
        ]
      : sorted;

    return { total: sum, paidEntries: visible };
  }, [all.data, currency, group.members, list.expenses, list.people, list.truncated, me.id]);

  const title = group.groupType === "trip" ? "Total da viagem" : "Total do grupo";
  const amount = list.truncated && !all.data ? null : total;
  const value = amount == null ? (all.isError ? "Indisponível" : "…") : formatMoney(amount, currency);
  const parts = value.split(/\s/);
  const rows = group.myBalances.length ? group.myBalances : [{ amountMinor: 0, currency: "" }];
  const meusAcertos = group.debts.filter((d) => d.from === me.id || d.to === me.id).length;
  const pillLabel = meusAcertos > 0
    ? (meusAcertos === 1 ? "1 acerto" : `${meusAcertos} acertos`)
    : "Ver saldos";

  return (
    <section className="comanda-resumo" aria-label="Comanda do grupo">
      <div className="comanda-resumo__topo">
        <span className="comanda-resumo__rotulo">Comanda</span>
        <Link className="comanda-resumo__link" to={`/grupos/${group.id}/totais`}>
          <ChartColumn size={15} aria-hidden="true" />
          Gráficos
          <ChevronRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <div className="comanda-resumo__principal">
        <div>
          <span className="comanda-resumo__sub">{title}</span>
          <strong className={`comanda-resumo__valor${value.length > 12 ? " longo" : ""}`}>
            {parts.length > 1 && <small>{parts[0]} </small>}{parts.at(-1)}
          </strong>
        </div>
        <button type="button" className="comanda-resumo__pessoas" aria-label={`Participantes (${group.members.length})`} onClick={members}>
          {group.members.slice(0, 4).map((m) => <Avatar key={m.id} id={m.id} nome={m.name} tamanho="pequeno" />)}
          {group.members.length > 4 && <span className="avatar">+{group.members.length - 4}</span>}
        </button>
      </div>

      {currencies.length > 1 && (
        <div className="comanda-resumo__moedas">
          {currencies.map((c) => (
            <button key={c} type="button" aria-pressed={currency === c} onClick={() => setSelected(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {amount !== null && amount > 0 && paidEntries.length > 0 && (
        <>
          <div className="comanda-barra" aria-hidden="true">
            {paidEntries.filter((p) => p.paidMinor > 0).map((p) => {
              const idx = paidEntries.findIndex((x) => x.id === p.id);
              return (
                <span
                  key={p.id}
                  className="comanda-barra__seg"
                  style={{ flex: p.paidMinor, background: corPessoa(idx) }}
                />
              );
            })}
          </div>
          <div className="comanda-legenda">
            {paidEntries.map((p, idx) => (
              <div key={p.id} className="comanda-legenda__item">
                <span className="comanda-legenda__ponto" style={{ background: p.paidMinor > 0 ? corPessoa(idx) : "var(--pauta-forte)" }} />
                <span className="comanda-legenda__nome">{p.name}</span>
                <span className="comanda-legenda__valor">{formatMoney(p.paidMinor, currency)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="comanda-picote" aria-hidden="true" />

      {group.observer ? (
        <div className="admin-grupo" style={{ marginBlock: 0 }}>
          <div><strong>Administrador</strong><small>Fora do rateio</small></div>
          <Button pequeno variante="contorno" onClick={onJoin}>Entrar no grupo</Button>
        </div>
      ) : (
        <button type="button" className="comanda-saldo" onClick={openSaldo}>
          <div className="comanda-saldo__lista">
            {rows.map(({ amountMinor, currency: cur }) => (
              <div key={cur || "zero"}>
                <span className="comanda-saldo__rotulo">
                  {amountMinor > 0 ? "Você recebe" : amountMinor < 0 ? "Você paga" : "Em dia"}
                </span>
                <strong
                  className={
                    amountMinor > 0
                      ? "comanda-saldo__valor"
                      : amountMinor < 0
                        ? "comanda-saldo__valor comanda-saldo__valor--saida"
                        : "comanda-saldo__valor comanda-saldo__valor--neutro"
                  }
                >
                  {cur ? formatMoney(Math.abs(amountMinor), cur) : "Tudo certo"}
                </strong>
              </div>
            ))}
          </div>
          <span className="comanda-saldo__pilula">
            {pillLabel}
            <ChevronRight size={14} aria-hidden="true" />
          </span>
        </button>
      )}
    </section>
  );
}
