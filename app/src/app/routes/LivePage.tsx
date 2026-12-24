import { tr } from "../../shared/locale";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, MessageCircle, Plus, Trash2, UserPlus } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { whatsappShareLink } from "../../shared/invite-text";
import { billTotal, computeItemized, subtotals } from "../../shared/itemized";
import type { LiveServerMessage, LiveState } from "../../shared/live";
import { allocate, formatMoney, parseMoney } from "../../shared/money";
import type { Me } from "../../shared/schemas";
import { api, mensagemDe } from "../api";
import { copiarTexto } from "../copiar";
import { primeiroNome } from "../format";
import { chaveLive, useCloseLive, useLive, useLiveAction } from "../queries";
import { t } from "../strings";
import { Avatar, Comanda, EmptyState, Loading, useToast } from "../ui/bits";
import { Button, classeBotao, IconButton } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { Sheet } from "../ui/Sheet";

/** Mantém o WebSocket da sessão aberto e joga cada estado recebido no cache. */
function useLiveSocket(id: string): boolean {
  const qc = useQueryClient();
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let tentativa = 0;
    let fechado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const conectar = () => {
      if (fechado) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${location.host}/api/live/${id}/ws`);
      ws.onopen = () => {
        tentativa = 0;
        setConectado(true);
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 25_000);
      };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        try {
          const msg = JSON.parse(String(ev.data)) as LiveServerMessage;
          if (msg.type === "state") qc.setQueryData(chaveLive(id), msg.state);
          else void qc.invalidateQueries({ queryKey: chaveLive(id) });
        } catch {
          /* mensagem que não é estado */
        }
      };
      ws.onclose = () => {
        setConectado(false);
        clearInterval(ping);
        // tenta de novo com espera crescente; enquanto isso a página consulta por HTTP
        if (!fechado) timer = setTimeout(conectar, Math.min(1000 * 2 ** tentativa++, 15_000));
      };
      ws.onerror = () => ws?.close();
    };
    conectar();

    return () => {
      fechado = true;
      clearTimeout(timer);
      clearInterval(ping);
      ws?.close();
    };
  }, [id, qc]);

  return conectado;
}

/** Quanto cada pessoa pagaria se a conta fechasse agora; itens sem dono ficam de fora. */
function parciais(state: LiveState): Record<string, number> {
  const fechado = computeItemized(state.items, state.adjustments);
  if (fechado.ok) return fechado.owed;
  const base = subtotals(state.items);
  const ids = Object.keys(base).sort();
  const extra = state.adjustments.reduce((s, a) => s + a.amountMinor, 0);
  const consumido = ids.reduce((s, u) => s + base[u]!, 0);
  const totalItens = state.items.reduce((s, i) => s + i.amountMinor, 0);
  // os ajustes entram na proporção do que já foi marcado
  const parte = totalItens > 0 ? Math.round((extra * consumido) / totalItens) : 0;
  const rateio = allocate(
    parte,
    ids.map((u) => base[u]!),
  );
  return Object.fromEntries(ids.map((u, i) => [u, base[u]! + rateio[i]!]));
}

export function LivePage({ me }: { me: Me }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const conectado = useLiveSocket(id);
  const live = useLive(id, conectado);
  const action = useLiveAction(id);
  const close = useCloseLive(id);
  const avisar = useToast();
  const [selectedPerson, setComoQuem] = useState(me.id);
  const [guestUrl, setGuestUrl] = useState("");
  const [issuing, setIssuing] = useState(false);
  async function guestLink(seat: string, revoke: boolean) {
    setIssuing(true);
    try {
      const reply = await api<{ token?: string }>("/guest/link", { body: { id, seat, revoke } });
      if (reply.token) {
        setGuestUrl(location.origin + "/mesa#" + reply.token);
        setChamando(true);
      } else avisar(tr("Link revogado", "Link revoked"));
    } catch (e) {
      avisar(mensagemDe(e), { erro: true });
    } finally {
      setIssuing(false);
    }
  }
  const [chamando, setChamando] = useState(false);
  const [novaPessoa, setNovaPessoa] = useState(false);
  const [novoItem, setNovoItem] = useState(false);
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  if (live.isPending) return <Loading />;
  if (live.isError) {
    return (
      <EmptyState titulo={t.aoVivo.expirou}>
        <Link to="/amigos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  const s = live.data;
  const comoQuem = s.participants.some((p) => p.id === selectedPerson)
    ? selectedPerson
    : (s.participants[0]?.id ?? "");
  const criador = s.creatorId === me.id;
  const nomes = new Map(s.participants.map((p) => [p.id, p.name]));
  const dinheiro = (n: number) => formatMoney(n, s.currencyCode);
  const soltos = s.items.filter((i) => i.claimedBy.length === 0).length;
  const porPessoa = parciais(s);
  const total = billTotal(s.items, s.adjustments);
  const url = `${location.origin}/ao-vivo/${s.id}`;

  if (s.closedExpenseId) {
    return (
      <EmptyState
        titulo={t.aoVivo.fechada}
        acao={
          <Link className={classeBotao()} to={`/despesas/${s.closedExpenseId}`}>
            {t.aoVivo.verDespesa}
          </Link>
        }
      >
        {s.title}, {dinheiro(total)}
      </EmptyState>
    );
  }

  return (
    <>
      <div className="topo-interno">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate(s.groupId ? `/grupos/${s.groupId}` : "/amigos")}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <span className="topo-interno__titulo" />
        <span className={conectado ? "sinal sinal--ok" : "sinal"}>
          {conectado ? t.aoVivo.botao : t.aoVivo.semSinal}
        </span>
      </div>

      <div className="despesa-topo">
        <h1>{s.title}</h1>
        <p className="despesa-topo__valor">{dinheiro(total)}</p>
        <div className="linha-acoes">
          <Button variante="whatsapp" pequeno icone={<MessageCircle />} onClick={() => setChamando(true)}>
            {t.aoVivo.compartilhar}
          </Button>
          {criador && (
            <>
              <Button variante="contorno" pequeno icone={<UserPlus />} onClick={() => setNovaPessoa(true)}>
                {t.aoVivo.adicionarPessoa}
              </Button>
              <Button variante="contorno" pequeno icone={<Plus />} onClick={() => setNovoItem(true)}>
                {t.aoVivo.adicionarItem}
              </Button>
            </>
          )}
        </div>
      </div>

      {criador && (
        <div className="pagina__bloco secao">
          <span className="secao__titulo">{t.aoVivo.marcandoPor}</span>
          <div className="fichas">
            {s.participants.map((p) => (
              <button
                key={p.id}
                type="button"
                className="ficha"
                aria-pressed={comoQuem === p.id}
                onClick={() => setComoQuem(p.id)}
              >
                <Avatar nome={p.name} id={p.id} tamanho="pequeno" />
                {p.id === me.id ? t.despesa.voce : primeiroNome(p.name)}
              </button>
            ))}
          </div>
          {comoQuem !== me.id && (
            <details className="extras-despesa">
              <summary>
                {tr("Convidar sem conta", "Invite without an account")} · {nomes.get(comoQuem)}
              </summary>
              <p className="pequeno">
                {tr(
                  "Só para participantes sem conta. Quem receber o link poderá marcar itens por essa pessoa por até 4 horas. Gerar um novo link invalida o anterior.",
                  "Only for people without accounts. Anyone with this link can claim their items for up to 4 hours. A new link replaces the previous one.",
                )}
              </p>
              <div className="linha-acoes">
                <Button disabled={issuing} onClick={() => guestLink(comoQuem, false)}>
                  {tr("Gerar QR Code", "Create QR code")}
                </Button>
                <Button disabled={issuing} variante="contorno" onClick={() => guestLink(comoQuem, true)}>
                  {tr("Revogar link", "Revoke link")}
                </Button>
              </div>
            </details>
          )}
        </div>
      )}

      <h3 className="pagina__secao-titulo">{t.aoVivo.marque}</h3>
      <ul className="caderneta">
        {s.items.map((item) => {
          const meu = item.claimedBy.includes(comoQuem);
          return (
            <li key={item.id} style={{ display: "flex", alignItems: "stretch" }}>
              <button
                type="button"
                className={item.claimedBy.length === 0 ? "item-vivo item-vivo--solto" : "item-vivo"}
                aria-pressed={meu}
                onClick={() =>
                  action.mutate(
                    { tipo: "marcar", itemId: item.id, userId: comoQuem === me.id ? undefined : comoQuem, on: !meu },
                    { onError: erro },
                  )
                }
              >
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo caderneta__titulo--livre">{item.name}</span>
                  {item.claimedBy.length === 0 ? (
                    <span className="caderneta__detalhe tom-pagar">{t.aoVivo.ninguem}</span>
                  ) : (
                    <span className="item-vivo__quem">
                      {item.claimedBy.map((u) => (
                        <Avatar key={u} nome={nomes.get(u) ?? "?"} id={u} tamanho="pequeno" />
                      ))}
                    </span>
                  )}
                </span>
                <span className="item-vivo__valor">{dinheiro(item.amountMinor)}</span>
              </button>
              {criador && (
                <IconButton
                  rotulo={`${t.aoVivo.removerItem}: ${item.name}`}
                  onClick={() => action.mutate({ tipo: "removerItem", itemId: item.id }, { onError: erro })}
                >
                  <Trash2 aria-hidden="true" width={18} height={18} />
                </IconButton>
              )}
            </li>
          );
        })}
        {s.adjustments.map((a) => (
          <li key={a.id} className="caderneta__linha">
            <span className="caderneta__corpo">
              <span className="caderneta__titulo">{a.name}</span>
            </span>
            <span className="item-vivo__valor">{dinheiro(a.amountMinor)}</span>
          </li>
        ))}
      </ul>

      <div className="pagina__bloco">
        <Comanda>
          <p className="comanda__titulo">{t.aoVivo.porPessoa}</p>
          {s.participants.map((p) => (
            <div key={p.id} className="comanda__linha">
              <span>{p.id === me.id ? t.despesa.voce : p.name}</span>
              <strong>{dinheiro(porPessoa[p.id] ?? 0)}</strong>
            </div>
          ))}
        </Comanda>
      </div>

      <div className="ao-vivo-rodape">
        <span className={soltos === 0 ? "saldo tom-receber" : "saldo tom-pagar"} role="status">
          {soltos === 0 ? t.aoVivo.tudoMarcado : t.aoVivo.faltam(soltos)}
        </span>
        {criador ? (
          <Button
            largo
            ocupado={close.isPending}
            disabled={soltos > 0}
            onClick={() =>
              close.mutate(undefined, {
                onSuccess: (res) => navigate(`/despesas/${res.expenseId}`, { replace: true }),
                onError: erro,
              })
            }
          >
            {t.aoVivo.fechar}
          </Button>
        ) : (
          <p className="pequeno texto-2">{t.aoVivo.soCriador(primeiroNome(nomes.get(s.creatorId) ?? ""))}</p>
        )}
      </div>

      <ShareSheet
        key={guestUrl || url}
        aberta={chamando}
        aoFechar={() => {
          setChamando(false);
          setGuestUrl("");
        }}
        titulo={s.title}
        url={guestUrl || url}
      />
      <PersonSheet aberta={novaPessoa} aoFechar={() => setNovaPessoa(false)} liveId={id} />
      <ItemSheet aberta={novoItem} aoFechar={() => setNovoItem(false)} liveId={id} moeda={s.currencyCode} />
    </>
  );
}

function ShareSheet({
  aberta,
  aoFechar,
  titulo,
  url,
}: {
  aberta: boolean;
  aoFechar: () => void;
  titulo: string;
  url: string;
}) {
  const avisar = useToast();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    QRCode.toDataURL(url, { margin: 1, width: 440, color: { dark: "#14213d", light: "#ffffff" } })
      .then((d) => vivo && setQr(d))
      .catch(() => vivo && setQr(null));
    return () => {
      vivo = false;
    };
  }, [url]);

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.aoVivo.compartilhar}>
      <div className="pilha pilha--folgada">
        <p className="texto-2">
          {url.includes("/mesa#")
            ? tr(
                "Link individual. Compartilhe somente com a pessoa selecionada.",
                "Private link. Share only with the selected guest.",
              )
            : t.aoVivo.compartilharAjuda}
        </p>
        {qr && <img className="qr" src={qr} alt={t.conviteGrupo.qrAlt} width={220} height={220} />}
        <div className="pilha">
          <a
            className={classeBotao({ variante: "whatsapp", largo: true })}
            href={whatsappShareLink(t.aoVivo.texto(titulo, url))}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="botao__icone" aria-hidden="true">
              <MessageCircle />
            </span>
            {t.whatsapp.enviar}
          </a>
          <Button
            variante="quieto"
            largo
            icone={<Copy />}
            onClick={async () => {
              if (await copiarTexto(url)) avisar(t.amigos.linkCopiado);
              else avisar(t.amigos.naoCopiou, { erro: true });
            }}
          >
            {t.amigos.copiarLink}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function PersonSheet({ aberta, aoFechar, liveId }: { aberta: boolean; aoFechar: () => void; liveId: string }) {
  const action = useLiveAction(liveId);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  function enviar(e: FormEvent) {
    e.preventDefault();
    action.mutate(
      { tipo: "pessoa", name, phone: phone.trim() || undefined },
      {
        onSuccess: () => {
          setName("");
          setPhone("");
          action.reset();
          aoFechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.aoVivo.adicionarPessoa}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {action.isError && (
          <p className="aviso" role="alert">
            {mensagemDe(action.error)}
          </p>
        )}
        <div className="pilha">
          <Field rotulo={t.campos.nome} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <PhoneField rotulo={t.amigos.celularOpcional} valor={phone} aoMudar={setPhone} />
        </div>
        <Button type="submit" largo ocupado={action.isPending} disabled={!name.trim()}>
          {t.amigos.adicionarBotao}
        </Button>
      </form>
    </Sheet>
  );
}

function ItemSheet({
  aberta,
  aoFechar,
  liveId,
  moeda,
}: {
  aberta: boolean;
  aoFechar: () => void;
  liveId: string;
  moeda: string;
}) {
  const action = useLiveAction(liveId);
  const [name, setName] = useState("");
  const [valor, setValor] = useState("");
  const minor = parseMoney(valor, moeda);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!minor) return;
    action.mutate(
      { tipo: "item", name, amountMinor: minor },
      {
        onSuccess: () => {
          setName("");
          setValor("");
          action.reset();
          aoFechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.aoVivo.adicionarItem}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {action.isError && (
          <p className="aviso" role="alert">
            {mensagemDe(action.error)}
          </p>
        )}
        <div className="pilha">
          <Field rotulo={t.aoVivo.item} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <Field
            rotulo={t.despesa.valor}
            inputMode="decimal"
            placeholder="0,00"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </div>
        <Button type="submit" largo ocupado={action.isPending} disabled={!name.trim() || !minor}>
          {t.aoVivo.adicionarItem}
        </Button>
      </form>
    </Sheet>
  );
}
