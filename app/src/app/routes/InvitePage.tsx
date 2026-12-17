import { useState, type FormEvent } from "react";
import { ArrowRight, Luggage, Users } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { PASSWORD_MIN } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { useAcceptInvite, useInviteInfo } from "../queries";
import { t } from "../strings";
import { ThemeToggle } from "../ui/ThemeToggle";
import { Loading, Marca } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { Field } from "../ui/Field";
import { EntryLayout } from "./EntryLayout";

export function InvitePage({ signedIn }: { signedIn: boolean }) {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const accept = useAcceptInvite(token);
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [erro, setErro] = useState<string | null>(null);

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

  const reset = info.data.kind === "reset";

  // Entrar é sempre um toque da pessoa, nunca automático ao abrir a página: o WhatsApp
  // abre o link sozinho para montar a prévia, e isso gastaria o convite, que só vale uma vez.
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (password && password.length < PASSWORD_MIN) {
      setErro(t.campos.senhaCurta);
      return;
    }
    setErro(null);
    accept.mutate(password ? { password } : {}, { onSuccess: ({ groupId }) => navigate(groupId ? `/grupos/${groupId}` : "/amigos", { replace: true }) });
  }

  if (!reset) {
    const { name, groupName, inviterName, phoneMasked, trip } = info.data;
    return (
      <main className="boas-vindas">
        <header><Marca /><ThemeToggle /></header>
        <form onSubmit={enviar}>
          <div className="boas-vindas__destino">
            {trip ? <Luggage size={36} /> : <Users size={36} />}
            <p>{inviterName} te convidou {groupName ? "para" : "para dividir despesas"}</p>
            <h1>{groupName ?? "Zerup"}</h1>
          </div>
          <h2>Oi, {name.split(" ")[0]}!</h2>
          <p className="texto-2">Seu acesso já está pronto para o celular <span style={{ whiteSpace: "nowrap" }}>{phoneMasked}</span>.</p>
          {accept.isError && <p role="alert" className="aviso">{mensagemDe(accept.error)}</p>}
          {signedIn && groupName ? (
            <>
              <p>Já há uma conta aberta neste navegador. Abra o convite no celular da pessoa convidada ou saia da conta atual.</p>
              <Link className={classeBotao({ largo: true })} to="/conta">Ver minha conta</Link>
            </>
          ) : (
            <Button largo type="submit" ocupado={accept.isPending} icone={<ArrowRight />}>
              {groupName ? trip ? "Entrar na viagem" : "Entrar no grupo" : "Entrar no Zerup"}
            </Button>
          )}
        </form>
      </main>
    );
  }
  return (
    <EntryLayout>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        <div className="pilha">
          <h1>{t.convite.redefinirTitulo}</h1>
          <p className="texto-2">{t.convite.redefinirTexto}</p>
        </div>
        {accept.isError && <p className="aviso" role="alert">{mensagemDe(accept.error)}</p>}
        <div className="pilha">
          <Field rotulo={t.convite.seuNumero} value={info.data.phoneMasked} readOnly tabIndex={-1} />
        </div>
        <Button type="submit" largo ocupado={accept.isPending}>
          {t.convite.redefinirBotao}
        </Button>
        <Field
          rotulo={t.convite.senhaOpcional}
          ajuda={t.convite.senhaOpcionalAjuda}
          erro={erro}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {password && <p className="pequeno texto-2">Definir uma nova senha por este link encerra as sessões anteriores e desativa as chaves de acesso.</p>}
      </form>
    </EntryLayout>
  );
}
