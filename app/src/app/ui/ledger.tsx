import {
  Baby,
  BedDouble,
  Beer,
  Building2,
  Bus,
  CarTaxiFront,
  CircleParking,
  Coffee,
  Droplets,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  Lightbulb,
  Palmtree,
  PawPrint,
  Pizza,
  Plane,
  ReceiptText,
  Shirt,
  ShoppingCart,
  Sofa,
  SprayCan,
  Ticket,
  Tv,
  Utensils,
  Volleyball,
  Wifi,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { categoryOf } from "../../shared/categories";
import { formatMoney, formatMoneyInput, parseMoney } from "../../shared/money";
import type { ExpenseDto, Money, Person } from "../../shared/schemas";
import { partesDaData, primeiroNome, tomDe } from "../format";
import { t } from "../strings";

/* ---------- Ícone de categoria ---------- */

const ICONES: Record<string, LucideIcon> = {
  ReceiptText,
  ShoppingCart,
  Utensils,
  Beer,
  Pizza,
  Coffee,
  House,
  Building2,
  Lightbulb,
  Droplets,
  Flame,
  Wifi,
  SprayCan,
  Wrench,
  Sofa,
  PawPrint,
  Fuel,
  CarTaxiFront,
  Bus,
  CircleParking,
  Plane,
  BedDouble,
  Ticket,
  Gamepad2,
  Volleyball,
  Tv,
  Palmtree,
  HeartPulse,
  GraduationCap,
  Gift,
  Shirt,
  Baby,
  Landmark,
};

export function CategoryIcon({ categoryId, acerto }: { categoryId: string; acerto?: boolean }) {
  const Icone = acerto ? HandCoins : (ICONES[categoryOf(categoryId).icon] ?? ReceiptText);
  return (
    <span className={acerto ? "icone-categoria icone-categoria--acerto" : "icone-categoria"} aria-hidden="true">
      <Icone />
    </span>
  );
}

/* ---------- Saldo ---------- */

/** Uma linha por moeda, colorida pelo sentido. `texto` decide a frase. */
export function Saldos({ valores, texto }: { valores: Money[]; texto: (m: Money) => string }) {
  if (valores.length === 0) return <span className="saldo tom-neutro">{t.saldo.quites}</span>;
  return (
    <>
      {valores.map((m) => (
        <span key={m.currency} className={`saldo tom-${tomDe(m.amountMinor)}`}>
          {texto(m)}
        </span>
      ))}
    </>
  );
}

/* ---------- Campo de dinheiro ---------- */

/**
 * Campo de valor. Guarda o texto digitado e avisa quem usa com o valor em
 * unidades mínimas (ou `null` enquanto o texto não for um valor válido).
 */
export function MoneyField({
  rotulo,
  moeda,
  valorMinor,
  aoMudar,
  erro,
  ajuda,
  grande,
  autoFocus,
}: {
  rotulo: string;
  moeda: string;
  valorMinor: number | null;
  aoMudar: (minor: number | null) => void;
  erro?: string | null;
  ajuda?: ReactNode;
  grande?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [texto, setTexto] = useState(valorMinor ? formatMoneyInput(valorMinor, moeda) : "");
  return (
    <div className={["campo", erro && "campo--erro", grande && "valor-grande"].filter(Boolean).join(" ")}>
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      <input
        id={id}
        className="campo__entrada"
        inputMode="decimal"
        autoComplete="off"
        placeholder={formatMoneyInput(0,moeda)}
        value={texto}
        autoFocus={autoFocus}
        aria-invalid={erro ? true : undefined}
        onChange={(e) => {
          setTexto(e.target.value);
          const minor = e.target.value.trim() === "" ? null : parseMoney(e.target.value, moeda);
          aoMudar(minor !== null && minor > 0 ? minor : null);
        }}
      />
      {erro ? <span className="campo__erro" role="alert">{erro}</span> : ajuda ? <span className="campo__ajuda">{ajuda}</span> : null}
    </div>
  );
}

/* ---------- Lista de despesas ---------- */

function resumoPagamento(e: ExpenseDto, nome: (id: string) => string, me: string): string {
  const valor = formatMoney(e.costMinor, e.currencyCode);
  const pagadores = e.shares.filter((s) => s.paidMinor > 0);
  if (e.isPayment) {
    const de = pagadores[0]?.userId ?? "";
    const para = e.shares.find((s) => s.owedMinor > 0)?.userId ?? "";
    return `${t.acerto.linha(de === me ? t.despesa.voce : nome(de), para === me ? t.despesa.voce.toLowerCase() : nome(para))} ${valor}`;
  }
  if (pagadores.length === 1) {
    const p = pagadores[0]!.userId;
    return p === me ? t.despesa.vocePagou(valor) : t.despesa.pagou(nome(p), valor);
  }
  return t.despesa.variosPagaram(pagadores.length, valor);
}

/** O que a despesa significa para quem está logado: emprestou, deve ou não participa. */
export function MinhaParte({ expense, me }: { expense: ExpenseDto; me: string }) {
  const mine = expense.shares.find((s) => s.userId === me);
  if (!mine) return <span className="saldo tom-neutro">{t.despesa.naoParticipa}</span>;
  const net = mine.paidMinor - mine.owedMinor;
  if (net === 0) return <span className="saldo tom-neutro">{t.saldo.quites}</span>;
  // rótulo em cima e valor embaixo: sobra largura para o nome da despesa
  return (
    <span className={`parte tom-${tomDe(net)}`}>
      <span className="parte__rotulo">{net > 0 ? t.despesa.emprestouRotulo : t.despesa.deveRotulo}</span>
      <span className="parte__valor">{formatMoney(Math.abs(net), expense.currencyCode)}</span>
    </span>
  );
}

export function ExpenseRows({ expenses, people, me }: { expenses: ExpenseDto[]; people: Person[]; me: string }) {
  const nomes = new Map(people.map((p) => [p.id, primeiroNome(p.name)]));
  const nome = (id: string) => nomes.get(id) ?? "?";
  return (
    <ul className="caderneta">
      {expenses.map((e) => {
        const data = partesDaData(e.date);
        return (
          <li key={e.id}>
            <Link
              to={`/despesas/${e.id}`}
              className={e.deletedAt ? "caderneta__linha caderneta__linha--apagada" : "caderneta__linha"}
            >
              <span className="despesa-linha__data">
                <span className="despesa-linha__dia">{data.dia}</span>
                <span className="despesa-linha__mes">{data.mes}</span>
              </span>
              <CategoryIcon categoryId={e.categoryId} acerto={e.isPayment} />
              <span className="caderneta__corpo">
                <span className="caderneta__titulo" style={{ display: "block" }}>
                  {e.isPayment ? t.acerto.registrado.replace(" registrado", "") : e.description}
                </span>
                <span className="caderneta__detalhe" style={{ display: "block" }}>
                  {resumoPagamento(e, nome, me)}
                </span>
              </span>
              {!e.isPayment && (
                <span className="caderneta__fim">
                  <MinhaParte expense={e} me={me} />
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
