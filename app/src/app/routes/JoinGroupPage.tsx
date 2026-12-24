import { tr } from "../../shared/locale";
import { Link, useNavigate, useParams } from "react-router";
import { mensagemDe } from "../api";
import { useGroupInvite, useJoinGroup } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { EntryLayout } from "./EntryLayout";

export function JoinGroupPage() {
  const { code = "" } = useParams();
  const info = useGroupInvite(code);
  const join = useJoinGroup(code);
  const navigate = useNavigate();

  if (info.isPending) return <Loading />;
  const group = info.data;
  const pending = join.data?.pending;
  return (
    <EntryLayout back="/grupos">
      <div className="pilha entrada-status">
        {info.isError || !group ? (
          <>
            <h1>{t.conviteGrupo.invalido}</h1>
            <p role="alert">{mensagemDe(info.error)}</p>
          </>
        ) : pending ? (
          <>
            <h1>{tr("Pedido enviado", "Request sent")}</h1>
            <p role="status">{tr("Aguarde a aprovação para entrar em", "Waiting for approval to join")} {group.groupName}.</p>
          </>
        ) : (
          <>
            <p>{tr("Convite de grupo", "Group invitation")}</p>
            <h1>{group.groupName}</h1>
            <p>{group.alreadyMember ? t.conviteGrupo.jaEsta : t.conviteGrupo.entrarTexto(group.memberCount)}</p>
            {!group.alreadyMember && <p>{group.autoJoin
              ? tr("Ao entrar, você terá acesso ao histórico das despesas do grupo.", "You will be able to see the group's expense history.")
              : tr("Quem criou o grupo precisa aprovar sua entrada antes de liberar o histórico.", "The group owner must approve your request before you can see past expenses.")}</p>}
            {join.isError && <p className="aviso" role="alert">{mensagemDe(join.error)}</p>}
            {group.alreadyMember ? (
              <Link className={classeBotao({ largo:true })} to={`/grupos/${group.groupId}`}>{t.conviteGrupo.abrir}</Link>
            ) : (
              <Button largo ocupado={join.isPending} onClick={() => join.mutate(undefined, {
                onSuccess: res => { if (!res.pending) navigate(`/grupos/${res.groupId}`, { replace: true }); },
              })}>
                {group.autoJoin ? t.conviteGrupo.entrar : "Solicitar entrada"}
              </Button>
            )}
          </>
        )}
        <Link className={classeBotao({ variante:"contorno", largo:true })} to="/grupos">{tr("Meus grupos", "My groups")}</Link>
      </div>
    </EntryLayout>
  );
}
