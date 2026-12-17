import { Closing, PixSheet } from "./Pix";
import { Activity, ArrowLeft, ArrowRight, ChartColumn, ChevronDown, Download, Ellipsis, Flag, HandCoins, Luggage, MessageCircle, Plus, Radio, Settings2, Trash2, UserPlus } from "lucide-react";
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
      <Link className="botao botao--quieto" to="/grupos"><ArrowLeft /> Grupos</Link>
      <h1>{g.name}</h1>
      <div className="faixa">
        <span>{t.grupo.excluido}</span>
        <Button pequeno ocupado={action.isPending}
          onClick={() => action.mutate({ tipo: "restaurar" }, { onError: (err) => avisar(mensagemDe(err), { erro: true }) })}>
          {t.grupo.restaurar}
        </Button>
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
  const showPix = (d: DebtDto) => !!g.closedAt && d.currency === "BRL" && (me.id === d.from || me.id === d.to);
  const [day, setDay] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const join = useGroupAction(g.id);
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [invite, setInvite] = useState(false);
  const [people, setPeople] = useState(false);
  const [review, setReview] = useState(false);
  const [payment, setPayment] = useState<AcertoSugerido | null>(null);
  const names = new Map(g.members.map((m) => {
    const first = primeiroNome(m.name);
    const repeated = g.members.some((p) => p.id !== m.id && primeiroNome(p.name) === first);
    return [m.id, m.id === me.id ? "você" : repeated ? m.name : first];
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

  function switchTab(next: typeof tab, date: string | null = null) {
    setDay(date);
    setTab(next);
  }
  function register(d?: DebtDto) {
    setReview(false);
    const from = d?.from ?? (g.observer ? g.members[0]?.id : me.id);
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
      {g.debts.length === 0 && <p className="texto-2">Não há acertos pendentes.</p>}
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
        <Link to="/grupos" aria-label="Meus grupos" className="botao-icone"><ArrowLeft /></Link>
        <h1><Link to="/grupos"><span>{g.name}</span><ChevronDown size={16} /></Link></h1>
        <ThemeToggle />
        <IconButton rotulo="Opções do grupo" onClick={() => setMenu(true)}><Ellipsis /></IconButton>
      </header>

      {layout === "comanda" ? (
        expenses.data && (
          <GroupComandaCard
            group={g}
            me={me}
            list={expenses.data}
            members={() => setPeople(true)}
            openSaldo={() => switchTab(mine.length > 0 ? "Acertos" : "Saldos")}
            onJoin={() => setJoining(true)}
          />
        )
      ) : (
        <>
          {expenses.data && <GroupChart group={g} me={me} list={expenses.data} members={() => setPeople(true)}
            day={day} select={(date) => switchTab("Despesas", date)} />}
          {g.observer ? <div className="admin-grupo">
            <div><strong>Administrador</strong><small>Fora do rateio</small></div>
            <Button pequeno variante="contorno" onClick={() => setJoining(true)}>Entrar no grupo</Button>
          </div> : <MyBalance group={g} open={() => switchTab("Saldos")} />}
        </>
      )}
      <nav className="pulso__abas" aria-label="Resumo do grupo">
        {tabs.map((label) => <button key={label} aria-pressed={tab === label} onClick={() => switchTab(label)}>{label}</button>)}
      </nav>
      {expenses.isPending && <Loading />}
      {expenses.isError && <p role="alert" className="aviso">{mensagemDe(expenses.error)}</p>}
      {tab === "Despesas" && expenses.data && <DailyExpenses groupId={g.id} list={expenses.data} day={day} clear={() => setDay(null)} me={me.id} />}
      {tab === "Saldos" && (
        <section className="dia">
          <header className="parciais"><h3>{g.closedAt ? "Saldos finais" : "Saldos parciais"}</h3>
            <Link to={`/grupos/${g.id}/totais`}><ChartColumn size={16} /> {t.totais.botao}</Link>
          </header>
          {[...g.members].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id)).map((m) => {
            const parts = me.isOwner || m.id === me.id ? g.debts.filter(involves(m.id)) : [];
            const row = <>
                <Avatar nome={m.name} id={m.id} />
                <div>
                  <div className="saldo-linha">
                    <strong>{m.id === me.id ? "Você" : m.name}</strong>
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
            return g.observer ? <div className="saldo-pessoa" key={m.id}>{row}</div> :
              <Link className="saldo-pessoa" key={m.id} to={m.id === me.id ? "/conta" : `/amigos/${m.id}`}>{row}</Link>;
          })}
        </section>
      )}
      {tab === "Acertos" && (
        <section className="dia">
          {g.observer ? <>
            <h3>Acertos do grupo</h3>
            {transfers(g.debts)}
          </> : <>
          <h3>{g.closedAt ? "Conta encerrada · Seus acertos" : "Seus acertos"}</h3>
          {mine.length ? transfers(mine) : <p className="texto-2">{g.hasPending ? "Você está em dia." : "Todos estão em dia."}</p>}
          {others.length > 0 && <details className="outros-acertos">
            <summary>Outros acertos do grupo ({others.length})</summary>
            {transfers(others)}
          </details>}
          </>}
          {!g.closedAt && g.members.length > 1 && <Button variante="quieto" pequeno icone={<HandCoins />} onClick={() => register()}>Registrar outro pagamento</Button>}
          {recorded.length > 0 && expenses.data && <>
            <h3>Acertos registrados</h3>
            <ExpenseRows expenses={recorded} people={expenses.data.people} me={me.id} />
          </>}
          {expenses.data?.truncated && <p className="pequeno texto-2">{t.despesa.cortada}</p>}
        </section>
      )}

      <nav className="pulso__acoes" aria-label="Atalhos">
        <Link to="/grupos"><Luggage />Grupos</Link>
        {g.closedAt ? <button className="botao" onClick={() => switchTab("Acertos")}><HandCoins />Acertos</button> : <Link className="botao" to={`/despesas/nova?grupo=${g.id}`}><Plus />Nova despesa</Link>}
        <button disabled={!g.closedAt && !expenses.data?.expenses.length} onClick={() => setReview(true)}><Flag />{!g.canClose ? "Resumo" : g.closedAt ? "Reabrir" : "Encerrar"}</button>
      </nav>

      <Sheet aberta={joining && g.observer} aoFechar={() => setJoining(false)} titulo="Entrar no grupo?">
        <div className="pilha pilha--folgada">
          <p>Você entrará em <strong>{g.name}</strong> como participante e poderá fazer parte das próximas divisões. As despesas anteriores continuam iguais.</p>
          <Button largo ocupado={join.isPending} onClick={() => join.mutate({ tipo: "adicionar", personId: me.id }, {
            onSuccess: () => { setJoining(false); toast("Você entrou no grupo."); },
            onError: err => toast(mensagemDe(err), { erro: true }),
          })}>Confirmar entrada</Button>
        </div>
      </Sheet>
      <Sheet aberta={review} aoFechar={() => setReview(false)} titulo={g.closedAt ? "Conta encerrada" : g.canClose ? "Conferir fechamento" : "Resumo do grupo"}>
        <div className="pilha pilha--folgada">
          <p>{me.isOwner ? "Acertos do grupo" : "Seus acertos em"} <strong>{g.name}</strong></p>
          {!g.hasPending ? <p>Todos estão em dia.</p> : !g.debts.length && <p>Você está em dia. Há acertos pendentes entre outros integrantes.</p>}
          {g.debts.map(d => <div className="saldo-linha" key={d.from+d.to+d.currency}>
            <span>{d.from === me.id ? "Você" : names.get(d.from)} → {names.get(d.to)}</span>
            <b>{formatMoney(d.amount, d.currency)}</b>
          </div>)}
          <Closing group={g} done={() => { setReview(false); switchTab(g.closedAt ? "Despesas" : "Acertos"); }} />
        </div>
      </Sheet>
      <Sheet aberta={menu} aoFechar={() => setMenu(false)} titulo={g.name}>
        <div className="pulso__menu">
          <button onClick={() => { setMenu(false); setInvite(true); }}><MessageCircle />Convidar amigo</button>
          <button onClick={() => { setMenu(false); setPeople(true); }}><UserPlus />Participantes</button>
          <button onClick={() => { setMenu(false); setSettings(true); }}><Settings2 />{t.grupo.ajustes}</button>
          {!g.hasActivity && <button style={{ color: "var(--pagar)" }} onClick={confirmDeletion}><Trash2 />{t.grupo.excluir}</button>}
          <Link to={`/ao-vivo/nova?grupo=${g.id}`}><Radio />{t.aoVivo.botao}</Link>
          <Link to={`/grupos/${g.id}/totais`}><ChartColumn />{t.totais.botao}</Link>
          {g.whatsappUrl && <a href={g.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle />{t.whatsapp.abrirGrupo}</a>}
          <Link to="/atividade"><Activity />Atividade</Link>
          <a href={`/api/groups/${g.id}/export.csv`} download><Download />{t.exportar.botao}</a>
        </div>
        <NotesBlock group={g} />
      </Sheet>
      {pix && <PixSheet group={g} me={me.id} debt={pix} close={() => setPix(null)} register={() => { setPix(null); register(pix); }} />}
      <SettleSheet participante={me.isOwner ? undefined : me.id} direto={!!payment?.amountMinor} aberta={!!payment} aoFechar={() => setPayment(null)} pessoas={g.members} sugestao={payment} moedaPadrao={me.defaultCurrency} />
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
      avisar("Grupo excluído.");
      navigate("/grupos", { replace: true });
    } catch {
      // A folha exibe o erro da operação.
    }
  }
  return (
    <Sheet aberta aoFechar={close} titulo="Excluir grupo?">
      <div className="pilha pilha--folgada">
        <p><strong>{group.name}</strong> · {group.memberCount === 1 ? (group.observer ? "1 participante" : "Só você") : `${group.memberCount} participantes`}</p>
        <p>{group.hasActivity ? t.grupo.excluirBloqueado : t.grupo.excluirAviso}</p>
        {action.isError && <p className="aviso" role="alert">{mensagemDe(action.error)}</p>}
        {!group.hasActivity && <Button largo variante="perigo" ocupado={action.isPending} onClick={excluir}>{t.grupo.excluir}</Button>}
        <Button largo variante="quieto" disabled={action.isPending} onClick={close}>Cancelar</Button>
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
      avisar(leaving ? "Você saiu do grupo." : `${primeiroNome(removing.name)} saiu do grupo.`);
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
          <Button largo icone={<UserPlus />} onClick={() => setInvite(null)}>Convidar amigo</Button>
          <ul className="divisao">
            {group.members.map((m) => (
              <li key={m.id} className="divisao__linha">
                <Avatar nome={m.name} id={m.id} tamanho="pequeno" />
                <div className="divisao__nome participante">
                  {m.id === me.id ? `${m.name} (você)` : group.observer ? m.name : <Link to={`/amigos/${m.id}`}>{m.name}</Link>}
                  {m.id !== me.id && m.phone && (
                    <button type="button" onClick={() => setInvite(m)}>
                      <MessageCircle size={15} />
                      {m.registrationStatus === "confirmed" ? "Enviar grupo" :
                        group.pendingInviteIds?.includes(m.id) ? "Ver convite" : "Convidar"}
                    </button>
                  )}
                </div>
                {m.hasActivity ? (
                  <span className="pequeno texto-2">Com lançamentos</span>
                ) : group.memberCount > 1 && (
                  <Button variante="quieto" pequeno disabled={action.isPending}
                    onClick={() => { action.reset(); setRemovingId(m.id); }}>
                    {m.id === me.id ? t.grupo.sair : t.grupo.remover}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {group.hasActivity && <p className="pequeno texto-2">Só pode sair quem não participa de despesas ou acertos neste grupo.</p>}

          <div className="secao">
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
                Adicionar sem convite
              </button>
            </div>
            <p className="pequeno texto-2">{t.grupo.semContaAjuda}</p>
          </div>
        </div>
      </Sheet>
      {removing && <Sheet aberta aoFechar={() => setRemovingId(null)} titulo={leaving ? "Sair do grupo?" : "Remover participante?"}>
        <div className="pilha pilha--folgada">
          <p>{leaving ? "Você" : <strong>{removing.name}</strong>} vai sair de <strong>{group.name}</strong>. O grupo continuará aberto para os demais participantes.</p>
          {group.pendingInviteIds.includes(removing.id) && <p>O convite pendente será cancelado.</p>}
          {group.defaultSplit && splitUserIds(group.defaultSplit).includes(removing.id) &&
            <p>A divisão padrão inclui essa pessoa e será redefinida. As despesas anteriores serão mantidas.</p>}
          {action.isError && <p className="aviso" role="alert">{mensagemDe(action.error)}</p>}
          <Button largo variante="perigo" ocupado={action.isPending} disabled={removing.hasActivity || group.memberCount <= 1}
            onClick={remover}>{leaving ? t.grupo.sair : "Remover do grupo"}</Button>
          <Button variante="quieto" largo disabled={action.isPending} onClick={() => setRemovingId(null)}>Cancelar</Button>
        </div>
      </Sheet>}
      {invite !== undefined && <PersonalInviteSheet group={group} person={invite} close={() => setInvite(undefined)} />}
      {/* pessoa cadastrada por aqui já entra no grupo */}
      <AddPeopleSheet aberta={nova} aoFechar={() => setNova(false)} aoAdicionar={(novas) => void incluir(novas.map((p) => p.id))} />
    </>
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
