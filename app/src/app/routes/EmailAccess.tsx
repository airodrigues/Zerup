import { tr } from "../../shared/locale";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Me } from "../../shared/schemas";
import { api, mensagemDe } from "../api";
import { useSessionChange, type InviteAccepted } from "../queries";
import { Field } from "../ui/Field";
import { Button } from "../ui/Button";

type Purpose = "register" | "link" | "reset";
type Ticket = { id: string; demoCode?: string };
export function useAccessOptions() {
  return useQuery({
    queryKey: ["access-options"],
    queryFn: () => api<{ demo: boolean; google: boolean }>("/access/options"),
  });
}
export function EmailAccess({ purpose, back, invite }: {
  purpose: Purpose;
  back?: () => void;
  /** Aceita o convite junto com o cadastro. `joined` roda antes de a sessão nova aparecer nas telas. */
  invite?: { token: string; joined: (result: InviteAccepted) => void };
}) {
  const [ticket, setTicket] = useState<Ticket>();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const changed = useSessionChange();
  const options = useAccessOptions();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!ticket) {
        setTicket(await api<Ticket>("/access/code", { body: { email, purpose } }));
      } else {
        const path = invite ? "/invites/" + invite.token + "/accept" : "/access/confirm";
        const result = await api<{ user?: Me; reset?: boolean }>(path, {
          body: {
            id: ticket.id,
            code,
            name: name.trim() || undefined,
            password: password || undefined,
          },
        });
        if (invite) invite.joined(result as InviteAccepted);
        if (result.user) changed(result.user);
        else if (result.reset) setDone(true);
        setPassword("");
      }
    } catch (err) {
      setError(mensagemDe(err));
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <div className="pilha">
        <p role="status">
          {tr("Senha alterada. Entre com a nova senha.", "Password changed. Sign in with your new password.")}
        </p>
        <Button onClick={back}>{tr("Voltar ao login", "Back to sign in")}</Button>
      </div>
    );
  const Heading = purpose === "link" ? "h3" : invite ? "h2" : "h1";
  return (
    <form onSubmit={submit} className="pilha">
      <Heading>
        {purpose === "register"
          ? tr("Criar conta", "Create account")
          : purpose === "link"
            ? tr("Vincular e-mail", "Link email")
            : tr("Recuperar senha", "Reset password")}
      </Heading>
      {!ticket ? (
        <>
          <Field
            rotulo={tr("E-mail", "Email")}
            type="email"
            autoComplete="email"
            value={email}
            required
            maxLength={254}
            onChange={(e) => setEmail(e.target.value)}
          />
          {options.data?.demo && (
            <p className="pequeno texto-2">
              {tr(
                "Teste local. Use um e-mail fictício como ana@zerup.test. O código aparecerá aqui.",
                "Local test. Use a test email such as ana@zerup.test. The code will appear here.",
              )}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="pequeno">
            {email} {tr("· Código válido por 10 minutos.", "· Code valid for 10 minutes.")}
          </p>
          {purpose === "register" && (
            <p className="pequeno texto-2">
              {tr(
                "Não recebeu? Se este e-mail já tem conta no Zerup, entre com ela.",
                "Didn't get it? If this email already has a Zerup account, sign in instead.",
              )}
            </p>
          )}
          {ticket.demoCode && (
            <p role="status" className="aviso">
              {tr("Código de teste", "Test code")} <strong>{ticket.demoCode}</strong>
            </p>
          )}
          <Field
            rotulo={tr("Código de verificação", "Verification code")}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{8}"
            maxLength={8}
            value={code}
            required
            onChange={(e) => setCode(e.target.value.trim())}
          />
          {purpose === "register" && (
            <Field
              rotulo={tr("Seu nome", "Your name")}
              autoComplete="name"
              maxLength={60}
              value={name}
              required
              onChange={(e) => setName(e.target.value)}
            />
          )}
          {purpose !== "link" && (
            <Field
              rotulo={tr("Nova senha", "New password")}
              type="password"
              autoComplete="new-password"
              ajuda={tr("Use pelo menos 10 caracteres.", "Use at least 10 characters.")}
              minLength={10}
              maxLength={200}
              value={password}
              required
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </>
      )}
      {purpose === "register" && (
        <a className="pequeno" target="_blank" rel="noopener" href="/privacidade">
          {tr("Privacidade e termos de uso", "Privacy and terms")}
        </a>
      )}
      {error && (
        <p role="alert" className="aviso">
          {error}
        </p>
      )}
      <Button type="submit" ocupado={busy}>
        {ticket ? tr("Confirmar", "Confirm") : tr("Enviar código", "Send code")}
      </Button>
      {ticket && (
        <Button
          variante="quieto"
          disabled={busy}
          onClick={() => {
            setTicket(undefined);
            setError("");
            setCode("");
            setPassword("");
          }}
        >
          {tr("Solicitar outro código", "Request another code")}
        </Button>
      )}
      {back && (
        <Button variante="contorno" disabled={busy} onClick={back}>
          {tr("Voltar", "Back")}
        </Button>
      )}
    </form>
  );
}
