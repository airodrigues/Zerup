import type { ActivityData, ActivityKind } from "../../shared/schemas";
import type { Db } from "../db/client";
import { activity } from "../db/schema";
import { newId, now } from "./ids";
import { pushActivity, type PushCtx } from "./push";

/**
 * Registra um fato no feed de cada pessoa interessada. É gravado depois da
 * escrita principal: se falhar, a despesa continua certa e só o aviso se perde.
 *
 * Com `push`, os destinatários também são avisados no celular. O envio roda
 * depois da resposta quando há `waitUntil`; sem ele (cron), é aguardado aqui.
 */
export async function recordActivity(
  db: Db,
  fact: {
    actorId: string;
    kind: ActivityKind;
    recipients: Iterable<string>;
    expenseId?: string | null;
    groupId?: string | null;
    data?: ActivityData;
    /** Falso quando repetir no feed de quem agiu não informa nada. */
    own?: boolean;
  },
  push?: PushCtx,
): Promise<void> {
  const t = now();
  const ids = [...new Set([...fact.recipients, ...(fact.own === false ? [] : [fact.actorId])])];
  const rows = ids.map((userId) =>
    db.insert(activity).values({
      id: newId(),
      userId,
      actorId: fact.actorId,
      kind: fact.kind,
      expenseId: fact.expenseId ?? null,
      groupId: fact.groupId ?? null,
      data: JSON.stringify(fact.data ?? {}),
      createdAt: t,
      // o que a própria pessoa fez já nasce lido
      readAt: userId === fact.actorId ? t : null,
    }),
  );
  if (rows.length === 0) return;
  try {
    await db.batch(rows as [(typeof rows)[number], ...(typeof rows)[number][]]);
  } catch (err) {
    console.error("falha ao registrar atividade", err);
  }
  if (!push) return;
  const envio = pushActivity(push.env, db, fact).catch((err) => console.error("falha ao notificar", err));
  if (push.waitUntil) push.waitUntil(envio);
  else await envio;
}
