import { tr } from "../../shared/locale";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CURRENCIES, formatMoney } from "../../shared/money";
import { newGuid } from "../../shared/guid";
import type { Person } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { hojeISO } from "../format";
import { useCreatePayment } from "../queries";
import { t } from "../strings";
import { useToast } from "./bits";
import { Button } from "./Button";
import { Field, SelectField } from "./Field";
import { MoneyField } from "./ledger";
import { Sheet } from "./Sheet";

export type AcertoSugerido = {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  currency: string;
  groupId: string | null;
};

/**
 * Registrar um acerto: quem pagou, quem recebeu, quanto. Abre já preenchido
 * com a dívida em aberto, e a pessoa só confirma.
 */
export function SettleSheet({
  participante,
  direto = false,
  aberta,
  aoFechar,
  pessoas,
  sugestao,
  moedaPadrao,
}: {
  participante?: string;
  direto?: boolean;
  aberta: boolean;
  aoFechar: () => void;
  /** Quem pode aparecer como pagador ou recebedor neste contexto. */
  pessoas: Person[];
  sugestao: AcertoSugerido | null;
  moedaPadrao: string;
}) {
  const [editar, setEditar] = useState(false);
  const pay = useCreatePayment();
  const avisar = useToast();
  const guid = useMemo(() => newGuid(), [aberta]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [currency, setCurrency] = useState(moedaPadrao);
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(hojeISO());
  const [campoKey, setCampoKey] = useState(0);

  useEffect(() => {
    if (!aberta) return;
    setEditar(false);
    setFrom(sugestao?.fromUserId ?? pessoas[0]?.id ?? "");
    setTo(sugestao?.toUserId ?? pessoas[1]?.id ?? "");
    setCurrency(sugestao?.currency ?? moedaPadrao);
    setAmount(sugestao?.amountMinor ?? null);
    setDate(hojeISO());
    setCampoKey((k) => k + 1);
    pay.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!amount) return;
    pay.mutate(
      { guid, groupId: sugestao?.groupId ?? null, fromUserId: from, toUserId: to, amountMinor: amount, currencyCode: currency, date },
      {
        onSuccess: (res) => {
          avisar(res.pending ? tr("Pagamento informado. Aguarde a confirmação em Grupos.", "Payment reported. Check Groups for confirmation.") : t.acerto.registrado);
          aoFechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.acerto.titulo}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {pay.isError && <p className="aviso" role="alert">{mensagemDe(pay.error)}</p>}
        {!sugestao && <p className="texto-2 pequeno">{t.acerto.nada}</p>}
        {direto && !editar ? <>
          <strong>{pessoas.find(p => p.id === from)?.name} → {pessoas.find(p => p.id === to)?.name}</strong>
          <h2>{formatMoney(amount ?? 0, currency)}</h2>
          <p className="texto-2">{tr("Confirme apenas se o pagamento já foi feito.", "Confirm only after payment.")}</p>
          <Button variante="contorno" disabled={pay.isPending} onClick={() => setEditar(true)}>{tr("Alterar valor ou data", "Change amount or date")}</Button>
        </> : <div className="pilha">
          <SelectField rotulo={t.acerto.quemPaga} value={from} onChange={(e) => { setFrom(e.target.value); if (participante && e.target.value !== participante) setTo(participante); }}>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <SelectField rotulo={t.acerto.quemRecebe} value={to} onChange={(e) => { setTo(e.target.value); if (participante && e.target.value !== participante) setFrom(participante); }}>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <MoneyField key={`${campoKey}-${currency}`} rotulo={t.despesa.valor} moeda={currency} valorMinor={amount} aoMudar={setAmount} grande />
          <div className="formulario__duplo">
            <SelectField rotulo={t.despesa.moeda} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </SelectField>
            <Field rotulo={t.despesa.data} type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>}
        <Button type="submit" largo ocupado={pay.isPending} disabled={!amount || !from || !to || from === to || !date}>
          {t.acerto.registrar}
        </Button>
      </form>
    </Sheet>
  );
}
