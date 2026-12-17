import { Link, useNavigate, useParams } from "react-router";
import { mensagemDe } from "../api";
import { useGroupInvite, useJoinGroup } from "../queries";
import { t } from "../strings";
import { EmptyState, Loading, useToast } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";

/** Chegou pelo link ou QR de um grupo: confirma e entra. */
export function JoinGroupPage() {
  const { code = "" } = useParams();
  const info = useGroupInvite(code);
  const join = useJoinGroup(code);
  const navigate = useNavigate();
  const avisar = useToast();

  if (info.isPending) return <Loading />;
  if (info.isError) {
    return (
      <EmptyState titulo={t.conviteGrupo.invalido}>
        {mensagemDe(info.error)} <Link to="/grupos">{t.amigo.voltar}</Link>
      </EmptyState>
    );
  }

  const g = info.data;
  return (
    <EmptyState
      titulo={t.conviteGrupo.entrarTitulo(g.groupName)}
      acao={
        g.alreadyMember ? (
          <Link className={classeBotao()} to={`/grupos/${g.groupId}`}>
            {t.conviteGrupo.abrir}
          </Link>
        ) : (
          <Button
            ocupado={join.isPending}
            onClick={() =>
              join.mutate(undefined, {
                onSuccess: (res) => navigate(`/grupos/${res.groupId}`, { replace: true }),
                onError: (err) => avisar(mensagemDe(err), { erro: true }),
              })
            }
          >
            {t.conviteGrupo.entrar}
          </Button>
        )
      }
    >
      {g.alreadyMember ? t.conviteGrupo.jaEsta : t.conviteGrupo.entrarTexto(g.memberCount)}
    </EmptyState>
  );
}
