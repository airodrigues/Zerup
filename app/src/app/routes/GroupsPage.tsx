import { tr } from "../../shared/locale";
import { PaymentReports } from "../ui/PaymentReports";
import { Radio, ArrowDownLeft, ArrowUpRight, Wallet, Home, Plane, Heart, PartyPopper, Plus, UserPlus, Users, UsersRound, Shapes, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { formatMoney } from "../../shared/money";
import { GROUP_TYPES, type GroupSummary, type Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { textoLiquido } from "../format";
import { InstallCard } from "../instalar";
import { PushCard } from "../push";
import { useBalances, useCreateGroup, useGroups, usePeople } from "../queries";
import { AccessCard } from "../senha";
import { t } from "../strings";
import { AddPeopleSheet } from "../ui/AddPeopleSheet";
import { Avatar, EmptyState, Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Saldos } from "../ui/ledger";
import { Sheet } from "../ui/Sheet";

export const ICONE_GRUPO: Record<string, LucideIcon> = {
  home: Home,
  trip: Plane,
  couple: Heart,
  friends: Users,
  event: PartyPopper,
  other: Shapes,
};

export function GroupIcon({ tipo }: { tipo: string }) {
  const Icone = ICONE_GRUPO[tipo] ?? Shapes;
  return (
    <span className="icone-categoria" aria-hidden="true">
      <Icone />
    </span>
  );
}

function Overview() {
  const balances = useBalances();
  if (!balances.data) return balances.isError ? <p className="aviso">{mensagemDe(balances.error)}</p> : <Loading />;
  const totals = new Map<string, { incoming: number; outgoing: number }>();
  for (const friend of balances.data.friends) {
    for (const {currency,amountMinor} of friend.balances) {
      const sums = totals.get(currency) ?? { incoming:0, outgoing:0 };
      if (amountMinor > 0) sums.incoming += amountMinor;
      else sums.outgoing -= amountMinor;
      totals.set(currency,sums);
    }
  }
  return <section className="resumo-geral">
    <div>{tr("Saldo geral", "Overall balance")} <Wallet size={20}/></div>
    {!totals.size && <h2>{tr("Tudo certo", "All settled")}</h2>}
    {Array.from(totals, ([currency,{incoming,outgoing}]) => <div key={currency}>
      <h2>{formatMoney(incoming-outgoing,currency)}</h2>
      <div className="fluxos">
        <div><ArrowDownLeft/><span>{tr("A receber", "Owed to you")}<strong>{formatMoney(incoming,currency)}</strong></span></div>
        <div><ArrowUpRight/><span>{tr("A pagar", "You owe")}<strong>{formatMoney(outgoing,currency)}</strong></span></div>
      </div>
    </div>)}
  </section>;
}

function GroupList({ groups }: { groups: GroupSummary[] }) {
  return (
    <ul className="caderneta lista-grupos">
      {groups.map((g) => (
        <li key={g.id}>
          <Link to={`/grupos/${g.id}`} className="caderneta__linha">
            <GroupIcon tipo={g.groupType} />
            <span className="caderneta__corpo">
              <span className="caderneta__titulo" style={{ display: "block" }}>
                {g.name}
              </span>
              <span className="caderneta__detalhe" style={{ display: "block" }}>
                {t.grupo.tipos[g.groupType]} · {g.memberNames.length ? t.grupo.comQuem(g.memberNames) : t.grupo.soVoce}
              </span>
            </span>
            <span className="caderneta__fim">
              <Saldos valores={g.myBalances} texto={textoLiquido} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function GroupsPage({ me }: { me: Me }) {
  const groups = useGroups();
  const [criando, setCriando] = useState(false);
  const ativos = groups.data?.groups.filter((g) => !g.archived) ?? [];
  const arquivados = groups.data?.groups.filter((g) => g.archived) ?? [];

  return (
    <>
      <header className="pagina__topo">
        <h1>{t.grupos.titulo}</h1>
        {groups.data && groups.data.groups.length > 0 && (
          <Button variante="contorno" pequeno icone={<Plus />} onClick={() => setCriando(true)}>
            {t.grupo.novo}
          </Button>
        )}
      </header>

      <Overview />
      <PaymentReports />

      {groups.isPending ? (
        <Loading />
      ) : groups.isError ? (
        <div className="pagina__bloco">
          <p className="aviso" role="alert">{mensagemDe(groups.error)}</p>
        </div>
      ) : (
        <>
          {ativos.length === 0 && arquivados.length > 0 ? (
            <p className="pagina__bloco texto-2">{tr("Todos os seus grupos estão arquivados.", "All your groups are archived.")}</p>
          ) : ativos.length === 0 ? (
            <EmptyState
              icone={<UsersRound />}
              titulo={t.grupo.vazioTitulo}
              acao={
                <Button icone={<Plus />} onClick={() => setCriando(true)}>
                  {t.grupo.novo}
                </Button>
              }
            >
              {t.grupo.vazioTexto}
            </EmptyState>
          ) : (
            <GroupList groups={ativos} />
          )}

          {groups.data.groups.length === 0 && (
            <p className="aviso-convite">
              <strong>{tr("Alguém já colocou você em um grupo?", "Did someone already add you to a group?")}</strong>{" "}
              {tr("Peça a essa pessoa o seu convite pessoal e abra o link. Se ele oferecer “Entrar como”, toque em “Já tenho conta”. O grupo e as suas despesas passam a aparecer aqui.",
                "Ask them for your personal invitation and open the link. If it offers “Continue as”, tap “I have an account”. The group and your expenses will show up here.")}
            </p>
          )}

          {arquivados.length > 0 && (
            <details className="extras-despesa pagina__bloco">
              <summary>{tr("Arquivados", "Archived")} ({arquivados.length})</summary>
              <GroupList groups={arquivados} />
            </details>
          )}

          {groups.data.deleted.length > 0 && (
            <>
              <h3 className="pagina__secao-titulo">{t.grupo.excluidos}</h3>
              <ul className="caderneta">
                {groups.data.deleted.map((g) => (
                  <li key={g.id}>
                    <Link to={`/grupos/${g.id}`} className="caderneta__linha caderneta__linha--apagada">
                      <GroupIcon tipo={g.groupType} />
                      <span className="caderneta__corpo">
                        <span className="caderneta__titulo">{g.name}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <div className="pagina__bloco"><Link className="botao botao--quieto botao--pequeno" to="/ao-vivo/nova"><Radio size={18}/>{tr("Dividir conta ao vivo","Split a bill live")}</Link></div>
      <AccessCard me={me} senao={<><InstallCard /><PushCard /></>} />
      {/* o espaço deixa o último cartão rolar para cima do botão */}
      <div className="espaco-flutuante" />
      <Link to="/despesas/nova" className="flutuante"><Plus aria-hidden="true" />{t.despesa.nova}</Link>
      <NewGroupSheet aberta={criando} aoFechar={() => setCriando(false)} />
    </>
  );
}

function NewGroupSheet({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const people = usePeople();
  const create = useCreateGroup();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [tipo, setTipo] = useState<string>("home");
  const [membros, setMembros] = useState<Set<string>>(new Set());
  const [nova, setNova] = useState(false);

  function fechar() {
    setName("");
    setTipo("home");
    setMembros(new Set());
    create.reset();
    aoFechar();
  }

  function alternar(id: string) {
    setMembros((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    create.mutate(
      { name, groupType: tipo, memberIds: [...membros] },
      {
        onSuccess: (res) => {
          fechar();
          navigate(`/grupos/${res.group.id}`);
        },
      },
    );
  }

  return (
    <>
    <Sheet aberta={aberta} aoFechar={fechar} titulo={t.grupo.novo}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {create.isError && <p className="aviso" role="alert">{mensagemDe(create.error)}</p>}
        <Field
          rotulo={t.grupo.nome}
          placeholder={t.grupo.nomeExemplo}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
        />
        <div className="secao">
          <span className="secao__titulo">{t.grupo.tipo}</span>
          <div className="fichas">
            {GROUP_TYPES.map((g) => (
              <button
                key={g}
                type="button"
                className="ficha ficha--simples"
                aria-pressed={tipo === g}
                onClick={() => setTipo(g)}
              >
                {t.grupo.tipos[g]}
              </button>
            ))}
          </div>
        </div>
        <div className="secao">
          <span className="secao__titulo">{t.grupo.quemEntra}</span>
          <p className="texto-2 pequeno">{people.data && people.data.length > 0 ? t.grupo.quemEntraAjuda : t.grupo.semAmigos}</p>
          <div className="fichas">
            {(people.data ?? []).map((p) => (
              <button key={p.id} type="button" className="ficha" aria-pressed={membros.has(p.id)} onClick={() => alternar(p.id)}>
                <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                {p.name}
              </button>
            ))}
            <button type="button" className="ficha ficha--acao" onClick={() => setNova(true)}>
              <UserPlus aria-hidden="true" width={18} height={18} />
              {t.grupo.pessoaNova}
            </button>
          </div>
        </div>
        <Button type="submit" largo ocupado={create.isPending} disabled={!name.trim()}>
          {t.grupo.criar}
        </Button>
      </form>
    </Sheet>
    {/* quem é adicionado por aqui já entra marcado no grupo */}
    <AddPeopleSheet
      aberta={nova}
      aoFechar={() => setNova(false)}
      aoAdicionar={(pessoas) => setMembros((atual) => new Set([...atual, ...pessoas.map((x) => x.id)]))}
    />
    </>
  );
}
