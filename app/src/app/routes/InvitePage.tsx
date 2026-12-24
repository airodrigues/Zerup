import { tr } from "../../shared/locale";
import { useState, type FormEvent } from "react";
import { LoginPage } from "./LoginPage";
import { ArrowRight, CheckCheck } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { mensagemDe } from "../api";
import { useAcceptInvite, useInviteInfo, type InviteAccepted } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { EmailAccess } from "./EmailAccess";
import { EntryLayout } from "./EntryLayout";

export function InvitePage({ signedIn }: { signedIn: boolean }) {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const accept = useAcceptInvite(token);
  const navigate = useNavigate();
  const [login,setLogin] = useState(false);
  const [pending, setPending] = useState(false);

  if (login && !signedIn) return <LoginPage onBack={() => setLogin(false)} />;
  if (info.isPending) return <Loading />;

  if (info.isError) {
    return (
      <EntryLayout>
        <div className="pilha pilha--folgada">
          <div className="pilha">
            <h1>{t.convite.invalidoTitulo}</h1>
            <p className="texto-2">{mensagemDe(info.error)}</p>
          </div>
          <Link className={classeBotao({ variante: "contorno", largo: true })} to="/entrar">
            {t.convite.irParaEntrar}
          </Link>
        </div>
      </EntryLayout>
    );
  }

  if (pending) return (
    <EntryLayout back="/grupos">
      <div className="pilha entrada-status" role="status">
        <CheckCheck size={30} aria-hidden="true" />
        <h1>{tr("Pedido enviado", "Request sent")}</h1>
        <p>{tr("Aguarde a aprovação de quem criou o grupo.", "Waiting for approval from the group owner.")}</p>
        <Link className={classeBotao({ largo:true })} to="/grupos">{tr("Meus grupos", "My groups")}</Link>
      </div>
    </EntryLayout>
  );

  // Entrar é sempre um toque da pessoa, nunca automático ao abrir a página: o WhatsApp
  // abre o link sozinho para montar a prévia, e isso gastaria o convite, que só vale uma vez.
  function enviar(e: FormEvent) {
    e.preventDefault();
    accept.mutate(undefined, { onSuccess: joined });
  }
  function joined(res: InviteAccepted) {
    if (res.pending) setPending(true);
    else navigate("/amigos", { replace: true });
  }

  const { name: invitedName, groupName, inviterName } = info.data;
  const titulo = (
    <div className="convite-titulo">
      <p>{inviterName} {tr("te convidou para", "invited you to")}</p>
      <h1>{groupName ?? tr("Dividir despesas no Zerup", "Split expenses on Zerup")}</h1>
      {groupName && <p>{tr("Após a aprovação, você assume a participação de", "After approval, you will take over the participation of")} <strong>{invitedName}</strong> {tr("e pode consultar o histórico do grupo.", "and have access to group history.")}</p>}
    </div>
  );
  if (!signedIn) return (
    <EntryLayout back="/entrar">
      <div className="pilha">
        {titulo}
        {groupName && <>
          <Button variante="contorno" largo onClick={() => setLogin(true)}>{tr("Já tenho conta", "I have an account")}</Button>
          <div className="entrada-separador">{tr("ou crie a sua", "or create one")}</div>
        </>}
        <EmailAccess purpose="register" invite={{ token, joined }} />
      </div>
    </EntryLayout>
  );
  return (
    <EntryLayout back="/grupos">
      <form className="pilha" onSubmit={enviar}>
        {titulo}
        {accept.isError && <p role="alert" className="aviso">{mensagemDe(accept.error)}</p>}
        {groupName ? <Button largo type="submit" ocupado={accept.isPending} icone={<ArrowRight />}>
          {tr("Solicitar vinculação", "Request access")}
        </Button> : <p>{tr("Saia da conta atual antes de aceitar este convite.", "Sign out of your current account before accepting this invitation.")}</p>}
      </form>
    </EntryLayout>
  );
}
