import { tr } from "../../shared/locale";
import { useState, type FormEvent } from "react";
import { LoginPage } from "./LoginPage";
import { ArrowRight, CheckCheck } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { PASSWORD_MIN } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { useAcceptInvite, useInviteInfo } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { EntryLayout } from "./EntryLayout";

export function InvitePage({ signedIn }: { signedIn: boolean }) {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const accept = useAcceptInvite(token);
  const navigate = useNavigate();
  const [login,setLogin] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [erro, setErro] = useState<string | null>(null);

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

  if (accept.data?.pending) return (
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
    if (!signedIn && password && password.length < PASSWORD_MIN) {
      setErro(t.campos.senhaCurta);
      return;
    }
    setErro(null);
    accept.mutate(!signedIn && password ? { password, name: name || undefined, phone } : {}, { onSuccess: res => { if (!res.pending) navigate("/amigos", { replace: true }); } });
  }

  const { name: invitedName, groupName, inviterName } = info.data;
  return (
    <EntryLayout back={signedIn ? "/grupos" : "/entrar"}>
      <form className="pilha" onSubmit={enviar}>
        <div className="convite-titulo">
          <p>{inviterName} {tr("te convidou para", "invited you to")}</p>
          <h1>{groupName ?? "Dividir despesas no Zerup"}</h1>
          {groupName && <p>{tr("Após a aprovação, você assume a participação de", "After approval, you will take over the participation of")} <strong>{invitedName}</strong> {tr("e pode consultar o histórico do grupo.", "and have access to group history.")}</p>}
        </div>
        {groupName && !signedIn && (
          <>
            <Button variante="contorno" largo onClick={() => setLogin(true)}>{tr("Entrar ou criar conta por e-mail", "Sign in or create an account with email")}</Button>
            <div className="entrada-separador">{tr("ou cadastrar com celular", "or register with a phone number")}</div>
            <Field rotulo={tr("Seu nome", "Your name")} autoComplete="name" maxLength={60} value={name} onChange={e => setName(e.target.value)} required />
            <PhoneField rotulo={tr("Celular para entrar", "Phone number")} autoComplete="tel" valor={phone} aoMudar={setPhone} required />
            <Field rotulo={tr("Crie uma senha", "Create password")} type="password" autoComplete="new-password" value={password}
              onChange={e => setPassword(e.target.value)} erro={erro} ajuda={t.campos.senhaAjuda} required />
          </>
        )}
        {accept.isError && <p role="alert" className="aviso">{mensagemDe(accept.error)}</p>}
        {signedIn && !groupName ? <p>{tr("Saia da conta atual antes de aceitar este convite.", "Sign out of your current account before accepting this invitation.")}</p> :
          <Button largo type="submit" ocupado={accept.isPending} icone={<ArrowRight />}>
            {groupName ? tr("Solicitar vinculação", "Request access") : "Entrar no Zerup"}
          </Button>}
      </form>
    </EntryLayout>
  );
}
