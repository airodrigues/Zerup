import { tr } from "../../shared/locale";
import { ArrowLeft, BellRing, Copy, Download, HandCoins, MessageCircle, Plus, Radio, ReceiptText, UserMinus, UserPlus, QrCode } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { whatsappLink } from "../../shared/invite-text";
import { formatMoney } from "../../shared/money";
import { formatPhone, formatPhoneInput, normalizePhone } from "../../shared/phone";
import type { InviteLink, Me, Money, Person } from "../../shared/schemas";
import { reminderText } from "../../shared/whatsapp";
import { mensagemDe } from "../api";
import { copiarTexto } from "../copiar";
import { hojeISO, primeiroNome, textoSaldo } from "../format";
import { useExpenses, useFriend, useFriendListAction, useInvitePerson, useRemind, useSettleAll, useUpdatePerson } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState, Loading, useToast } from "../ui/bits";
import { Button, classeBotao, IconButton } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { InviteQr } from "../ui/InviteQr";
import { ExpenseRows, Saldos } from "../ui/ledger";
import { PixSheet } from "./Pix";
import { SettleSheet, type AcertoSugerido } from "../ui/SettleSheet";
import { Sheet } from "../ui/Sheet";

/** A maior dívida em aberto com a pessoa, já no sentido certo, para pré-preencher o acerto. */
function sugestaoDeAcerto(me: string, otherId: string, contexts: { groupId: string | null; balances: Money[] }[]): AcertoSugerido | null {
  let melhor: AcertoSugerido | null = null;
  for (const ctx of contexts) {
    for (const m of ctx.balances) {
      const abs = Math.abs(m.amountMinor);
      if (melhor && abs <= melhor.amountMinor) continue;
      melhor = {
        // saldo positivo: a outra pessoa me deve, então é ela quem paga
        fromUserId: m.amountMinor > 0 ? otherId : me,
        toUserId: m.amountMinor > 0 ? me : otherId,
        amountMinor: abs,
        currency: m.currency,
        groupId: ctx.groupId,
      };
    }
  }
  return melhor;
}

export function FriendPage({ me }: { me: Me }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const friend = useFriend(id);
  const listAction = useFriendListAction(id);
  const [removing, setRemoving] = useState(false);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const expenses = useExpenses({ friendId: id });
  const invite = useInvitePerson();
  const settleAll = useSettleAll();
  const remind = useRemind(id);
  const avisar = useToast();
  const [acertando, setAcertando] = useState(false);
  const [convite, setConvite] = useState<InviteLink | null>(null);
  const [editando, setEditando] = useState(false);
  const [pix, setPix] = useState<AcertoSugerido | null>(null);
  const [escolhido, setEscolhido] = useState<AcertoSugerido | null>(null);

  if (friend.isPending) return <Loading />;
  if (friend.isError) {
    return (
      <EmptyState titulo={mensagemDe(friend.error)}>
        <Link to="/amigos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  const { person, balances, contexts, removed, friend: amigos, removableGroups = [] } = friend.data;
  const sugestao = sugestaoDeAcerto(me.id, person.id, contexts);
  const saldosAbertos = contexts.reduce((n, ctx) => n + ctx.balances.length, 0);
  // um acerto por contexto em reais: é o que dá para pagar por Pix com o valor certo
  const porPix = contexts.flatMap((ctx) => {
    const acerto = sugestaoDeAcerto(me.id, person.id, [{ ...ctx, balances: ctx.balances.filter((m) => m.currency === "BRL") }]);
    return acerto ? [{ acerto, nome: ctx.groupName ?? t.saldo.foraDeGrupo }] : [];
  });
  const rotuloPix = (a: AcertoSugerido) => a.toUserId === me.id ? tr("Receber por Pix", "Receive by Pix") : tr("Pagar por Pix", "Pay by Pix");
  const aReceber = balances.filter((m) => m.amountMinor > 0);

  function convidar() {
    invite.mutate({ id: person.id }, {
      onSuccess: setConvite,
      onError: (err) => avisar(mensagemDe(err), { erro: true }),
    });
  }

  async function copiar(url: string) {
    if (await copiarTexto(url)) avisar(t.amigos.linkCopiado);
    else avisar(t.amigos.naoCopiou, { erro: true });
  }

  return (
    <>
      <div className="topo-interno">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate("/amigos")}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <span className="topo-interno__titulo" />
        {removed ? (
          <Button variante="quieto" icone={<UserPlus />} ocupado={listAction.isPending}
            onClick={() => listAction.mutate({ type: "restore" }, {
              onSuccess: () => avisar("Amigo adicionado de volta."),
              onError: (error) => avisar(mensagemDe(error), { erro: true }),
            })}>{tr("Adicionar de volta", "Add back")}</Button>
        ) : amigos && (
          <Button variante="quieto" style={{ color: "var(--pagar)" }} icone={<UserMinus />}
            onClick={() => { setSelectedGroups([]); listAction.reset(); setRemoving(true); }}>
            {tr("Remover amigo", "Remove friend")}
          </Button>
        )}
      </div>

      <div className="perfil">
        <Avatar nome={person.name} id={person.id} tamanho="grande" />
        <div className="perfil__nome">
          <h1>{person.name}</h1>
          <p className="texto-2">{person.phone ? formatPhone(person.phone) : t.amigos.semNumero}</p>
          <p>
            <Saldos valores={balances} texto={textoSaldo} />
          </p>
        </div>
      </div>

      <Sheet aberta={removing} aoFechar={() => setRemoving(false)} titulo={tr("Remover amigo?", "Remove friend?")}>
        <div className="pilha pilha--folgada">
          <div className="remocao-pessoa">
            <Avatar nome={person.name} id={person.id} />
            <div><strong>{person.name}</strong>
              {person.phone && <p className="texto-2 pequeno">{formatPhone(person.phone)}</p>}
            </div>
          </div>
          {saldosAbertos > 0 ? (
            <>
              <p>{tr("Vocês ainda têm acertos pendentes. Confira cada saldo antes de remover essa pessoa.", "Settle outstanding balances before removing this person.")}</p>
              {contexts.map((ctx) => (
                <div key={ctx.groupId ?? "fora"}>
                  <strong>{ctx.groupName ?? t.saldo.foraDeGrupo}</strong>
                  <Saldos valores={ctx.balances} texto={textoSaldo} />
                </div>
              ))}
              <Button largo onClick={() => setRemoving(false)}>{tr("Voltar", "Back")}</Button>
            </>
          ) : (
            <>
              <p>{tr("Essa pessoa sairá da sua lista de amigos. Os links de acesso que você enviou e que ainda não foram usados serão cancelados.", "This removes the person from your list and revokes any unused invitations you sent them.")}</p>
              {removableGroups.length > 0 && (
                <fieldset className="remocao-grupos">
                  <legend>{tr("Remover também destes grupos?", "Also remove from these groups?")}</legend>
                  {removableGroups.map((g) => (
                    <label key={g.id}>
                      <input type="checkbox" checked={selectedGroups.includes(g.id)}
                        onChange={(event) => setSelectedGroups(event.target.checked
                          ? [...selectedGroups, g.id] : selectedGroups.filter((gid) => gid !== g.id))} />
                      {g.name}
                    </label>
                  ))}
                </fieldset>
              )}
              <p className="texto-2 pequeno">{tr("A conta, as despesas e o histórico de acertos serão mantidos.", "Their account, expenses and payment history will be preserved.")}</p>
              {listAction.isError && <p className="aviso" role="alert">{mensagemDe(listAction.error)}</p>}
              <div className="pilha">
                <Button largo variante="perigo" ocupado={listAction.isPending} onClick={() =>
                  listAction.mutate({ type: "remove", groupIds: selectedGroups }, { onSuccess: () => {
                    avisar(`${primeiroNome(person.name)} saiu da sua lista de amigos.`);
                    navigate("/amigos", { replace: true });
                  } })
                }>{selectedGroups.length ? tr("Confirmar remoção", "Confirm removal") : "Remover da minha lista"}</Button>
                <Button largo variante="quieto" disabled={listAction.isPending} onClick={() => setRemoving(false)}>{tr("Cancelar", "Cancel")}</Button>
              </div>
            </>
          )}
        </div>
      </Sheet>

      {(!removed || saldosAbertos > 0) && <div className="pagina__bloco linha-acoes">
        {amigos && <Link className={classeBotao()} to={`/despesas/nova?amigo=${person.id}`}>
          <span className="botao__icone" aria-hidden="true">
            <Plus />
          </span>
          {t.amigo.novaDespesa}
        </Link>}
        <Button variante="contorno" icone={<HandCoins />} onClick={() => setAcertando(true)}>
          {t.amigo.acertar}
        </Button>
        {porPix.length === 1 && <Button variante="contorno" icone={<QrCode />} onClick={() => setPix(porPix[0]!.acerto)}>{rotuloPix(porPix[0]!.acerto)}</Button>}
        {amigos && <Link className={classeBotao({ variante: "contorno" })} to={`/ao-vivo/nova?amigo=${person.id}`}>
          <span className="botao__icone" aria-hidden="true">
            <Radio />
          </span>
          {t.aoVivo.botao}
        </Link>}
        {saldosAbertos > 1 && (
          <Button
            variante="contorno"
            ocupado={settleAll.isPending}
            onClick={() =>
              settleAll.mutate(
                { friendId: person.id, date: hojeISO() },
                { onSuccess: (res) => avisar(res.pending ? tr("Pagamentos enviados para confirmação.", "Payments submitted for confirmation.") : t.tudo.feito(res.created)), onError: (err) => avisar(mensagemDe(err), { erro: true }) },
              )
            }
          >
            {t.tudo.botao}
          </Button>
        )}
        {person.phone && aReceber.length > 0 && (
          <a
            className={classeBotao({ variante: "whatsapp" })}
            target="_blank"
            rel="noopener noreferrer"
            href={whatsappLink(
              person.phone,
              reminderText({
                firstName: primeiroNome(person.name),
                amounts: aReceber.map((m) => formatMoney(m.amountMinor, m.currency)),
                url: location.origin,
              }),
            )}
          >
            <span className="botao__icone" aria-hidden="true">
              <MessageCircle />
            </span>
            {t.whatsapp.lembrar}
          </a>
        )}
        {amigos && person.registrationStatus !== "confirmed" && (
          <Button variante="whatsapp" icone={<MessageCircle />} onClick={convidar} ocupado={invite.isPending}>
            {person.registrationStatus === "invited" ? t.amigos.reenviar : t.amigos.convidar}
          </Button>
        )}
      </div>}

      {contexts.length > 1 && (
        <>
          <h3 className="pagina__secao-titulo">{t.amigo.porContexto}</h3>
          <ul className="caderneta">
            {contexts.map((ctx) => (
              <li key={ctx.groupId ?? "fora"} className="caderneta__linha">
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo">{ctx.groupName ?? t.saldo.foraDeGrupo}</span>
                </span>
                <span className="caderneta__fim">
                  <Saldos valores={ctx.balances} texto={textoSaldo} />
                </span>
              </li>
            ))}
          </ul>
          {porPix.length > 1 && (
            <div className="pagina__bloco linha-acoes">
              {porPix.map(({ acerto, nome }) => (
                <Button key={acerto.groupId ?? "fora"} variante="contorno" pequeno icone={<QrCode />} onClick={() => setPix(acerto)}>
                  {rotuloPix(acerto)} · {nome}
                </Button>
              ))}
            </div>
          )}
        </>
      )}

      <div className="pagina__bloco linha-acoes">
        {amigos && aReceber.length > 0 && person.registrationStatus === "confirmed" && (
          <Button
            variante="quieto"
            pequeno
            icone={<BellRing />}
            ocupado={remind.isPending}
            onClick={() => remind.mutate(undefined, { onSuccess: () => avisar(t.aviso.enviado), onError: (err) => avisar(mensagemDe(err), { erro: true }) })}
          >
            {t.aviso.botao}
          </Button>
        )}
        {friend.data.reopen && (
          <Button variante="quieto" pequeno icone={<MessageCircle />} onClick={convidar} ocupado={invite.isPending}>
            {t.amigos.novaSenha}
          </Button>
        )}
        {amigos && person.registrationStatus !== "confirmed" && (
          <Button variante="quieto" pequeno onClick={() => setEditando(true)}>
            {t.amigo.editar}
          </Button>
        )}
        {amigos && <a className={classeBotao({ variante: "quieto", pequeno: true })} href={`/api/friends/${person.id}/export.csv`} download>
          <span className="botao__icone" aria-hidden="true">
            <Download />
          </span>
          {t.exportar.botao}
        </a>}
      </div>

      <h3 className="pagina__secao-titulo">{t.amigo.despesas}</h3>
      {expenses.isPending ? (
        <Loading />
      ) : expenses.isError ? (
        <div className="pagina__bloco">
          <p className="aviso" role="alert">{mensagemDe(expenses.error)}</p>
        </div>
      ) : expenses.data.expenses.length === 0 ? (
        friend.data.balances.length > 0 ? (
          <p className="pagina__bloco texto-2">{t.amigo.despesasDeOutroGrupo}</p>
        ) : (
          <EmptyState icone={<ReceiptText />} titulo={t.amigo.semDespesas}>
            {t.amigo.semDespesasTexto}
          </EmptyState>
        )
      ) : (
        <>
          <ExpenseRows expenses={expenses.data.expenses} people={expenses.data.people} me={me.id} />
          {expenses.data.truncated && <p className="pagina__bloco pequeno texto-2">{t.despesa.cortada}</p>}
        </>
      )}

      {pix && (
        <PixSheet
          other={person}
          me={me.id}
          debt={{ from: pix.fromUserId, to: pix.toUserId, amount: pix.amountMinor }}
          // o servidor confere se o grupo já fechou; aqui basta saber de onde vem o saldo
          group={pix.groupId ? { id: pix.groupId, name: porPix.find((p) => p.acerto.groupId === pix.groupId)?.nome ?? "", closed: false } : null}
          current={porPix.some((p) => p.acerto.groupId === pix.groupId && p.acerto.toUserId === pix.toUserId && p.acerto.amountMinor === pix.amountMinor)}
          close={() => setPix(null)}
          register={() => { setEscolhido(pix); setPix(null); setAcertando(true); }}
        />
      )}
      <SettleSheet
        aberta={acertando}
        aoFechar={() => { setAcertando(false); setEscolhido(null); }}
        pessoas={[{ ...me }, person]}
        sugestao={escolhido ?? sugestao ?? { fromUserId: me.id, toUserId: person.id, amountMinor: 0, currency: me.defaultCurrency, groupId: null }}
        moedaPadrao={me.defaultCurrency}
      />

      <EditPersonSheet key={`${person.id}-${person.name}-${person.phone}`} aberta={editando} aoFechar={() => setEditando(false)} person={person} />

      <Sheet aberta={convite !== null} aoFechar={() => setConvite(null)} titulo={convite?.kind === "reset" ? tr("Novo acesso para ", "New access for ") + person.name : t.amigos.conviteTitulo(person.name)}>
        {convite && (
          <div className="pilha pilha--folgada">
            <p className="texto-2">{convite.kind === "reset" ? t.amigos.resetTexto : t.amigos.conviteTexto}</p>
            <div className="pilha">
              <a
                className={classeBotao({ variante: "whatsapp", largo: true })}
                href={convite.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="botao__icone" aria-hidden="true">
                  <MessageCircle />
                </span>
                {t.amigos.abrirWhatsapp}
              </a>
              <InviteQr key={convite.url} url={convite.url} />
              <Button variante="quieto" largo icone={<Copy />} onClick={() => copiar(convite.url)}>
                {t.amigos.copiarLink}
              </Button>
              <input
                className="campo__entrada pequeno"
                readOnly
                value={convite.url}
                aria-label={t.amigos.linkDoConvite}
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function EditPersonSheet({ aberta, aoFechar, person }: { aberta: boolean; aoFechar: () => void; person: Person }) {
  const update = useUpdatePerson(person.id);
  const avisar = useToast();
  const [name, setName] = useState(person.name);
  const [phone, setPhone] = useState(person.phone ? formatPhoneInput(person.phone.replace(/^\+55/, "")) : "");
  const [erroFone, setErroFone] = useState<string | null>(null);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (phone.trim() && !normalizePhone(phone)) {
      setErroFone(t.campos.celularInvalido);
      return;
    }
    setErroFone(null);
    update.mutate(
      { name, phone: phone.trim() || null },
      {
        onSuccess: () => {
          avisar(t.app.salvo);
          aoFechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.amigo.editarTitulo}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {update.isError && <p className="aviso" role="alert">{mensagemDe(update.error)}</p>}
        <div className="pilha">
          <Field rotulo={t.campos.nome} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <PhoneField rotulo={t.amigos.celularOpcional} valor={phone} aoMudar={setPhone} erro={erroFone} />
        </div>
        <Button type="submit" largo ocupado={update.isPending} disabled={!name.trim()}>
          {t.app.salvar}
        </Button>
      </form>
    </Sheet>
  );
}
