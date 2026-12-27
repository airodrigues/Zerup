import { tr } from "../../shared/locale";
import { Closing, PixSheet } from "./Pix";
import { Activity, Archive, ArchiveRestore, ArrowLeft, ArrowRight, ChartColumn, Download, Ellipsis, Flag, HandCoins, Luggage, MessageCircle, Plus, Radio, Settings2, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { formatMoney } from "../../shared/money";
import { splitUserIds } from "../../shared/split";
import { GROUP_TYPES, type DebtDto, type GroupDetail, type Me, type Money, type Person } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { primeiroNome } from "../format";
import { useActivity, useExpenses, useGroup, useGroupAction, useMarkActivityRead, usePeople } from "../queries";
import { t } from "../strings";
import { useLayout } from "../layout";
import { useEscuro } from "../tema";
import { AddPeopleSheet } from "../ui/AddPeopleSheet";
import { Avatar, EmptyState, Loading, useToast } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { Field } from "../ui/Field";
import { ExpenseRows, Saldos } from "../ui/ledger";
import { SettleSheet, type AcertoSugerido } from "../ui/SettleSheet";
import { Sheet } from "../ui/Sheet";
import { GroupInviteSection, NotesBlock, WhatsAppSection } from "./GroupExtras";
import { PersonalInviteSheet } from "./PersonalInvite";
import { ThemeToggle } from "../ui/ThemeToggle";
import { GroupComandaCard } from "./GroupComanda";
import { DailyExpenses, GroupChart, MyBalance } from "./GroupPulse";

export function GroupPage({ me }: { me: Me }) {
  const { id = "" } = useParams();
  const group = useGroup(id);
  const expenses = useExpenses({ groupId: id });
  const action = useGroupAction(id);
  const avisar = useToast();
  if (group.isPending) return <Loading />;
  if (group.isError) {
    return (
      <EmptyState titulo={mensagemDe(group.error)}>
        <Link to="/grupos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  const g = group.data;
  if (g.deletedAt !== null) return (
    <>
      <Link className="botao botao--quieto" to="/grupos"><ArrowLeft /> {tr("Grupos", "Groups")}</Link>
      <h1>{g.name}</h1>
      <div className="faixa">
        <span>{t.grupo.excluido}</span>
        {g.canClose && <Button pequeno ocupado={action.isPending}
          onClick={() => action.mutate({ tipo: "restaurar" }, { onError: (err) => avisar(mensagemDe(err), { erro: true }) })}>
          {t.grupo.restaurar}
        </Button>}
      </div>
      {expenses.isPending && <Loading />}
      {expenses.isError && <p className="aviso" role="alert">{mensagemDe(expenses.error)}</p>}
      {expenses.data?.truncated && <p className="pequeno texto-2">{t.despesa.cortada}</p>}
      {expenses.data && <ExpenseRows expenses={expenses.data.expenses} people={expenses.data.people} me={me.id} />}
    </>
  );
  return <OpenGroup key={id} g={g} me={me} expenses={expenses} />;
}

const tabs = ["Despesas", "Saldos", "Acertos"] as const;
function OpenGroup({ g, me, expenses }: { g: GroupDetail; me: Me; expenses: ReturnType<typeof useExpenses> }) {
  const dark = useEscuro();
  const navigate = useNavigate();
  const avisar = useToast();
  const action = useGroupAction(g.id);
  const [layout] = useLayout();
  const location = useLocation();
  const activity = useActivity();
  const marcar = useMarkActivityRead();
  const temNaoLidaGrupo = Boolean(activity.data?.items.some((i) => !i.read && i.groupId === g.id && !i.expenseId));

  useEffect(() => {
    if (temNaoLidaGrupo && !marcar.isPending) marcar.mutate({ groupId: g.id });
  }, [temNaoLidaGrupo, g.id]);
  const [tab, setTab] = useState<typeof tabs[number]>(g.closedAt || new URLSearchParams(location.search).has("acertos") ? "Acertos" : "Despesas");
  const [pix, setPix] = useState<DebtDto | null>(null);
  const showPix = (d: DebtDto) => d.currency === "BRL" && (me.id === d.from || me.id === d.to);
  const [day, setDay] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [invite, setInvite] = useState(false);
  const [people, setPeople] = useState(false);
  const [review, setReview] = useState(false);
  const [payment, setPayment] = useState<AcertoSugerido | null>(null);
  const everyone = [...g.members, ...g.former];
  const names = new Map(everyone.map((m) => {
    const first = primeiroNome(m.name);
    const repeated = everyone.some((p) => p.id !== m.id && primeiroNome(p.name) === first);
    return [m.id, m.id === me.id ? tr("você", "you") : repeated ? m.name : first];
  }));
  const involves = (id: string) => (d: DebtDto) => d.from === id || d.to === id;
  const mine = g.debts.filter(involves(me.id));
  const others = g.debts.filter((d) => !involves(me.id)(d));
  const recorded = expenses.data?.expenses.filter((e) => e.isPayment) ?? [];

  function confirmDeletion() {
    setMenu(false);
    setSettings(false);
    setDeleting(true);
  }

  function arquivar() {
    const archived = !g.archived;
    action.mutate({ tipo: "arquivar", archived }, {
      onSuccess: () => {
        avisar(archived ? tr("Grupo arquivado. Ele continua em Grupos, na parte de arquivados.", "Group archived. Find it under Archived in Groups.") : tr("O grupo voltou para a lista.", "Group restored to your list."));
        if (archived) navigate("/grupos");
      },
      onError: (err) => avisar(mensagemDe(err), { erro: true }),
    });
  }

  function switchTab(next: typeof tab, date: string | null = null) {
    setDay(date);
    setTab(next);
  }
  function register(d?: DebtDto) {
    setReview(false);
    const from = d?.from ?? me.id;
    const to = d?.to ?? g.members.find(m => m.id !== from)?.id;
    if (!from || !to) return;
    setPayment({
      fromUserId: from,
      toUserId: to,
      amountMinor: d?.amount ?? 0, currency: d?.currency ?? me.defaultCurrency, groupId: g.id,
    });
  }
  const transfers = (debts: DebtDto[]) => (
    <div className="transferencias">
      {g.debts.length === 0 && <p className="texto-2">{tr("Não há acertos pendentes.", "No pending payments.")}</p>}
      {debts.map((d) => (
        <button key={d.from + d.to + d.currency} onClick={() => showPix(d) ? setPix(d) : register(d)}>
          <span>{d.from === me.id ? "Você paga a " + names.get(d.to)
            : d.to === me.id ? "Você recebe de " + names.get(d.from)
            : names.get(d.from) + " → " + names.get(d.to)}</span>
          <b className={d.from === me.id ? "saldo-saida" : d.to === me.id ? "saldo-entrada" : ""}>
            {formatMoney(d.amount, d.currency)}<small>{showPix(d) ? (d.to === me.id ? "Receber por Pix" : "Ver Pix") : "Registrar"}</small>
          </b>
        </button>
      ))}
    </div>
  );

  return (
    <div className={dark ? "pulso escuro" : "pulso"}>
      <header className="pulso__topo">
        <h1>{g.name}</h1>
        <ThemeToggle />
        <IconButton rotulo={tr("Opções do grupo", "Group options")} onClick={() => setMenu(true)}><Ellipsis /></IconButton>
      </header>

      <div className="pulso__resumo">
      {layout === "comanda" ? (
        expenses.data && (
          <GroupComandaCard
            group={g}
            me={me}
            list={expenses.data}
            members={() => setPeople(true)}
            openSaldo={() => switchTab(mine.length > 0 ? "Acertos" : "Saldos")}
          />
        )
      ) : (
        <>
          {expenses.data && <GroupChart group={g} me={me} list={expenses.data} members={() => setPeople(true)}
            day={day} select={(date) => switchTab("Despesas", date)} />}
          <MyBalance group={g} open={() => switchTab("Saldos")} />
        </>
      )}
      {!!g.requests.length && <Button variante="contorno" onClick={() => setPeople(true)}>{tr("Pedidos de entrada (", "Join requests (")}{g.requests.length})</Button>}
      </div>
      <div className="pulso__lista">
      <nav className="pulso__abas" aria-label={tr("Resumo do grupo", "Group summary")}>
        {tabs.map((label) => <button key={label} aria-pressed={tab === label} onClick={() => switchTab(label)}>{tr(label, {Despesas:"Expenses",Saldos:"Balances",Acertos:"Payments"}[label])}</button>)}
      </nav>
      {expenses.isPending && <Loading />}
      {expenses.isError && <p role="alert" className="aviso">{mensagemDe(expenses.error)}</p>}
      {tab === "Despesas" && expenses.data && <DailyExpenses groupId={g.id} list={expenses.data} day={day} clear={() => setDay(null)} me={me.id} />}
      {tab === "Saldos" && (
        <section className="dia">
          <header className="parciais"><h3>{g.closedAt ? "Saldos finais" : "Saldos parciais"}</h3>
            <Link to={`/grupos/${g.id}/totais`}><ChartColumn size={16} /> {t.totais.botao}</Link>
          </header>
          {[...g.members, ...g.former.filter((m) => m.balances.length)].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id)).map((m) => {
            const parts = g.transfers.filter(involves(m.id));
            const row = <>
                <Avatar nome={m.name} id={m.id} />
                <div>
                  <div className="saldo-linha">
                    <strong>{m.id === me.id ? tr("Você", "You") : m.name}{!g.members.some((x) => x.id === m.id) && <small className="texto-2"> · {tr("saiu do grupo", "left the group")}</small>}</strong>
                    <span>{parts.length && !m.balances.length ? "Saldo zero" :
                      <Saldos valores={m.balances} texto={textoLiquidoPessoa} />}</span>
                  </div>
                  {parts.map((d) => {
                    const out = d.from === m.id;
                    const Arrow = out ? ArrowRight : ArrowLeft;
                    return <small className="saldo-linha" key={d.from + d.to + d.currency}>
                      <span><Arrow size={15} aria-hidden className={out ? "saldo-saida" : "saldo-entrada"} />
                        {out ? "Para " : "De "}{names.get(out ? d.to : d.from)}</span>
                      {parts.length > 1 && <span>{formatMoney(d.amount, d.currency)}</span>}
                    </small>;
                  })}
                </div>
              </>;
            return <div className="saldo-pessoa" key={m.id}>{row}</div>;
          })}
        </section>
      )}
      {tab === "Acertos" && (
        <section className="dia">
          <h3>{g.closedAt ? "Conta encerrada · Seus acertos" : "Seus acertos"}</h3>
          {mine.length ? transfers(mine) : <p className="texto-2">{g.hasPending ? tr("Você está em dia.", "You are settled up.") : tr("Todos estão em dia.", "Everyone is settled up.")}</p>}
          {others.length > 0 && <details className="outros-acertos">
            <summary>{tr("Outros acertos do grupo (", "Other group payments (")}{others.length})</summary>
            {transfers(others)}
          </details>}
          {!g.closedAt && g.members.length > 1 && <Button variante="quieto" pequeno icone={<HandCoins />} onClick={() => register()}>{tr("Registrar outro pagamento", "Record another payment")}</Button>}
          {!!g.closedAt && !g.hasPending && !g.archived && <Button variante="contorno" pequeno icone={<Archive />} onClick={arquivar}>{tr("Arquivar grupo", "Archive group")}</Button>}
          {recorded.length > 0 && expenses.data && <>
            <h3>{tr("Acertos registrados", "Recorded payments")}</h3>
            <ExpenseRows expenses={recorded} people={expenses.data.people} me={me.id} />
          </>}
          {expenses.data?.truncated && <p className="pequeno texto-2">{t.despesa.cortada}</p>}
        </section>
      )}

      </div>
      <nav className="pulso__acoes" aria-label={tr("Atalhos", "Shortcuts")}>
        <Link to="/grupos"><Luggage />{tr("Grupos", "Groups")}</Link>
        {g.closedAt ? <button className="botao" onClick={() => switchTab("Acertos")}><HandCoins />{tr("Acertos","Payments")}</button> : <Link className="botao" to={`/despesas/nova?grupo=${g.id}`}><Plus />{tr("Nova despesa", "New expense")}</Link>}
        <button disabled={!g.closedAt && !expenses.data?.expenses.length} onClick={() => setReview(true)}><Flag />{!g.canClose ? tr("Resumo", "Summary") : g.closedAt ? tr("Reabrir", "Reopen") : tr("Encerrar", "Close")}</button>
      </nav>

      <Sheet aberta={review} aoFechar={() => setReview(false)} titulo={g.closedAt ? tr("Conta encerrada", "Closed bill") : g.canClose ? tr("Conferir fechamento", "Review bill") : tr("Resumo do grupo", "Group summary")}>
        <div className="pilha pilha--folgada">
          <p>{tr("Seus acertos em", "Payments in")} <strong>{g.name}</strong></p>
          {!g.hasPending ? <p>{tr("Todos estão em dia.", "Everyone is settled up.")}</p> : !g.debts.length && <p>{tr("Você está em dia. Há acertos pendentes entre outros integrantes.", "You are settled up. Other participants still have outstanding balances.")}</p>}
          {g.debts.map(d => <div className="saldo-linha" key={d.from+d.to+d.currency}>
            <span>{d.from === me.id ? tr("Você", "You") : names.get(d.from)} → {names.get(d.to)}</span>
            <b>{formatMoney(d.amount, d.currency)}</b>
          </div>)}
          <Closing group={g} done={() => { setReview(false); switchTab(g.closedAt ? "Despesas" : "Acertos"); }} />
        </div>
      </Sheet>
      <Sheet aberta={menu} aoFechar={() => setMenu(false)} titulo={g.name}>
        <div className="pulso__menu">
          {g.canClose && <button onClick={() => { setMenu(false); setInvite(true); }}><MessageCircle />{tr("Convidar participante", "Invite participant")}</button>}
          <button onClick={() => { setMenu(false); setPeople(true); }}><UserPlus />{tr("Participantes", "Participants")}</button>
          {g.canClose && <button onClick={() => { setMenu(false); setSettings(true); }}><Settings2 />{t.grupo.ajustes}</button>}
          {g.canClose && !g.hasActivity && <button style={{ color: "var(--pagar)" }} onClick={confirmDeletion}><Trash2 />{t.grupo.excluir}</button>}
          <Link to={`/ao-vivo/nova?grupo=${g.id}`}><Radio />{t.aoVivo.botao}</Link>
          <Link to={`/grupos/${g.id}/totais`}><ChartColumn />{t.totais.botao}</Link>
          {g.whatsappUrl && <a href={g.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle />{t.whatsapp.abrirGrupo}</a>}
          <button onClick={() => { setMenu(false); arquivar(); }}>{g.archived ? <ArchiveRestore /> : <Archive />}{g.archived ? tr("Tirar do arquivo", "Unarchive") : tr("Arquivar grupo", "Archive group")}</button>
          <Link to="/atividade"><Activity />{tr("Atividade", "Activity")}</Link>
          <a href={`/api/groups/${g.id}/export.csv`} download><Download />{t.exportar.botao}</a>
        </div>
        <NotesBlock group={g} />
      </Sheet>
      {pix && <PixSheet group={{ id: g.id, name: g.name, closed: !!g.closedAt }} me={me.id} debt={pix}
        other={everyone.find(m => m.id === (me.id === pix.to ? pix.from : pix.to))}
        current={g.debts.some(d => d.currency === "BRL" && d.to === pix.to && d.from === pix.from && d.amount === pix.amount)}
        close={() => setPix(null)} register={() => { setPix(null); register(pix); }} />}
      <SettleSheet participante={g.canClose ? undefined : me.id} direto={!!payment?.amountMinor} aberta={!!payment} aoFechar={() => setPayment(null)} pessoas={everyone} sugestao={payment} moedaPadrao={me.defaultCurrency} />
      <GroupSettingsSheet aberta={settings} aoFechar={() => setSettings(false)} group={g} excluir={confirmDeletion} />
      {deleting && <DeleteGroupSheet group={g} close={() => setDeleting(false)} />}
      {invite && <PersonalInviteSheet group={g} person={null} close={() => setInvite(false)} />}
      <MembersSheet aberta={people} aoFechar={() => setPeople(false)} group={g} me={me} />
    </div>
  );
}

function DeleteGroupSheet({ group, close }: { group: GroupDetail; close: () => void }) {
  const action = useGroupAction(group.id);
  const navigate = useNavigate();
  const avisar = useToast();
  async function excluir() {
    try {
      await action.mutateAsync({ tipo: "excluir" });
      avisar(tr("Grupo excluído.", "Group deleted."));
      navigate("/grupos", { replace: true });
    } catch {
      // A folha exibe o erro da operação.
    }
  }
  return (
    <Sheet aberta aoFechar={close} titulo={tr("Excluir grupo?", "Delete group?")}>
      <div className="pilha pilha--folgada">
        <p><strong>{group.name}</strong> · {group.memberCount === 1 ? tr("Só você", "Only you") : `${group.memberCount} participantes`}</p>
        <p>{group.hasActivity ? t.grupo.excluirBloqueado : t.grupo.excluirAviso}</p>
        {action.isError && <p className="aviso" role="alert">{mensagemDe(action.error)}</p>}
        {!group.hasActivity && <Button largo variante="perigo" ocupado={action.isPending} onClick={excluir}>{t.grupo.excluir}</Button>}
        <Button largo variante="quieto" disabled={action.isPending} onClick={close}>{tr("Cancelar", "Cancel")}</Button>
      </div>
    </Sheet>
  );
}

const textoLiquidoPessoa = (m: Money) =>
  (m.amountMinor > 0 ? "Recebe " : "Paga ") + formatMoney(Math.abs(m.amountMinor), m.currency);

/** Quem participa do grupo: tirar gente, pôr amigos e cadastrar pessoa nova já dentro do grupo. */
function MembersSheet({ aberta, aoFechar, group, me }: { aberta: boolean; aoFechar: () => void; group: GroupDetail; me: Me }) {
  const action = useGroupAction(group.id);
  const people = usePeople();
  const avisar = useToast();
  const navigate = useNavigate();
  const [nova, setNova] = useState(false);
  const [invite, setInvite] = useState<Person | null | undefined>();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const removing = group.members.find((m) => m.id === removingId);
  const leaving = removingId === me.id;
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  const dentro = new Set(group.members.map((m) => m.id));
  const fora = (people.data ?? []).filter((p) => !dentro.has(p.id));

  async function remover() {
    if (!removing) return;
    try {
      await action.mutateAsync({ tipo: "remover", userId: removing.id });
      setRemovingId(null);
      avisar(leaving ? tr("Você saiu do grupo.", "You left the group.") : `${primeiroNome(removing.name)} saiu do grupo.`);
      if (leaving) navigate("/grupos", { replace: true });
    } catch {
      // A folha exibe o erro da operação.
    }
  }

  async function incluir(ids: string[]) {
    // um de cada vez: cada entrada mexe no mesmo grupo
    for (const personId of ids) {
      if (dentro.has(personId)) continue;
      try {
        await action.mutateAsync({ tipo: "adicionar", personId });
      } catch (err) {
        erro(err);
      }
    }
  }

  return (
    <>
      <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.grupo.quemParticipa}>
        <div className="pilha pilha--folgada">
          {group.canClose && <Button largo icone={<UserPlus />} onClick={() => setInvite(null)}>{tr("Adicionar participante", "Add participant")}</Button>}
          {group.requests.map((req) => <JoinRequest key={req.id} group={group} request={req} />)}
          <ul className="divisao">
            {group.members.map((m) => (
              <li key={m.id} className="divisao__linha">
                <Avatar nome={m.name} id={m.id} tamanho="pequeno" />
                <div className="divisao__nome participante">
                  {m.id === me.id ? `${m.name} (você)` : m.name}
                  {m.id === group.creatorId && <small>{tr("Responsável pelo grupo", "Group owner")}</small>}
                  {group.canClose && m.id !== me.id && m.registrationStatus === "confirmed" &&
                    <button onClick={() => { if (confirm("Transferir a gestão para " + m.name + tr("? Você continuará como participante.", "? You will remain a member.")))
                      action.mutate({tipo:"transferir", userId:m.id},{onError:erro}); }}>{tr("Transferir gestão", "Transfer ownership")}</button>}
                  {group.canClose && m.id !== me.id && m.registrationStatus !== "confirmed" && (
                    <button type="button" onClick={() => setInvite(m)}>
                      <MessageCircle size={15} />
                      {
                        group.pendingInviteIds?.includes(m.id) ? "Ver convite" : "Convidar"}
                    </button>
                  )}
                </div>
                {m.hasActivity && m.id !== me.id ? (
                  <span className="pequeno texto-2">{tr("Com lançamentos", "With expenses")}</span>
                ) : group.memberCount > 1 && m.id !== group.creatorId && (group.canClose || m.id === me.id) && (
                  <Button variante="quieto" pequeno disabled={action.isPending}
                    onClick={() => { action.reset(); setRemovingId(m.id); }}>
                    {m.id === me.id ? t.grupo.sair : t.grupo.remover}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {group.hasActivity && <p className="pequeno texto-2">{tr("Ao sair, seu histórico e os saldos em aberto serão preservados.", "Your history and outstanding balances will be preserved when you leave.")}</p>}

          {group.canClose && <div className="secao">
            <span className="secao__titulo">{t.grupo.adicionarMembro}</span>
            <div className="fichas">
              {fora.map((p) => (
                <button key={p.id} type="button" className="ficha" disabled={action.isPending} onClick={() => void incluir([p.id])}>
                  <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                  {p.name}
                </button>
              ))}
              <button type="button" className="ficha ficha--acao" onClick={() => setNova(true)}>
                <UserPlus aria-hidden="true" width={18} height={18} />
                {tr("Adicionar sem convite", "Add without invitation")}
              </button>
            </div>
            <p className="pequeno texto-2">{t.grupo.semContaAjuda}</p>
          </div>}
        </div>
      </Sheet>
      {removing && <Sheet aberta aoFechar={() => setRemovingId(null)} titulo={leaving ? "Sair do grupo?" : "Remover participante?"}>
        <div className="pilha pilha--folgada">
          <p>{leaving ? tr("Você", "You") : <strong>{removing.name}</strong>} {tr("vai sair de", "will leave")} <strong>{group.name}</strong>{tr(". O grupo continuará aberto para os demais participantes.", ". Other members will still have access.")}</p>
          {leaving && removing.hasActivity && <p>{tr("Seu histórico fica guardado e os saldos em aberto continuam em Amigos, onde você pode acertar. Despesas que se repetem com você param de ser lançadas.", "Your history is kept and open balances remain in Friends, where you can settle them. Recurring expenses that include you will stop.")}</p>}
          {group.pendingInviteIds.includes(removing.id) && <p>{tr("O convite pendente será cancelado.", "The pending invitation will be cancelled.")}</p>}
          {group.defaultSplit && splitUserIds(group.defaultSplit).includes(removing.id) &&
            <p>{tr("A divisão padrão inclui essa pessoa e será redefinida. As despesas anteriores serão mantidas.", "This will reset the default split. Previous expenses will remain unchanged.")}</p>}
          {action.isError && <p className="aviso" role="alert">{mensagemDe(action.error)}</p>}
          <Button largo variante="perigo" ocupado={action.isPending} disabled={(!leaving && removing.hasActivity) || group.memberCount <= 1}
            onClick={remover}>{leaving ? t.grupo.sair : "Remover do grupo"}</Button>
          <Button variante="quieto" largo disabled={action.isPending} onClick={() => setRemovingId(null)}>{tr("Cancelar", "Cancel")}</Button>
        </div>
      </Sheet>}
      {invite !== undefined && <PersonalInviteSheet group={group} person={invite} close={() => setInvite(undefined)} />}
      {/* pessoa cadastrada por aqui já entra no grupo */}
      <AddPeopleSheet aberta={nova} aoFechar={() => setNova(false)} aoAdicionar={(novas) => void incluir(novas.map((p) => p.id))} />
    </>
  );
}

/** Pedido de entrada. Se há contatos sem conta, quem aprova diz se a pessoa é um deles, para ela não ficar repetida. */
function JoinRequest({ group, request }: { group: GroupDetail; request: GroupDetail["requests"][number] }) {
  const action = useGroupAction(group.id);
  const avisar = useToast();
  // undefined: ainda não respondeu; null: pessoa nova
  const [escolha, setEscolha] = useState<string | null>();
  const contatos = request.participant ? [] : group.members.filter((m) => m.registrationStatus !== "confirmed");
  const escolhido = contatos.find((m) => m.id === escolha);
  // O contato escolhido pode sair da lista enquanto a folha está aberta.
  const falta = contatos.length > 0 && escolha !== null && !escolhido;

  function responder(approve: boolean) {
    action.mutate({ tipo: "pedido", id: request.id, approve, participant: approve ? escolhido?.id : undefined }, {
      onSuccess: () => { if (approve) avisar(`${primeiroNome(request.name)} ${tr("entrou no grupo.", "joined the group.")}`); },
      onError: (err) => avisar(mensagemDe(err), { erro: true }),
    });
  }

  return (
    <div className="pilha" role="group" aria-label={`${tr("Pedido de", "Request from")} ${request.name}`}>
      <strong>{request.name} {tr("pede acesso", "requests access")}{request.participant ? " como " + group.members.find((m) => m.id === request.participant)?.name : ""}</strong>
      <p>{tr("Confira a identidade antes de liberar o histórico do grupo.", "Check their identity before sharing the group history.")}</p>
      {contatos.length > 0 && <>
        <p><strong>{tr("Essa pessoa já está na lista?", "Is this person already on the list?")}</strong></p>
        <div className="fichas">
          {contatos.map((m) => (
            <button key={m.id} type="button" className="ficha" aria-pressed={escolha === m.id} onClick={() => setEscolha(m.id)}>
              <Avatar nome={m.name} id={m.id} tamanho="pequeno" />
              {tr("É", "It's")} {m.name}
            </button>
          ))}
          <button type="button" className="ficha ficha--simples" aria-pressed={escolha === null} onClick={() => setEscolha(null)}>
            {tr("É uma pessoa nova", "Someone new")}
          </button>
        </div>
        {escolhido && <p className="pequeno" role="status">{tr(
          `Neste grupo, o lugar e as despesas de ${escolhido.name} passam para a conta de ${request.name}. Isso não pode ser desfeito.`,
          `In this group, ${escolhido.name}'s place and expenses will move to ${request.name}'s account. This can't be undone.`)}</p>}
      </>}
      <div className="linha-acoes">
        <Button pequeno variante="contorno" disabled={action.isPending || falta} onClick={() => responder(true)}>
          {escolhido ? `${tr("Aprovar como", "Approve as")} ${escolhido.name}` : tr("Aprovar", "Approve")}
        </Button>
        <Button pequeno variante="contorno" disabled={action.isPending} onClick={() => responder(false)}>{tr("Recusar", "Decline")}</Button>
      </div>
    </div>
  );
}

function GroupSettingsSheet({ aberta, aoFechar, group, excluir }: { aberta: boolean; aoFechar: () => void; group: GroupDetail; excluir: () => void }) {
  const action = useGroupAction(group.id);
  const avisar = useToast();
  const [name, setName] = useState(group.name);
  const [tipo, setTipo] = useState<string>(group.groupType);
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  const mudou = name.trim() !== group.name || tipo !== group.groupType;

  function salvar(e: FormEvent) {
    e.preventDefault();
    action.mutate(
      { tipo: "editar", body: { name, groupType: tipo, version: group.version } },
      { onSuccess: () => avisar(t.app.salvo), onError: erro },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.grupo.ajustes}>
      <div className="pilha pilha--folgada">
        <form className="pilha" onSubmit={salvar}>
          <Field rotulo={t.grupo.nome} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <div className="fichas">
            {GROUP_TYPES.map((gt) => (
              <button key={gt} type="button" className="ficha ficha--simples" aria-pressed={tipo === gt} onClick={() => setTipo(gt)}>
                {t.grupo.tipos[gt]}
              </button>
            ))}
          </div>
          <div className="linha-acoes">
            <Button type="submit" pequeno ocupado={action.isPending} disabled={!mudou || !name.trim()}>
              {t.app.salvar}
            </Button>
          </div>
        </form>

        <label className="interruptor">
          <input
            type="checkbox"
            disabled={!!group.closedAt}
            checked={group.simplifyByDefault}
            onChange={(e) =>
              action.mutate(
                { tipo: "editar", body: { simplifyByDefault: e.target.checked, version: group.version } },
                { onError: erro },
              )
            }
          />
          <span>
            <strong>{t.grupo.simplificar}</strong>
            <span className="pequeno texto-2" style={{ display: "block" }}>
              {t.grupo.simplificarAjuda}
            </span>
          </span>
        </label>

        <WhatsAppSection group={group} />
        <GroupInviteSection group={group} />

        <div className="secao">
          {group.hasActivity ? <p className="pequeno texto-2">{t.grupo.excluirBloqueado}</p> :
            <Button variante="perigo" onClick={excluir}>{t.grupo.excluir}</Button>}
        </div>
      </div>
    </Sheet>
  );
}
