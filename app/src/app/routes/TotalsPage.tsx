import { tr } from "../../shared/locale";
import { locale } from "../../shared/locale";
import { ArrowLeft, ChartColumn, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { categoryOf } from "../../shared/categories";
import { formatMoney } from "../../shared/money";
import { dailyPulse } from "../../shared/pulse";
import type { GroupDetail, GroupTotals, Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { hojeISO, partesDaData, primeiroNome } from "../format";
import { useLayout } from "../layout";
import { useGroup, useGroupTotals } from "../queries";
import { t } from "../strings";
import { EmptyState, Loading } from "../ui/bits";
import { IconButton } from "../ui/Button";
import { ThemeToggle } from "../ui/ThemeToggle";
import { corPessoa } from "./GroupComanda";

const nomeDoMes = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });
const mes = (ym: string) => nomeDoMes.format(new Date(`${ym}-01T00:00:00Z`)).replace(".", "");

function formatCompactMoney(minor: number, currency: string) {
  return formatMoney(minor, currency).replace(/,00$/, "");
}

function intervaloTexto(dates: string[]): string {
  if (dates.length === 0) return "";
  const sorted = [...dates].sort();
  const a = partesDaData(sorted[0]!);
  const b = partesDaData(sorted.at(-1)!);
  if (sorted[0] === sorted.at(-1)) return `${a.dia} ${a.mes}`;
  if (a.mes === b.mes) return `${a.dia}–${b.dia} ${a.mes}`;
  return `${a.dia} ${a.mes}–${b.dia} ${b.mes}`;
}

/** Barras horizontais do layout clássico (`pulso`). */
function Barras({ titulo, linhas, moeda }: { titulo: string; linhas: { rotulo: string; valor: number; nota?: string }[]; moeda: string }) {
  const maior = Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <section className="pagina__bloco secao">
      <h3>{titulo}</h3>
      <ul className="barras">
        {linhas.map((l) => (
          <li key={l.rotulo} className="barras__linha">
            <span className="barras__rotulo">{l.rotulo}</span>
            <span className="barras__valor">{formatMoney(l.valor, moeda)}</span>
            <span className="barras__trilho" aria-hidden="true">
              <span className="barras__barra" style={{ width: `${Math.max(2, (l.valor / maior) * 100)}%` }} />
            </span>
            {l.nota && <span className="barras__nota">{l.nota}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TotalsPage({ me }: { me: Me }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [layout] = useLayout();
  const group = useGroup(id);
  const totals = useGroupTotals(id);

  if (group.isPending || totals.isPending) return <Loading />;
  const erro = group.error ?? totals.error;
  if (erro) {
    return (
      <EmptyState titulo={mensagemDe(erro)}>
        <Link to="/grupos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  if (layout === "comanda") {
    return <ComandaGraficos group={group.data!} totals={totals.data!} me={me} />;
  }

  return (
    <>
      <div className="topo-interno">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate(`/grupos/${id}`)}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <h1 className="topo-interno__titulo" style={{ fontSize: "1.375rem" }}>
          {t.totais.titulo(group.data!.name)}
        </h1>
      </div>

      {totals.data!.currencies.length === 0 ? (
        <EmptyState icone={<ChartColumn />} titulo={t.totais.vazio}>
          {t.totais.vazioTexto}
        </EmptyState>
      ) : (
        totals.data!.currencies.map((c) => (
          <div key={c.currency}>
            <div className="despesa-topo">
              <p className="texto-2">{t.totais.gasto}</p>
              <p className="despesa-topo__valor">{formatMoney(c.totalMinor, c.currency)}</p>
            </div>
            <Barras titulo={t.totais.porCategoria} moeda={c.currency} linhas={c.byCategory.map((x) => ({ rotulo: categoryOf(x.categoryId).name, valor: x.amountMinor }))} />
            <Barras titulo={t.totais.porMes} moeda={c.currency} linhas={c.byMonth.map((x) => ({ rotulo: mes(x.month), valor: x.amountMinor }))} />
            <Barras
              titulo={t.totais.porPessoa}
              moeda={c.currency}
              linhas={c.byPerson.map((x) => ({ rotulo: x.name, valor: x.owedMinor, nota: t.totais.pagou(formatMoney(x.paidMinor, c.currency)) }))}
            />
          </div>
        ))
      )}
    </>
  );
}

function ComandaGraficos({ group, totals, me }: { group: GroupDetail; totals: GroupTotals; me: Me }) {
  const navigate = useNavigate();
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const currencies = totals.currencies.map((c) => c.currency);
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : (currencies[0] ?? me.defaultCurrency);
  const cur = totals.currencies.find((c) => c.currency === currency);

  const today = hojeISO();
  const { days, maxDay, activeDays } = useMemo(() => {
    if (!cur) return { days: [], maxDay: 1, activeDays: [] as string[] };
    const map = new Map(cur.byDay.map((d) => [d.date, d.amountMinor]));
    const { days: strip } = dailyPulse(map, today);
    const max = Math.max(1, ...strip.map((d) => d.amount));
    const actives = cur.byDay.filter((d) => d.amountMinor > 0).map((d) => d.date).sort();
    return { days: strip, maxDay: max, activeDays: actives };
  }, [cur, today]);

  const peoplePaid = useMemo(() => {
    if (!cur) return [];
    const paidMap = new Map<string, number>();
    const nameMap = new Map<string, string>();
    for (const m of group.members) {
      paidMap.set(m.id, 0);
      nameMap.set(m.id, m.id === me.id ? tr("Você", "You") : primeiroNome(m.name));
    }
    for (const p of cur.byPerson) {
      paidMap.set(p.userId, p.paidMinor);
      if (!nameMap.has(p.userId)) nameMap.set(p.userId, p.userId === me.id ? tr("Você", "You") : primeiroNome(p.name));
    }
    return [...paidMap.entries()]
      .map(([userId, paidMinor]) => ({ userId, name: nameMap.get(userId) ?? tr("Participante", "Participant"), paidMinor }))
      .sort((a, b) => b.paidMinor - a.paidMinor || (a.userId === me.id ? -1 : b.userId === me.id ? 1 : a.name.localeCompare(b.name)));
  }, [cur, group.members, me.id]);

  const { matrixPeople, matrixLookup, matrixDates } = useMemo(() => {
    if (!cur) return { matrixPeople: [] as typeof peoplePaid, matrixLookup: new Map<string, number>(), matrixDates: [] as string[] };
    const dp = cur.byDayPerson ?? [];
    const lookup = new Map<string, number>();
    const activeUsers = new Set<string>();
    for (const item of dp) {
      if (item.amountMinor <= 0) continue;
      lookup.set(`${item.date}|${item.userId}`, item.amountMinor);
      activeUsers.add(item.userId);
    }
    const dates = activeDays;
    const people = peoplePaid.filter((p) => activeUsers.has(p.userId));
    return { matrixPeople: people, matrixLookup: lookup, matrixDates: dates };
  }, [activeDays, cur, peoplePaid]);

  const categories = useMemo(() => {
    if (!cur) return [];
    const grouped = new Map<string, number>();
    for (const c of cur.byCategory) {
      const cat = categoryOf(c.categoryId);
      const label = c.categoryId === "hospedagem" ? tr("Hospedagem", "Accommodation") : cat.group === tr("Comida e bebida", "Food and drink") ? tr("Comida","Food") : cat.group;
      grouped.set(label, (grouped.get(label) ?? 0) + c.amountMinor);
    }
    const sorted = [...grouped.entries()].map(([name, amountMinor]) => ({ name, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
    if (sorted.length <= 4) return sorted;
    return [
      ...sorted.slice(0, 3),
      { name: tr("Outros", "Others"), amountMinor: sorted.slice(3).reduce((acc, x) => acc + x.amountMinor, 0) },
    ];
  }, [cur]);

  const intervalo = intervaloTexto(activeDays);
  const memberCount = Math.max(1, peoplePaid.length || group.memberCount);
  const dayCount = Math.max(1, days.length);
  const avgPerson = cur ? Math.round(cur.totalMinor / memberCount) : 0;
  const avgDay = cur ? Math.round(cur.totalMinor / dayCount) : 0;
  const maxPersonPaid = Math.max(1, ...peoplePaid.map((p) => p.paidMinor), avgPerson);

  return (
    <div className="graficos">
      <header className="graficos__topo">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate(`/grupos/${group.id}`)}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="graficos__titulo">
          <h1>{tr("Gráficos", "Charts")}</h1>
          <p>{group.name}{intervalo ? ` · ${intervalo}` : ""}</p>
        </div>
        <ThemeToggle />
        <a
          className="botao-icone"
          href={`/api/groups/${group.id}/export.csv`}
          download
          aria-label={t.exportar.botao}
          title={t.exportar.botao}
        >
          <Download size={20} aria-hidden="true" />
        </a>
      </header>

      {!cur ? (
        <EmptyState icone={<ChartColumn />} titulo={t.totais.vazio}>
          {t.totais.vazioTexto}
        </EmptyState>
      ) : (
        <>
          {currencies.length > 1 && (
            <div className="graficos__moedas" role="group" aria-label={tr("Moeda", "Currency")}>
              {currencies.map((c) => (
                <button key={c} type="button" aria-pressed={c === currency} onClick={() => setSelectedCurrency(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="graficos__kpis">
            <div className="graficos__kpi">
              <span>Total</span>
              <strong>{formatCompactMoney(cur.totalMinor, currency)}</strong>
            </div>
            <div className="graficos__kpi">
              <span>{tr("Por pessoa", "Per person")}</span>
              <strong>{formatCompactMoney(avgPerson, currency)}</strong>
            </div>
            <div className="graficos__kpi">
              <span>{tr("Por dia", "Per day")}</span>
              <strong>{formatCompactMoney(avgDay, currency)}</strong>
            </div>
          </div>

          <section className="graficos__card" aria-label={tr("Gastos por dia", "Daily spending")}>
            <h2>{tr("Gastos por dia", "Daily spending")}</h2>
            <div className="graficos__dias">
              {days.map((d) => {
                const { dia, mes: mesCurto } = partesDaData(d.date);
                const altura = d.amount > 0 ? Math.max(10, Math.round((d.amount / maxDay) * 66)) : 0;
                const ehPico = d.amount > 0 && d.amount === maxDay;
                const barraClass = ehPico
                  ? "graficos__dia-barra graficos__dia-barra--pico"
                  : d.amount < avgDay
                    ? "graficos__dia-barra graficos__dia-barra--medio"
                    : "graficos__dia-barra";
                return (
                  <div key={d.date} className="graficos__dia-col">
                    {d.amount > 0 ? (
                      <>
                        <span className="graficos__dia-valor">{formatCompactMoney(d.amount, currency)}</span>
                        <span className={barraClass} style={{ height: `${altura}px` }} />
                      </>
                    ) : (
                      <span className="graficos__dia-zero" aria-hidden="true" />
                    )}
                    <span className="graficos__dia-rotulo">{dia} {mesCurto}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="graficos__card" aria-label={tr("Por pessoa", "Per person")}>
            <h2>{tr("Por pessoa", "Per person")}</h2>
            <div className="graficos__media-nota">{tr("Média", "Average")} {formatCompactMoney(avgPerson, currency)}</div>
            <div className="graficos__pessoas">
              {peoplePaid.map((p, idx) => (
                <div key={p.userId} className="graficos__pessoa-linha">
                  <span className="graficos__pessoa-nome">{p.name}</span>
                  <div className="graficos__pessoa-trilho">
                    <div
                      className="graficos__pessoa-barra"
                      style={{
                        width: p.paidMinor > 0 ? `${Math.max(4, (p.paidMinor / maxPersonPaid) * 100)}%` : "0%",
                        background: corPessoa(idx),
                      }}
                    />
                    <span className="graficos__pessoa-media" style={{ left: `${Math.min(98, (avgPerson / maxPersonPaid) * 100)}%` }} />
                  </div>
                  <span className="graficos__pessoa-valor">{formatCompactMoney(p.paidMinor, currency)}</span>
                </div>
              ))}
            </div>
          </section>

          {matrixPeople.length > 0 && matrixDates.length > 0 && (
            <section className="graficos__card" aria-label={tr("Dia por pessoa", "Day by person")}>
              <div className="graficos__card-topo">
                <h2>{tr("Dia × Pessoa", "Day × Person")}</h2>
                {matrixDates.length > 3 && <span className="graficos__dica">{tr("Deslize ↔", "Swipe ↔")}</span>}
              </div>
              <div className="graficos__matriz-wrap">
                <table className="graficos__matriz">
                  <thead>
                    <tr>
                      <th scope="col" />
                      {matrixDates.map((d) => {
                        const { dia, mes: mesCurto } = partesDaData(d);
                        return <th key={d} scope="col">{dia} {mesCurto}</th>;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixPeople.map((p) => (
                      <tr key={p.userId}>
                        <th scope="row">{p.name}</th>
                        {matrixDates.map((d) => {
                          const v = matrixLookup.get(`${d}|${p.userId}`) ?? 0;
                          return (
                            <td key={d} className={v === 0 ? "vazio-celula" : undefined}>
                              {v > 0 ? formatCompactMoney(v, currency) : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {categories.length > 0 && cur.totalMinor > 0 && (
            <section className="graficos__card" aria-label={tr("Por categoria", "By category")}>
              <h2>{tr("Por categoria", "By category")}</h2>
              <div className="comanda-barra" style={{ marginTop: 0 }} aria-hidden="true">
                {categories.map((c, idx) => (
                  <span
                    key={c.name}
                    className="comanda-barra__seg"
                    style={{ flex: c.amountMinor, background: corPessoa(idx + 1) }}
                  />
                ))}
              </div>
              <div className="graficos__cat-legenda">
                {categories.map((c, idx) => {
                  const pct = Math.max(1, Math.round((c.amountMinor / cur.totalMinor) * 100));
                  return (
                    <span key={c.name} className="graficos__cat-item">
                      <span className="comanda-legenda__ponto" style={{ background: corPessoa(idx + 1) }} />
                      {c.name} {pct}%
                    </span>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
