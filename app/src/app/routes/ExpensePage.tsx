import { tr } from "../../shared/locale";
import { ArrowLeft, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { categoryOf } from "../../shared/categories";
import { whatsappShareLink } from "../../shared/invite-text";
import { formatMoney } from "../../shared/money";
import type { Me } from "../../shared/schemas";
import { expenseShareText } from "../../shared/whatsapp";
import { mensagemDe } from "../api";
import { dataLonga, instante } from "../format";
import { useActivity, useExpense, useExpenseDeletion, useGroups, useMarkActivityRead } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState, Loading, useToast } from "../ui/bits";
import { Button, classeBotao, IconButton } from "../ui/Button";
import { Comments } from "../ui/Comments";
import { Receipt } from "../ui/Receipt";
import { CategoryIcon, MinhaParte } from "../ui/ledger";

export function ExpensePage({ me }: { me: Me }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const query = useExpense(id);
  const groups = useGroups();
  const deletion = useExpenseDeletion(id);
  const activity = useActivity();
  const marcar = useMarkActivityRead();
  const avisar = useToast();
  const temNaoLida = Boolean(id && activity.data?.items.some((i) => !i.read && i.expenseId === id));

  useEffect(() => {
    if (temNaoLida && !marcar.isPending) marcar.mutate({ expenseId: id });
  }, [temNaoLida, id]);

  if (query.isPending) return <Loading />;
  if (query.isError) {
    return (
      <EmptyState titulo={mensagemDe(query.error)}>
        <Link to="/amigos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  const { expense: e, people } = query.data;
  const nomes = new Map(people.map((p) => [p.id, p]));
  const nome = (uid: string) => (uid === me.id ? t.despesa.voce : (nomes.get(uid)?.name ?? "?"));
  const grupo = e.groupId ? (groups.data?.groups.find((g) => g.id === e.groupId) ?? groups.data?.deleted.find((g) => g.id === e.groupId)) : null;
  const dinheiro = (n: number) => formatMoney(n, e.currencyCode);
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  const pagador = e.shares.find((s) => s.paidMinor > 0)?.userId ?? "";
  const recebedor = e.shares.find((s) => s.owedMinor > 0)?.userId ?? "";

  return (
    <>
      <div className="topo-interno">
        <IconButton rotulo={t.amigo.voltar} onClick={() => navigate(e.groupId ? `/grupos/${e.groupId}` : "/amigos")}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <span className="topo-interno__titulo" />
        {!e.deletedAt && !e.isPayment && (
          <Link className={classeBotao({ variante: "quieto", pequeno: true })} to={`/despesas/${e.id}/editar`}>
            <span className="botao__icone" aria-hidden="true">
              <Pencil />
            </span>
            {t.despesa.editar.replace(" despesa", "")}
          </Link>
        )}
        {!e.deletedAt && (!e.isPayment || e.createdBy === me.id) && (
          <Button
            variante="quieto"
            pequeno
            icone={<Trash2 />}
            ocupado={deletion.isPending}
            onClick={() => deletion.mutate(true, { onSuccess: () => avisar(t.despesa.excluida), onError: erro })}
          >
            {t.despesa.excluir}
          </Button>
        )}
      </div>

      {e.deletedAt && (!e.isPayment || e.createdBy === me.id) && (
        <div className="faixa">
          <span>{t.despesa.excluidaAviso}</span>
          <Button
            pequeno
            ocupado={deletion.isPending}
            onClick={() => deletion.mutate(false, { onSuccess: () => avisar(t.despesa.restaurada), onError: erro })}
          >
            {t.despesa.restaurar}
          </Button>
        </div>
      )}

      <div className="despesa-topo">
        <div style={{ display: "flex", alignItems: "center", gap: "var(--e3)" }}>
          <CategoryIcon categoryId={e.categoryId} acerto={e.isPayment} />
          <div>
            <h1 style={{ fontSize: "1.5rem" }}>{e.isPayment ? t.acerto.linha(nome(pagador), nome(recebedor).toLowerCase() === tr("você", "you") ? tr("você", "you") : nome(recebedor)) : e.description}</h1>
            <p className="texto-2 pequeno">
              {e.isPayment ? "" : `${categoryOf(e.categoryId).name}, `}
              {dataLonga(e.date)}
              {grupo ? `, ${grupo.name}` : ""}
            </p>
          </div>
        </div>
        <p className="despesa-topo__valor">{dinheiro(e.costMinor)}</p>
        {!e.isPayment && (
          <p>
            <MinhaParte expense={e} me={me.id} />
          </p>
        )}
      </div>

      {!e.isPayment && (
        <ul className="caderneta">
          {e.shares.map((s) => {
            const p = nomes.get(s.userId);
            return (
              <li key={s.userId} className="caderneta__linha">
                <Avatar nome={p?.name ?? "?"} id={s.userId} />
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo" style={{ display: "block" }}>
                    {nome(s.userId)}
                  </span>
                  <span className="caderneta__detalhe" style={{ display: "block" }}>
                    {[s.paidMinor > 0 && t.despesa.detalhePagou(dinheiro(s.paidMinor)), s.owedMinor > 0 && t.despesa.detalheDeve(dinheiro(s.owedMinor))]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {e.repeatInterval !== "never" && e.nextRepeatDate && (
        <p className="pagina__bloco pequeno texto-2">{t.repetir.proxima(t.repetir.opcoes[e.repeatInterval]!, dataLonga(e.nextRepeatDate))}</p>
      )}
      {e.repeatOf && (
        <p className="pagina__bloco pequeno texto-2">
          {t.repetir.gerada} <Link to={`/despesas/${e.repeatOf}`}>{t.repetir.verOrigem}</Link>
        </p>
      )}

      {e.split?.type === "itemized" && (
        <>
          <h3 className="pagina__secao-titulo">{t.aoVivo.conta}</h3>
          <ul className="caderneta">
            {e.split.items.map((item) => (
              <li key={item.id} className="caderneta__linha">
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo" style={{ display: "block" }}>
                    {item.name}
                  </span>
                  <span className="caderneta__detalhe" style={{ display: "block" }}>
                    {item.claimedBy.map((u) => nome(u)).join(", ")}
                  </span>
                </span>
                <span className="caderneta__fim">{dinheiro(item.amountMinor)}</span>
              </li>
            ))}
            {e.split.adjustments.map((a) => (
              <li key={a.id} className="caderneta__linha">
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo">{a.name}</span>
                </span>
                <span className="caderneta__fim">{dinheiro(a.amountMinor)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {e.notes && (
        <div className="pagina__bloco">
          <p className="nota">{e.notes}</p>
        </div>
      )}

      <p className="pagina__bloco pequeno texto-2">{t.despesa.lancadaPor(nome(e.createdBy), instante(e.createdAt))}</p>

      {!e.isPayment && !e.deletedAt && (
        <div className="pagina__bloco linha-acoes">
          <a
            className={classeBotao({ variante: "whatsapp" })}
            target="_blank"
            rel="noopener noreferrer"
            href={whatsappShareLink(
              expenseShareText({
                description: e.description,
                total: dinheiro(e.costMinor),
                date: dataLonga(e.date),
                groupName: grupo?.name ?? null,
                payers: e.shares.filter((s) => s.paidMinor > 0).map((s) => nomes.get(s.userId)?.name ?? "?"),
                parts: e.shares
                  .filter((s) => s.owedMinor > 0)
                  .map((s) => ({ name: nomes.get(s.userId)?.name ?? "?", owed: dinheiro(s.owedMinor) })),
                url: `${location.origin}/despesas/${e.id}`,
              }),
            )}
          >
            <span className="botao__icone" aria-hidden="true">
              <MessageCircle />
            </span>
            {t.whatsapp.enviar}
          </a>
        </div>
      )}

      {!e.isPayment && (e.createdBy === me.id || e.shares.some(s => s.userId === me.id)) && <Receipt expenseId={e.id} temRecibo={e.hasReceipt} versao={e.updatedAt} bloqueado={e.deletedAt !== null} />}

      {!!query.data.history?.length && <details className="pagina__bloco">
        <summary>{tr("Histórico de correções (", "Edit history (")}{query.data.history.length})</summary>
        {query.data.history.map(h => <p key={h.version}>{h.name} · {instante(h.at)} {tr("· Antes da correção,", "· Previously,")} {h.previous.description} {tr("em", "on")} {h.previous.date} {tr("por", "by")} {formatMoney(h.previous.costMinor, h.previous.currency)}</p>)}
      </details>}
      <Comments expenseId={e.id} me={me.id} />
    </>
  );
}
