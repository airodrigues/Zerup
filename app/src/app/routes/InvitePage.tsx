import { tr } from "../../shared/locale";
import { useState, type FormEvent } from "react";
import { LoginPage } from "./LoginPage";
import { ArrowRight } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { mensagemDe } from "../api";
import { useAcceptInvite, useInviteInfo, type InviteAccepted } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { EntryLayout } from "./EntryLayout";

export function InvitePage({ signedIn }: { signedIn: boolean }) {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const accept = useAcceptInvite(token);
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const [login, setLogin] = useState(false);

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

  // Entrar é sempre um toque da pessoa, nunca automático ao abrir a página: o WhatsApp
  // abre o link sozinho para montar a prévia, e isso gastaria o convite, que só vale uma vez.
  function enviar(e: FormEvent) {
    e.preventDefault();
    accept.mutate(undefined, { onSuccess: joined });
  }
  function joined(res: InviteAccepted) {
    navigate(res.groupId ? "/grupos/" + res.groupId : "/amigos", { replace: true });
  }

  const { name: invitedName, groupName, inviterName, direct, kind } = info.data;
  const erro = accept.isError && <p role="alert" className="aviso">{mensagemDe(accept.error)}</p>;
  const titulo = (
    <div className="convite-titulo">
      <p>{kind === "reset"
        ? tr("Novo acesso enviado por", "New access link from") + " " + inviterName
        : inviterName + " " + tr("te convidou para", "invited you to")}</p>
      <h1>{kind === "reset" ? tr("Oi de novo, ", "Welcome back, ") + invitedName : groupName ?? tr("Dividir despesas no Zerup", "Split expenses on Zerup")}</h1>
    </div>
  );
  if (!signedIn) return (
    <EntryLayout back="/entrar">
      {direct ? (
        <form className="pilha" onSubmit={enviar}>
          {titulo}
          {erro}
          <Button largo type="submit" ocupado={accept.isPending} icone={<ArrowRight />}>{tr("Entrar como", "Continue as")} {invitedName}</Button>
          <p className="pequeno">{kind === "reset"
            ? tr("Os outros aparelhos com esta conta serão desconectados.", "Other devices using this account will be signed out.")
            : tr("Não precisa de senha. Este link é só seu: não passe para outra pessoa.", "No password needed. This link is yours alone: don't share it.")}</p>
          {kind === "invite" && <Button variante="quieto" largo onClick={() => setLogin(true)}>{tr("Já tenho conta", "I have an account")}</Button>}
        </form>
      ) : (
        <div className="pilha">
          {titulo}
          <p>{tr("Entre ou crie sua conta para aceitar o convite.", "Sign in or create an account to accept.")}</p>
          <Button largo onClick={() => { setParams({ cadastro: "1" }); setLogin(true); }}>{tr("Criar conta", "Create account")}</Button>
          <Button variante="contorno" largo onClick={() => setLogin(true)}>{tr("Já tenho conta", "I have an account")}</Button>
        </div>
      )}
    </EntryLayout>
  );
  return (
    <EntryLayout back="/grupos">
      <form className="pilha" onSubmit={enviar}>
        {titulo}
        {erro}
        {kind === "invite" && <p className="texto-2">{groupName
          ? tr("As despesas lançadas em nome de " + invitedName + " neste grupo passam para a sua conta.", "Expenses added for " + invitedName + " in this group will move to your account.")
          : tr("Vocês viram amigos no Zerup. As despesas que " + inviterName + " já lançou em nome de " + invitedName + " passam para a sua conta.", "You will become friends on Zerup. Expenses " + inviterName + " already added for " + invitedName + " will move to your account.")}</p>}
        <Button largo type="submit" ocupado={accept.isPending} icone={<ArrowRight />}>
          {groupName ? tr("Entrar no grupo", "Join group") : tr("Aceitar convite", "Accept invitation")}
        </Button>
      </form>
    </EntryLayout>
  );
}
