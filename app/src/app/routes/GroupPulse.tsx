import { tr } from "../../shared/locale";
import { locale } from "../../shared/locale";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, ReceiptText, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { categoryOf } from "../../shared/categories";
import { formatMoney } from "../../shared/money";
import { dailyPulse, pulse } from "../../shared/pulse";
import type { ExpenseDto, ExpenseList, GroupDetail, Me } from "../../shared/schemas";
import { dataLonga, hojeISO, partesDaData, primeiroNome } from "../format";
import { useExpenses, useGroupTotals } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState } from "../ui/bits";
import { CategoryIcon } from "../ui/ledger";

export function GroupChart({ group, list, me, members, select, day }: {
  group: GroupDetail;
  list: ExpenseList;
  me: Me;
  members: () => void;
  select: (date: string | null) => void;
  day: string | null;
}) {
  const [selected, setSelected] = useState("");
  // Se o histórico está cortado, não apresentar a soma parcial como total da viagem.
  const all = useGroupTotals(group.id, list.truncated);
  const currencies = list.truncated ? (all.data?.currencies.map((c) => c.currency) ?? [])
    : [...new Set(list.expenses.filter((e) => !e.isPayment).map((e) => e.currencyCode))];
  const currency = currencies.includes(selected) ? selected : currencies[0] ?? me.defaultCurrency;
  const daily = list.truncated ? all.data?.currencies.find((c) => c.currency === currency)?.byDay : undefined;
  const today = hojeISO();
  const { total, days } = useMemo(() => daily
    ? dailyPulse(new Map(daily.map(d => [d.date, d.amountMinor])), today)
    : pulse(list.expenses, currency, today), [daily, list.expenses, currency, today]);
  const amount = list.truncated && !all.data ? null : total;
  const title = group.groupType === "trip" ? tr("Total da viagem", "Trip total") : tr("Total do grupo", "Group total");
  const value = amount == null ? (all.isError ? tr("Indisponível", "Unavailable") : "…") : formatMoney(amount, currency);
  const parts = value.split(/\s/);
  return (
    <section className="grafico" aria-label={title}>
      <div className="grafico__topo">
        <div>
          <span>{title}</span>
          <strong className={value.length > 12 ? "longo" : ""}>
            {parts.length > 1 && <small>{parts[0]} </small>}{parts.at(-1)}
          </strong>
        </div>
        <button className="grafico__pessoas" aria-label={`Participantes (${group.members.length})`} onClick={members}>
          {group.members.slice(0, 4).map((m) => <Avatar key={m.id} id={m.id} nome={m.name} tamanho="pequeno" />)}
          {group.members.length > 4 && <span className="avatar">+{group.members.length - 4}</span>}
        </button>
      </div>
      {currencies.length > 1 && (
        <div className="grafico__moedas">
          {currencies.map((c) => <button key={c} aria-pressed={currency === c} onClick={() => { select(null); setSelected(c); }}>{c}</button>)}
        </div>
      )}
      {amount !== null && <DayStrip key={currency} days={days} currency={currency} day={day} select={select} />}
      {day && amount !== null && <p className="grafico__filtro">{dataLonga(day)} · {formatMoney(days.find((d) => d.date === day)?.amount ?? 0, currency)}</p>}
    </section>
  );
}

const visible = 5;

function DayStrip({ days, currency, day, select }: {
  days: { date: string; amount: number }[];
  currency: string;
  day: string | null;
  select: (date: string | null) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const last = days.length - visible;
  const [first, setFirst] = useState(last);
  const max = useMemo(() => days.reduce((n, d) => Math.max(n, d.amount), 1), [days]);
  const end = days.at(-1)?.date;
  const thumb = Math.max(8, 100 * visible / days.length);

  useLayoutEffect(() => {
    const el = strip.current!;
    el.scrollLeft = el.scrollWidth - el.clientWidth;
    setFirst(last);
  }, [last, end]);

  function move(direction: number) {
    const el = strip.current!;
    el.scrollBy({
      left: direction * el.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  // Mantém o tamanho da faixa sem criar milhares de botões em grupos antigos.
  const start = Math.max(0, Math.min(first, last) - 20);
  const stop = Math.min(days.length, first + visible + 20);
  return <>
    <div ref={strip} className="grafico__dias" role="group" aria-label={tr("Gastos por dia", "Daily spending")}
      onScroll={({ currentTarget: el }) => {
        const index = Math.round(el.scrollLeft * visible / el.clientWidth);
        setFirst(Math.max(0, Math.min(last, index)));
      }}>
      {start > 0 && <div aria-hidden style={{ flex: "0 0 " + start * 20 + "%" }} />}
      {days.slice(start, stop).map(({ date, amount: spent }) => {
        const { dia, mes } = partesDaData(date);
        return (
          <button key={date} aria-pressed={day === date}
            aria-label={dataLonga(date) + ", " + formatMoney(spent, currency)}
            onClick={() => select(day === date ? null : date)}>
            <i style={{ height: spent ? Math.max(4, Math.round(58 * spent / max)) : 1 }} className={spent ? "" : "zero"} />
            {dia} {mes}
          </button>
        );
      })}
      {stop < days.length && <div aria-hidden style={{ flex: "0 0 " + (days.length - stop) * 20 + "%" }} />}
    </div>
    {last > 0 && <div className="grafico__navegacao">
      <button aria-label={tr("Dias anteriores", "Previous days")} disabled={first === 0} onClick={() => move(-1)}><ChevronLeft size={18} /></button>
      <div aria-hidden><i style={{ width: thumb + "%", left: (100 - thumb) * first / last + "%" }} /></div>
      <button aria-label={tr("Próximos dias", "Next days")} disabled={first === last} onClick={() => move(1)}><ChevronRight size={18} /></button>
    </div>}
  </>;
}

export function MyBalance({ group, open }: { group: GroupDetail; open: () => void }) {
  const rows = group.myBalances.length ? group.myBalances : [{ amountMinor: 0, currency: "" }];
  return (
    <button className="meu-saldo" onClick={open}>
      {rows.map(({ amountMinor, currency }) => {
        const Icon = amountMinor > 0 ? ArrowDownLeft : amountMinor < 0 ? ArrowUpRight : Check;
        return (
          <span key={currency} className={amountMinor < 0 ? "saida" : ""}>
            <Icon aria-hidden="true" />
            {amountMinor > 0 ? tr("Você recebe", "You receive") : amountMinor < 0 ? tr("Você paga", "You owe") : tr("Em dia", "Settled")}
            <b>{currency && formatMoney(Math.abs(amountMinor), currency)}</b>
            <ChevronRight size={16} aria-hidden="true" />
          </span>
        );
      })}
    </button>
  );
}

function detail(e: ExpenseDto, name: (id: string) => string) {
  const payers = e.shares.filter((s) => s.paidMinor > 0).map((s) => name(s.userId));
  const count = e.shares.filter((s) => s.owedMinor > 0).length;
  const paid = payers.length > 1 ? new Intl.ListFormat(locale).format(payers) + tr(" pagaram"," paid") : payers[0] + tr(" pagou"," paid");
  return paid + " · " + count + (count === 1 ? tr(" pessoa"," person") : tr(" pessoas"," people"));
}

export function DailyExpenses({ groupId, list, me, day, clear }: { groupId: string; list: ExpenseList; me: string; day: string | null; clear: () => void }) {
  const fullDay = useExpenses({ groupId, date: day ?? undefined }, !!day && list.truncated);
  if (list.truncated && day) {
    if (fullDay.isPending) return <p role="status">{tr("Carregando despesas…", "Loading expenses…")}</p>;
    if (fullDay.isError) return <button className="pulso__limpar" onClick={clear}>{tr("Erro ao carregar. Ver todos os dias", "Couldn't load. Show all days")} <X size={16} /></button>;
    list = fullDay.data;
  }
  const names = new Map(list.people.map((p) => [p.id, p.id === me ? tr("Você", "You") : primeiroNome(p.name)]));
  const days = new Map<string, ExpenseDto[]>();
  for (const e of list.expenses) {
    if (e.isPayment || (day && day !== e.date)) continue;
    const entries = days.get(e.date) ?? [];
    entries.push(e);
    days.set(e.date, entries);
  }
  return (
    <>
      {day && <button className="pulso__limpar" onClick={clear}>{tr("Ver todos os dias", "View all days")} <X size={16} /></button>}
      {!days.size && <EmptyState icone={<ReceiptText />} titulo={day ? "Nenhuma despesa neste dia" : t.grupo.semDespesas}>
        {!day && t.grupo.semDespesasTexto}
      </EmptyState>}
      {[...days].map(([date, entries]) => (
        <section className="dia" key={date}>
          <h3>{date.slice(0, 4) === hojeISO().slice(0, 4) ? dataLonga(date).replace(/ de \d{4}$/, "") : dataLonga(date)}</h3>
          {entries.map((e) => (
            <Link key={e.id} className="compra" to={`/despesas/${e.id}`}
              data-tipo={["mercado", "hospedagem"].includes(e.categoryId) ? e.categoryId : categoryOf(e.categoryId).group}>
              <CategoryIcon categoryId={e.categoryId} />
              <span><strong>{e.description}</strong><small>{detail(e, (id) => names.get(id) ?? tr("Participante", "Participant"))}</small></span>
              <b>{formatMoney(e.costMinor, e.currencyCode)}</b>
            </Link>
          ))}
        </section>
      ))}
      {list.truncated && <p className="pequeno texto-2">{t.despesa.cortada}</p>}
    </>
  );
}
