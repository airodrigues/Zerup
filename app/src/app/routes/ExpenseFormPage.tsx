import { tr } from "../../shared/locale";
import { locale } from "../../shared/locale";
import { ArrowLeft, CalendarDays, Check } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { CATEGORIES, DEFAULT_CATEGORY } from "../../shared/categories";
import { changeUnit, CURRENCIES, formatMoney, formatMoneyInput, parseMoney } from "../../shared/money";
import { REPEAT_INTERVALS, type RepeatInterval } from "../../shared/recurrence";
import { newGuid } from "../../shared/guid";
import type { ExpenseDto, ExpenseInput, GroupSummary, Me, Person } from "../../shared/schemas";
import { computeSplit, SPLIT_TYPES, validatePaid, type SplitInput, type SplitType } from "../../shared/split";
import { ApiError, mensagemDe } from "../api";
import { hojeISO } from "../format";
import { guardarParaDepois } from "../offline";
import { useExpense, useGroup, useGroupAction, useGroups, usePeople, useRefreshLedger, useSaveExpense } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState, Loading, useToast } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { Field, SelectField } from "../ui/Field";
import { MoneyField } from "../ui/ledger";
import { ScanButton } from "../ui/Receipt";

/** Carrega o que o formulário precisa e só então o monta, já com os valores iniciais. */
export function ExpenseFormPage({ me }: { me: Me }) {
  const { id } = useParams();
  const [search] = useSearchParams();
  const existing = useExpense(id);
  const groups = useGroups();
  const people = usePeople();

  if (groups.isPending || people.isPending || (id && existing.isPending)) return <Loading />;
  const erro = groups.error ?? people.error ?? (id ? existing.error : null);
  if (erro) return <EmptyState titulo={mensagemDe(erro)} />;

  const expense = id ? existing.data!.expense : undefined;
  return (
    <ExpenseForm
      // versão nova (depois de um conflito) remonta o formulário com os dados recarregados
      key={expense ? `${expense.id}-${expense.version}` : "nova"}
      me={me}
      groups={groups.data!.groups}
      friends={people.data!}
      extraPeople={id ? existing.data!.people : []}
      expense={expense}
      groupIdInicial={search.get("grupo")}
      friendIdInicial={search.get("amigo")}
    />
  );
}

/** Lê "33,5" ou "2" como centésimos (3350, 200). `null` se não for número com até 2 casas. */
function lerCentesimos(texto: string): number | null {
  const s = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

const currencyNames=new Intl.DisplayNames([locale],{type:"currency"});
const centesimosParaTexto = (n: number) => (n / 100).toLocaleString(locale, { maximumFractionDigits: 2 });

function MiniMoney({ moeda, inicial, aoMudar, rotulo }: { moeda: string; inicial: number | null; aoMudar: (v: number | null) => void; rotulo: string }) {
  const [texto, setTexto] = useState(inicial ? formatMoneyInput(inicial, moeda) : "");
  return (
    <input
      className="divisao__entrada"
      inputMode="decimal"
      placeholder="0,00"
      aria-label={rotulo}
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value);
        aoMudar(e.target.value.trim() === "" ? 0 : parseMoney(e.target.value, moeda));
      }}
    />
  );
}

function ExpenseForm({
  me,
  groups,
  friends,
  extraPeople,
  expense,
  groupIdInicial,
  friendIdInicial,
}: {
  me: Me;
  groups: GroupSummary[];
  friends: Person[];
  extraPeople: Person[];
  expense?: ExpenseDto;
  groupIdInicial: string | null;
  friendIdInicial: string | null;
}) {
  const navigate = useNavigate();
  const avisar = useToast();
  const save = useSaveExpense(expense?.id);
  const editando = !!expense;
  const guid = useMemo(() => expense?.guid ?? newGuid(), [expense]);

  const [description, setDescription] = useState(expense?.description ?? "");
  const [cost, setCost] = useState<number | null>(expense?.costMinor ?? null);
  const [currency, setCurrency] = useState(expense?.currencyCode ?? me.defaultCurrency);
  const [date, setDate] = useState(expense?.date ?? hojeISO());
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? DEFAULT_CATEGORY);
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [repetir, setRepetir] = useState<RepeatInterval>(expense?.repeatInterval ?? "never");
  const [groupId, setGroupId] = useState<string>(
    expense ? (expense.groupId ?? "") : groupIdInicial && groups.some((g) => g.id === groupIdInicial) ? groupIdInicial : "",
  );
  const [friendIds, setFriendIds] = useState<Set<string>>(() => {
    if (expense && !expense.groupId) return new Set(expense.shares.map((s) => s.userId).filter((u) => u !== me.id));
    return new Set(friendIdInicial ? [friendIdInicial] : []);
  });

  const group = useGroup(groupId);
  const groupAction = useGroupAction(groupId);
  const [guardarPadrao, setGuardarPadrao] = useState(false);
  // foto lida nesta tela: depois de salvar, ela é anexada à despesa como recibo
  const [fotoLida, setFotoLida] = useState<Blob | null>(null);
  const [leituras, setLeituras] = useState(0);
  const atualizar = useRefreshLedger();
  const [padraoAplicado, setPadraoAplicado] = useState<string | null>(null);
  const participantes: Person[] = useMemo(() => {
    if (groupId) return group.data?.members ?? [];
    const conhecidos = new Map([...friends, ...extraPeople].map((p) => [p.id, p]));
    const eu: Person = { id: me.id, name: me.name, phone: me.phone, registrationStatus: me.registrationStatus };
    return [eu, ...[...friendIds].map((fid) => conhecidos.get(fid)).filter((p): p is Person => !!p)];
  }, [groupId, group.data, friends, extraPeople, friendIds, me]);
  const ids = participantes.map((p) => p.id);
  const nome = (p: Person) => (p.id === me.id ? t.despesa.voce : p.name);

  /* quem pagou */
  const pagadoresIniciais = expense?.shares.filter((s) => s.paidMinor > 0) ?? [];
  const [payer, setPayer] = useState<string>(
    pagadoresIniciais.length === 1 ? pagadoresIniciais[0]!.userId : pagadoresIniciais.length > 1 ? "multi" : me.id,
  );
  const [paidInputs, setPaidInputs] = useState<Record<string, number | null>>(
    Object.fromEntries(pagadoresIniciais.map((s) => [s.userId, s.paidMinor])),
  );

  /* como dividir */
  // despesa vinda da divisão ao vivo guarda a conta por itens; ao editar, reabre como valores exatos
  const guardada = expense?.split ?? null;
  const inicial = guardada && guardada.type !== "itemized" ? guardada : null;
  const [splitType, setSplitType] = useState<SplitType>(inicial?.type ?? (expense ? "exact" : "equal"));
  const [fora, setFora] = useState<Set<string>>(() => {
    // na divisão igual guarda-se quem ficou de fora: assim, quem entra depois já vem marcado
    if (inicial?.type === "equal" && expense) {
      const dentro = new Set(inicial.userIds);
      return new Set(expense.shares.map((s) => s.userId).filter((u) => !dentro.has(u)));
    }
    return new Set();
  });
  // Ao editar uma divisão igual de grupo, os membros só chegam depois (consulta do grupo).
  // Quem é do grupo mas não estava na divisão nem pagou não tem parte gravada, então só dá
  // para marcá-lo como "de fora" quando a lista de membros estiver carregada.
  const [dentroSalvo, setDentroSalvo] = useState<Set<string> | null>(() =>
    inicial?.type === "equal" && expense ? new Set(inicial.userIds) : null,
  );
  const idsCarregados = groupId ? !!group.data : true;
  const chaveIds = ids.join(",");
  useEffect(() => {
    if (!dentroSalvo || !idsCarregados || chaveIds === "") return;
    setFora(new Set(chaveIds.split(",").filter((u) => !dentroSalvo.has(u))));
    setDentroSalvo(null);
  }, [dentroSalvo, idsCarregados, chaveIds]);
  const [exact, setExact] = useState<Record<string, number | null>>(() =>
    inicial?.type === "exact"
      ? { ...inicial.amounts }
      : expense && !inicial
        ? Object.fromEntries(expense.shares.map((s) => [s.userId, s.owedMinor]))
        : {},
  );
  function changeCurrency(next:string) {
    const convert=(v:number|null)=>v==null?null:changeUnit(v,currency,next);
    const values=[cost,...Object.values(exact),...Object.values(paidInputs),...Object.values(ajuste)];
    if(values.some(v=>v!=null && convert(v)===null)){
      avisar(tr("Ajuste os valores à precisão da nova moeda antes de trocar.","Adjust amounts to the new currency precision first."),{erro:true});
      return;
    }
    const map=(r:Record<string,number|null>)=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,convert(v)]));
    setCost(convert(cost)); setExact(map(exact)); setAjuste(map(ajuste)); setPaidInputs(map(paidInputs)); setCurrency(next);
  }
  const [percent, setPercent] = useState<Record<string, string>>(() =>
    inicial?.type === "percent" ? Object.fromEntries(Object.entries(inicial.percents).map(([k, v]) => [k, centesimosParaTexto(v)])) : {},
  );
  const [cotas, setCotas] = useState<Record<string, string>>(() =>
    inicial?.type === "shares" ? Object.fromEntries(Object.entries(inicial.shares).map(([k, v]) => [k, centesimosParaTexto(v)])) : {},
  );
  // Numa divisão nova todo mundo começa com 1 cota. Numa divisão já gravada (da própria despesa
  // ou do padrão do grupo), quem não aparece nela ficou de fora de propósito: começa com 0,
  // senão reabrir e salvar colocaria a pessoa na conta sem ninguém perceber.
  const [cotaPadrao, setCotaPadrao] = useState(inicial?.type === "shares" ? "0" : "1");
  const [ajuste, setAjuste] = useState<Record<string, number | null>>(() =>
    inicial?.type === "adjustment" ? { ...inicial.adjustments } : {},
  );

  // despesa nova num grupo com divisão padrão já abre com ela preenchida
  useEffect(() => {
    const g = group.data;
    if (expense || !g || padraoAplicado === g.id) return;
    setPadraoAplicado(g.id);
    const d = g.defaultSplit;
    if (!d) return;
    setSplitType(d.type);
    if (d.type === "equal") setFora(new Set(g.members.map((m) => m.id).filter((u) => !d.userIds.includes(u))));
    if (d.type === "exact") setExact({ ...d.amounts });
    if (d.type === "percent") setPercent(Object.fromEntries(Object.entries(d.percents).map(([k, v]) => [k, centesimosParaTexto(v)])));
    if (d.type === "shares") {
      setCotas(Object.fromEntries(Object.entries(d.shares).map(([k, v]) => [k, centesimosParaTexto(v)])));
      setCotaPadrao("0");
    }
    if (d.type === "adjustment") setAjuste({ ...d.adjustments });
  }, [group.data, expense, padraoAplicado]);

  /* a divisão como a API espera, restrita a quem participa agora */
  let entradaInvalida = false;
  const split: SplitInput = (() => {
    switch (splitType) {
      case "equal":
        return { type: "equal", userIds: ids.filter((u) => !fora.has(u)) };
      case "exact": {
        const amounts: Record<string, number> = {};
        for (const u of ids) {
          const v = exact[u] ?? 0;
          if (v === null) entradaInvalida = true;
          else amounts[u] = v;
        }
        return { type: "exact", amounts };
      }
      case "percent": {
        const percents: Record<string, number> = {};
        for (const u of ids) {
          const v = lerCentesimos(percent[u] ?? "0");
          if (v === null) entradaInvalida = true;
          else percents[u] = v;
        }
        return { type: "percent", percents };
      }
      case "shares": {
        const shares: Record<string, number> = {};
        for (const u of ids) {
          const v = lerCentesimos(cotas[u] ?? cotaPadrao);
          if (v === null) entradaInvalida = true;
          else shares[u] = v;
        }
        return { type: "shares", shares };
      }
      case "adjustment": {
        const adjustments: Record<string, number> = {};
        for (const u of ids) {
          const v = ajuste[u] ?? 0;
          if (v === null) entradaInvalida = true;
          else adjustments[u] = v;
        }
        return { type: "adjustment", adjustments };
      }
    }
  })();

  const resultado = cost && !entradaInvalida ? computeSplit(cost, split) : null;
  const owed = resultado?.ok ? resultado.owed : {};
  const dinheiro = (n: number) => formatMoney(Math.abs(n), currency);

  const paid: Record<string, number> =
    payer === "multi"
      ? Object.fromEntries(ids.map((u) => [u, paidInputs[u] ?? 0]).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0))
      : cost
        ? { [payer]: cost }
        : {};
  const pagoInvalido = payer === "multi" && ids.some((u) => paidInputs[u] === null);
  const pagoResultado = cost && !pagoInvalido ? validatePaid(cost, paid) : null;

  /* o que falta, em palavras, para o rodapé da divisão */
  const avisoDivisao: { texto: string; ok: boolean } | null = (() => {
    if (!cost) return null;
    if (entradaInvalida) return { texto: t.despesa.valorInvalido, ok: false };
    if (!resultado) return null;
    if (resultado.ok) return splitType === "exact" || splitType === "percent" ? { texto: t.despesa.fechou, ok: true } : null;
    const d = resultado.diffMinor ?? 0;
    switch (resultado.error) {
      case "no_people":
        return { texto: t.despesa.escolhaAlguem, ok: false };
      case "sum_mismatch":
        return { texto: d > 0 ? t.despesa.faltam(dinheiro(d)) : t.despesa.sobram(dinheiro(d)), ok: false };
      case "percent_mismatch": {
        const pct = `${centesimosParaTexto(Math.abs(d))}%`;
        return { texto: d > 0 ? t.despesa.faltam(pct) : t.despesa.sobram(pct), ok: false };
      }
      case "adjustment_exceeds":
        return { texto: t.despesa.ajustePassa, ok: false };
      default:
        return { texto: t.despesa.valorInvalido, ok: false };
    }
  })();

  const avisoPago =
    payer === "multi" && cost && pagoResultado && !pagoResultado.ok
      ? pagoResultado.error === "sum_mismatch"
        ? (pagoResultado.diffMinor ?? 0) > 0
          ? t.despesa.faltam(dinheiro(pagoResultado.diffMinor!))
          : t.despesa.sobram(dinheiro(pagoResultado.diffMinor ?? 0))
        : t.despesa.quantoCadaPagou
      : null;

  const pessoasSuficientes = groupId ? ids.length >= 1 : ids.length >= 2;
  const pronto =
    description.trim() !== "" && !!cost && !!date && pessoasSuficientes && !!resultado?.ok && !!pagoResultado?.ok && ids.includes(payer === "multi" ? ids[0]! : payer);

  function voltar() {
    if (expense) navigate(`/despesas/${expense.id}`);
    else if (groupId) navigate(`/grupos/${groupId}`);
    else if (friendIdInicial) navigate(`/amigos/${friendIdInicial}`);
    else navigate("/amigos");
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!pronto || !cost) return;
    const body: ExpenseInput = {
      guid,
      groupId: groupId || null,
      description,
      costMinor: cost,
      currencyCode: currency,
      date,
      categoryId,
      notes: notes.trim() || null,
      paid,
      split,
      repeatInterval: repetir,
      ...(expense ? { version: expense.version } : {}),
    };
    save.mutate(body, {
      onSuccess: (res) => {
        avisar(t.despesa.salva);
        if (fotoLida && !expense) {
          void fetch(`/api/expenses/${res.expense.id}/receipt`, {
            method: "PUT",
            headers: { "content-type": fotoLida.type || "image/jpeg" },
            body: fotoLida,
            credentials: "same-origin",
          })
            // a despesa já está salva; quando a foto termina de subir, as telas passam a mostrá-la
            .then(() => atualizar())
            .catch(() => undefined);
        }
        if (groupId && guardarPadrao && group.data?.canClose) {
          groupAction.mutate({ tipo: "editar", body: { defaultSplit: split, version: group.data.version } });
        }
        if (expense) navigate(`/despesas/${res.expense.id}`, { replace: true });
        else if (groupId) navigate(`/grupos/${groupId}`, { replace: true });
        else if (friendIds.size === 1) navigate(`/amigos/${[...friendIds][0]}`, { replace: true });
        else navigate("/amigos", { replace: true });
      },
      onError: (err) => {
        // em conflito, a despesa é recarregada (o formulário remonta) e a pessoa refaz a edição
        if (err instanceof ApiError && err.status === 409) avisar(t.despesa.conflito, { erro: true });
        // despesa nova sem rede não se perde: fica na fila do aparelho e sobe sozinha depois
        if (!expense && err instanceof ApiError && err.code === "network") {
          void guardarParaDepois(me.id,body).then(() => {
            avisar(t.offline.naFila);
            voltar();
          }).catch(() => avisar(tr("Não foi possível salvar neste aparelho. Mantenha a tela aberta.", "Unable to save on this device. Keep this screen open."), {erro:true}));
        }
      },
    });
  }

  const porGrupo = new Map<string, typeof CATEGORIES>();
  for (const c of CATEGORIES) porGrupo.set(c.group, [...(porGrupo.get(c.group) ?? []), c]);

  return (
    <>
      <div className="topo-interno topo-despesa">
        <IconButton rotulo={t.amigo.voltar} onClick={voltar}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <h1 className="topo-interno__titulo" style={{ fontSize: "1.375rem" }}>
          {editando ? t.despesa.editar : t.despesa.nova}
        </h1>
      </div>

      <form className="formulario lancamento" onSubmit={enviar} noValidate>
        {save.isError && !(save.error instanceof ApiError && (save.error.status === 409 || (!expense && save.error.code === "network"))) && (
          <p className="aviso" role="alert">{mensagemDe(save.error)}</p>
        )}

        {!editando && (
          <ScanButton
            rotulo={t.leitura.botao}
            moeda={currency}
            soTotal
            aoLer={(s, foto) => {
              // setter funcional: o que a pessoa digitou enquanto a leitura corria não é apagado
              if (s.merchant) setDescription((atual) => (atual.trim() ? atual : s.merchant!));
              if (s.totalMinor) {
                setCost(s.totalMinor);
                // o campo de valor guarda o próprio texto: trocar a chave o remonta com o valor lido
                setLeituras((n) => n + 1);
              }
              if (s.date) setDate(s.date);
              setFotoLida(foto);
            }}
          />
        )}

        <div className="pilha">
          <Field
            rotulo={t.despesa.descricao}
            placeholder={t.despesa.descricaoExemplo}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
          />
          <MoneyField key={`${currency}-${leituras}`} rotulo={tr("Valor da despesa", "Expense amount")} moeda={currency} valorMinor={cost} aoMudar={setCost} grande />
          <div className="formulario__duplo">
            <SelectField rotulo={t.despesa.moeda} value={currency} onChange={(e) => changeCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code===currency ? c.code+" · "+c.symbol : c.code+" · "+currencyNames.of(c.code)}
                </option>
              ))}
            </SelectField>
            <div className="data-despesa">
              <Field rotulo={t.despesa.data} type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} />
              <span aria-hidden="true">{(locale==="en-US" && date ? date.slice(5).replace("-","/")+"/"+date.slice(0,4) : date.split("-").reverse().join("/")) || "dd/mm/aaaa"}<CalendarDays size={16}/></span>
            </div>
          </div>
          <SelectField rotulo={t.despesa.categoria} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {[...porGrupo].map(([grupo, lista]) => (
              <optgroup key={grupo} label={grupo}>
                {lista.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </SelectField>
        </div>

        <div className="secao">
          <SelectField rotulo={t.despesa.comQuem} value={groupId} disabled={editando} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{t.despesa.semGrupo}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </SelectField>
          {!groupId &&
            (friends.length > 0 ? (
              <div className="fichas">
                {friends.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ficha"
                    aria-pressed={friendIds.has(p.id)}
                    onClick={() =>
                      setFriendIds((atual) => {
                        const novo = new Set(atual);
                        if (novo.has(p.id)) novo.delete(p.id);
                        else novo.add(p.id);
                        return novo;
                      })
                    }
                  >
                    <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="pequeno texto-2">{t.grupo.semAmigos}</p>
            ))}
          {!groupId && friends.length > 0 && friendIds.size === 0 && <p className="pequeno texto-2">{t.despesa.escolhaPessoas}</p>}
        </div>

        {groupId && group.isPending ? (
          <Loading />
        ) : (
          pessoasSuficientes && (
            <>
              <div className="secao pagadores">
                <SelectField rotulo={t.despesa.quemPagou} value={ids.includes(payer) || payer === "multi" ? payer : ""} onChange={(e) => setPayer(e.target.value)}>
                  {!ids.includes(payer) && payer !== "multi" && <option value="">{tr("Escolha quem pagou", "Choose who paid")}</option>}
                  {participantes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {nome(p)}
                    </option>
                  ))}
                  <option value="multi">{t.despesa.variasPessoas}</option>
                </SelectField>
                {payer === "multi" && (
                  <>
                    <ul className="divisao">
                      {participantes.map((p) => (
                        <li key={p.id} className="divisao__linha">
                          <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                          <span className="divisao__nome">{nome(p)}</span>
                          <MiniMoney
                            key={currency}
                            moeda={currency}
                            inicial={paidInputs[p.id] ?? null}
                            rotulo={`${t.despesa.quemPagou}: ${p.name}`}
                            aoMudar={(v) => setPaidInputs((a) => ({ ...a, [p.id]: v }))}
                          />
                        </li>
                      ))}
                    </ul>
                    {avisoPago && <p className="divisao__rodape tom-pagar">{avisoPago}</p>}
                  </>
                )}
              </div>

              <div className="secao">
                <span className="secao__titulo">{t.despesa.comoDividir}</span>
                <div className="segmentado" role="group" aria-label={t.despesa.comoDividir}>
                  {SPLIT_TYPES.map((tipo) => (
                    <button key={tipo} type="button" className="segmentado__opcao" aria-pressed={splitType === tipo} onClick={() => setSplitType(tipo)}>
                      {t.despesa.metodos[tipo]}
                    </button>
                  ))}
                </div>
                <p className="pequeno texto-2">{t.despesa.metodoAjuda[splitType]}</p>

                <ul className="divisao">
                  {participantes.map((p) => (
                    <li key={p.id} className="divisao__linha">
                      {splitType === "equal" && (
                        <input
                          type="checkbox"
                          className="divisao__marcar"
                          id={"rateio-"+p.id}
                          aria-label={p.name}
                          checked={!fora.has(p.id)}
                          onChange={(e) =>
                            setFora((atual) => {
                              const novo = new Set(atual);
                              if (e.target.checked) novo.delete(p.id);
                              else novo.add(p.id);
                              return novo;
                            })
                          }
                        />
                      )}
                      <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                      <label className="divisao__nome" htmlFor={splitType === "equal" ? "rateio-"+p.id : undefined}>{nome(p)}</label>
                      {splitType !== "exact" && (
                        <span className="divisao__parte">{owed[p.id] ? formatMoney(owed[p.id]!, currency) : "–"}</span>
                      )}
                      {splitType === "exact" && (
                        <MiniMoney
                          key={`exato-${currency}`}
                          moeda={currency}
                          inicial={exact[p.id] ?? null}
                          rotulo={t.despesa.parteDe(p.name)}
                          aoMudar={(v) => setExact((a) => ({ ...a, [p.id]: v }))}
                        />
                      )}
                      {splitType === "adjustment" && (
                        <MiniMoney
                          key={`ajuste-${currency}`}
                          moeda={currency}
                          inicial={ajuste[p.id] ?? null}
                          rotulo={`${t.despesa.metodos.adjustment}: ${p.name}`}
                          aoMudar={(v) => setAjuste((a) => ({ ...a, [p.id]: v }))}
                        />
                      )}
                      {splitType === "percent" && (
                        <input
                          className="divisao__entrada"
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`% ${p.name}`}
                          value={percent[p.id] ?? ""}
                          onChange={(e) => setPercent((a) => ({ ...a, [p.id]: e.target.value }))}
                        />
                      )}
                      {splitType === "shares" && (
                        <input
                          className="divisao__entrada"
                          inputMode="decimal"
                          aria-label={`${t.despesa.metodos.shares}: ${p.name}`}
                          value={cotas[p.id] ?? cotaPadrao}
                          onChange={(e) => setCotas((a) => ({ ...a, [p.id]: e.target.value }))}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {avisoDivisao && (
                  <p className={`divisao__rodape ${avisoDivisao.ok ? "tom-receber" : "tom-pagar"}`} role="status">
                    {avisoDivisao.texto}
                  </p>
                )}
                {group.data?.canClose && splitType !== "exact" && (
                  <label className="interruptor">
                    <input type="checkbox" checked={guardarPadrao} onChange={(e) => setGuardarPadrao(e.target.checked)} />
                    <span>{t.padrao.usar}</span>
                  </label>
                )}
              </div>
            </>
          )
        )}

        <details className="extras-despesa" open={!!expense?.notes || (expense != null && expense.repeatInterval !== "never")}>
          <summary>{tr("Repetição e notas", "Repeat and notes")}</summary>
        <SelectField rotulo={t.repetir.rotulo} value={repetir} onChange={(e) => setRepetir(e.target.value as RepeatInterval)}>
          {REPEAT_INTERVALS.map((r) => (
            <option key={r} value={r}>
              {t.repetir.opcoes[r]}
            </option>
          ))}
        </SelectField>

        <div className="campo">
          <label className="campo__rotulo" htmlFor="despesa-notas">
            {t.despesa.notas}
          </label>
          <textarea
            id="despesa-notas"
            className="campo__entrada"
            style={{ minHeight: 88, padding: "12px 16px" }}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        </details>
        <div className="barra-salvar">
          <Button type="submit" icone={<Check />} largo ocupado={save.isPending} disabled={!pronto}>
            {t.despesa.salvar}
          </Button>
        </div>
      </form>
    </>
  );
}
