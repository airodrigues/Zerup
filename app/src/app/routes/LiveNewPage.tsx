import { tr } from "../../shared/locale";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CURRENCIES, formatMoney, formatMoneyInput, parseMoney } from "../../shared/money";
import type { ReceiptSuggestion } from "../../shared/receipt";
import type { Me, Person } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { hojeISO } from "../format";
import { useAddPerson, useCreateLive, useGroup, useGroups, usePeople } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState, Loading } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { Field, SelectField } from "../ui/Field";
import { ScanButton } from "../ui/Receipt";

type Linha = { chave: number; nome: string; valor: string };
type Ajuste = { chave: number; nome: string; valor: string; desconto: boolean };

let proxima = 1;
const novaLinha = (): Linha => ({ chave: proxima++, nome: "", valor: "" });

/** Monta a conta (itens, taxas e descontos) e abre a sessão ao vivo. */
export function LiveNewPage({ me }: { me: Me }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const groups = useGroups();
  const people = usePeople();
  const create = useCreateLive();
  const add = useAddPerson();
  const [guest, setGuest] = useState("");
  function includeGuest() {
    if (!guest.trim() || add.isPending) return;
    add.mutate(
      { name: guest.trim() },
      {
        onSuccess: ({ person }) => {
          setFriendIds((ids) => new Set([...ids, person.id]));
          setGuest("");
        },
      },
    );
  }

  const [title, setTitle] = useState("");
  const [currency, setCurrency] = useState(me.defaultCurrency);
  const [groupId, setGroupId] = useState(search.get("grupo") ?? "");
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set(search.get("amigo") ? [search.get("amigo")!] : []));
  const [payer, setPayer] = useState(me.id);
  const [linhas, setLinhas] = useState<Linha[]>([novaLinha(), novaLinha()]);
  const [ajustes, setAjustes] = useState<Ajuste[]>([]);
  const group = useGroup(groupId);

  if (groups.isPending || people.isPending) return <Loading />;
  const erroBase = groups.error ?? people.error;
  if (erroBase) return <EmptyState titulo={mensagemDe(erroBase)} />;

  const eu: Person = { id: me.id, name: me.name, phone: me.phone, registrationStatus: me.registrationStatus };
  const participantes: Person[] = groupId
    ? (group.data?.members ?? [])
    : [eu, ...people.data!.filter((p) => friendIds.has(p.id))];

  const itens = linhas
    .map((l) => ({ name: l.nome.trim(), amountMinor: parseMoney(l.valor, currency) }))
    .filter((i): i is { name: string; amountMinor: number } => i.name !== "" && !!i.amountMinor && i.amountMinor > 0);
  const linhaIncompleta = linhas.some(
    (l) =>
      (l.nome.trim() !== "") !== (l.valor.trim() !== "") || (l.valor.trim() !== "" && !parseMoney(l.valor, currency)),
  );
  const subtotal = itens.reduce((s, i) => s + i.amountMinor, 0);
  const extras = ajustes
    .map((a) => ({ name: a.nome.trim(), amountMinor: (parseMoney(a.valor, currency) ?? 0) * (a.desconto ? -1 : 1) }))
    .filter((a) => a.name !== "" && a.amountMinor !== 0);
  const total = subtotal + extras.reduce((s, a) => s + a.amountMinor, 0);
  const pronto =
    !add.isPending &&
    (groupId !== "" || !guest.trim()) &&
    title.trim() !== "" &&
    itens.length > 0 &&
    !linhaIncompleta &&
    total > 0 &&
    participantes.length >= 2 &&
    participantes.some((p) => p.id === payer);

  const mudaLinha = (chave: number, campo: "nome" | "valor", v: string) =>
    setLinhas((atual) => atual.map((l) => (l.chave === chave ? { ...l, [campo]: v } : l)));

  /** A leitura substitui os itens e as taxas pelo que estava no recibo; o nome só entra se estiver vazio. */
  function preencher(s: ReceiptSuggestion) {
    // setter funcional: o que a pessoa digitou enquanto a leitura corria não é apagado
    if (s.merchant) setTitle((atual) => (atual.trim() ? atual : s.merchant!));
    if (s.items.length > 0) {
      setLinhas(
        s.items.map((i) => ({ chave: proxima++, nome: i.name, valor: formatMoneyInput(i.amountMinor, currency) })),
      );
      setAjustes(
        s.adjustments.map((a) => ({
          chave: proxima++,
          nome: a.name,
          valor: formatMoneyInput(Math.abs(a.amountMinor), currency),
          desconto: a.amountMinor < 0,
        })),
      );
    } else if (s.totalMinor) {
      // recibo só com o valor (maquininha de cartão): o total entra como uma linha única,
      // para a pessoa ver o que foi lido e, se quiser, desmembrar em itens
      setLinhas([
        {
          chave: proxima++,
          nome: s.merchant ?? t.leitura.linhaUnica,
          valor: formatMoneyInput(s.totalMinor, currency),
        },
      ]);
      setAjustes([]);
    }
  }

  function servico() {
    const dez = Math.round(subtotal / 10);
    const decimals = CURRENCIES.find((c) => c.code === currency)?.decimals ?? 2;
    const texto = (dez / 10 ** decimals).toFixed(decimals).replace(".", ",");
    setAjustes((a) => [
      ...a.filter((x) => x.nome !== tr("Taxa de serviço", "Service fee")),
      { chave: proxima++, nome: tr("Taxa de serviço", "Service fee"), valor: texto, desconto: false },
    ]);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!pronto) return;
    create.mutate(
      {
        title,
        currencyCode: currency,
        date: hojeISO(),
        groupId: groupId || null,
        friendIds: groupId ? [] : [...friendIds],
        payerId: payer,
        items: itens,
        adjustments: extras,
      },
      { onSuccess: (state) => navigate(`/ao-vivo/${state.id}`, { replace: true }) },
    );
  }

  return (
    <>
      <div className="topo-interno">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate(-1)}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <h1 className="topo-interno__titulo" style={{ fontSize: "1.375rem" }}>
          {t.aoVivo.nova}
        </h1>
      </div>

      <form className="formulario" onSubmit={enviar} noValidate>
        <p className="texto-2">{t.aoVivo.intro}</p>
        <ScanButton rotulo={t.leitura.botaoConta} moeda={currency} aoLer={preencher} />
        {create.isError && (
          <p className="aviso" role="alert">
            {mensagemDe(create.error)}
          </p>
        )}

        <div className="pilha">
          <Field
            rotulo={t.aoVivo.titulo}
            placeholder={t.aoVivo.tituloExemplo}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            autoFocus
          />
          <SelectField rotulo={t.despesa.comQuem} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{t.despesa.semGrupo}</option>
            {groups.data!.groups.filter((g) => !g.archived || g.id === groupId).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </SelectField>
          {!groupId && (
            <details className="extras-despesa" open={!people.data?.length || !!guest}>
              <summary>{tr("Adicionar pessoa sem conta", "Add a person without an account")}</summary>
              <p className="pequeno texto-2">
                {tr(
                  "O nome ficará na lista de amigos. Depois de iniciar, selecione a pessoa para gerar o QR individual.",
                  "Their name will stay on your friends list. After starting, select them to create a personal QR code.",
                )}
              </p>
              <Field
                rotulo={t.campos.nome}
                value={guest}
                maxLength={60}
                onChange={(e) => setGuest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    includeGuest();
                  }
                }}
              />
              <Button variante="contorno" ocupado={add.isPending} disabled={!guest.trim()} onClick={includeGuest}>
                {t.amigos.adicionarBotao}
              </Button>
              {add.isError && (
                <p role="alert" className="aviso">
                  {mensagemDe(add.error)}
                </p>
              )}
            </details>
          )}
          {!groupId && (
            <div className="fichas">
              {people.data!.map((p) => (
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
          )}
          <div className="formulario__duplo">
            <SelectField
              rotulo={t.aoVivo.pagou}
              value={participantes.some((p) => p.id === payer) ? payer : ""}
              onChange={(e) => setPayer(e.target.value)}
            >
              {!participantes.some((p) => p.id === payer) && (
                <option value="">{tr("Escolha quem pagou", "Choose who paid")}</option>
              )}
              {participantes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === me.id ? t.despesa.voce : p.name}
                </option>
              ))}
            </SelectField>
            <SelectField rotulo={t.despesa.moeda} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <div className="secao">
          <span className="secao__titulo">{t.aoVivo.itens}</span>
          {linhas.map((l, i) => (
            <div key={l.chave} className="item-conta">
              <input
                className="campo__entrada"
                placeholder={i === 0 ? t.aoVivo.itemExemplo : t.aoVivo.item}
                aria-label={`${t.aoVivo.item} ${i + 1}`}
                value={l.nome}
                maxLength={80}
                onChange={(e) => mudaLinha(l.chave, "nome", e.target.value)}
              />
              <input
                className="campo__entrada"
                style={{ textAlign: "right" }}
                inputMode="decimal"
                placeholder={formatMoneyInput(0, currency)}
                aria-label={`${t.despesa.valor} ${i + 1}`}
                value={l.valor}
                onChange={(e) => mudaLinha(l.chave, "valor", e.target.value)}
              />
              <IconButton
                rotulo={t.aoVivo.removerItem}
                disabled={linhas.length === 1}
                onClick={() => setLinhas((a) => a.filter((x) => x.chave !== l.chave))}
              >
                <Trash2 aria-hidden="true" width={20} height={20} />
              </IconButton>
            </div>
          ))}
          <div className="linha-acoes">
            <Button
              variante="contorno"
              pequeno
              icone={<Plus />}
              onClick={() => setLinhas((a) => [...a, novaLinha()])}
            >
              {t.aoVivo.adicionarItem}
            </Button>
          </div>
        </div>

        <div className="secao">
          <span className="secao__titulo">{t.aoVivo.ajustes}</span>
          {ajustes.map((a) => (
            <div key={a.chave} className="pilha">
              <div className="item-conta">
                <input
                  className="campo__entrada"
                  placeholder={t.aoVivo.ajusteNome}
                  aria-label={t.aoVivo.ajusteNome}
                  value={a.nome}
                  maxLength={80}
                  onChange={(e) =>
                    setAjustes((at) => at.map((x) => (x.chave === a.chave ? { ...x, nome: e.target.value } : x)))
                  }
                />
                <input
                  className="campo__entrada"
                  style={{ textAlign: "right" }}
                  inputMode="decimal"
                  placeholder={formatMoneyInput(0, currency)}
                  aria-label={t.despesa.valor}
                  value={a.valor}
                  onChange={(e) =>
                    setAjustes((at) => at.map((x) => (x.chave === a.chave ? { ...x, valor: e.target.value } : x)))
                  }
                />
                <IconButton
                  rotulo={t.aoVivo.removerItem}
                  onClick={() => setAjustes((at) => at.filter((x) => x.chave !== a.chave))}
                >
                  <Trash2 aria-hidden="true" width={20} height={20} />
                </IconButton>
              </div>
              <label className="interruptor pequeno">
                <input
                  type="checkbox"
                  checked={a.desconto}
                  onChange={(e) =>
                    setAjustes((at) =>
                      at.map((x) => (x.chave === a.chave ? { ...x, desconto: e.target.checked } : x)),
                    )
                  }
                />
                <span>{t.aoVivo.desconto}</span>
              </label>
            </div>
          ))}
          <div className="linha-acoes">
            <Button variante="contorno" pequeno disabled={subtotal === 0} onClick={servico}>
              {t.aoVivo.servico}
            </Button>
            <Button
              variante="quieto"
              pequeno
              icone={<Plus />}
              onClick={() => setAjustes((a) => [...a, { chave: proxima++, nome: "", valor: "", desconto: false }])}
            >
              {t.aoVivo.adicionarAjuste}
            </Button>
          </div>
        </div>

        <div className="divisao__rodape">
          <span>{t.aoVivo.total}</span>
          <span>{formatMoney(Math.max(total, 0), currency)}</span>
        </div>

        <div className="barra-salvar">
          <Button type="submit" largo ocupado={create.isPending} disabled={!pronto}>
            {t.aoVivo.comecar}
          </Button>
        </div>
      </form>
    </>
  );
}
