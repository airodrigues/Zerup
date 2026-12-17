import { Activity as ActivityIcon } from "lucide-react";
import { Link } from "react-router";
import { activitySentence } from "../../shared/activity-text";
import { formatMoney } from "../../shared/money";
import type { ActivityItem, Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { instante, primeiroNome } from "../format";
import { useActivity, useMarkActivityRead } from "../queries";
import { t } from "../strings";
import { Avatar, EmptyState, Loading } from "../ui/bits";
import { Button } from "../ui/Button";

function frase(item: ActivityItem, me: string): string {
  const quem = item.actor.id === me ? t.feed.voce : primeiroNome(item.actor.name);
  return activitySentence(item.kind, quem, item.data);
}

function detalhe(item: ActivityItem): string {
  const partes: string[] = [];
  if (item.kind === "comment_added" && item.data.text) partes.push(`“${item.data.text}”`);
  else if (item.data.costMinor && item.data.currency) partes.push(formatMoney(item.data.costMinor, item.data.currency));
  if (item.data.groupName && item.kind !== "group_created" && item.kind !== "group_joined") partes.push(item.data.groupName);
  partes.push(instante(item.createdAt));
  return partes.join(", ");
}

const destino = (item: ActivityItem) =>
  item.expenseId
    ? `/despesas/${item.expenseId}`
    : item.groupId
      ? `/grupos/${item.groupId}` + (item.kind === "group_closed" ? "?acertos=1" : "")
      : item.kind === "reminder"
        ? `/amigos/${item.actor.id}`
        : "/atividade";

export function ActivityPage({ me }: { me: Me }) {
  const feed = useActivity();
  const marcar = useMarkActivityRead();

  return (
    <>
      <header className="pagina__topo">
        <h1>{t.atividade.titulo}</h1>
        {feed.data && feed.data.unread > 0 && (
          <Button variante="contorno" pequeno ocupado={marcar.isPending} onClick={() => marcar.mutate(undefined)}>
            {t.feed.marcarLidas}
          </Button>
        )}
      </header>

      {feed.isPending ? (
        <Loading />
      ) : feed.isError ? (
        <div className="pagina__bloco">
          <p className="aviso" role="alert">{mensagemDe(feed.error)}</p>
        </div>
      ) : feed.data.items.length === 0 ? (
        <EmptyState icone={<ActivityIcon />} titulo={t.atividade.vazioTitulo}>
          {t.atividade.vazioTexto}
        </EmptyState>
      ) : (
        <ul className="caderneta">
          {feed.data.items.map((item) => (
            <li key={item.id}>
              <Link
                to={destino(item)}
                className={item.read ? "caderneta__linha" : "caderneta__linha caderneta__linha--nova"}
                onClick={() => {
                  if (!item.read) marcar.mutate({ id: item.id });
                }}
              >
                <Avatar nome={item.actor.name} id={item.actor.id} />
                <span className="caderneta__corpo">
                  <span className="caderneta__titulo caderneta__titulo--livre">{frase(item, me.id)}</span>
                  <span className="caderneta__detalhe" style={{ display: "block" }}>
                    {detalhe(item)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
