import { tr } from "../../shared/locale";
import { EmailAccess, useAccessOptions } from "./EmailAccess";
import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { normalizePhone } from "../../shared/phone";
import { mensagemDe } from "../api";
import { InstallButton } from "../instalar";
import { BiometricLogin } from "../biometria";
import { useLogin, useSetupStatus } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { WelcomePage } from "./WelcomePage";
import { EntryLayout } from "./EntryLayout";

export function LoginPage({ onBack }: { onBack?: () => void }) {
  const location = useLocation();
  const setup = useSetupStatus();
  const login = useLogin();
  const [params, setParams] = useSearchParams();
  const options = useAccessOptions();
  const mode = params.has("cadastro") ? "register" : params.has("recuperar") ? "reset" : "login";
  function setMode(next: "register" | "reset" | "login") {
    setParams(next === "register" ? { cadastro: "1" } : next === "reset" ? { recuperar: "1" } : { login: "1" });
  }
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [erroFone, setErroFone] = useState<string | null>(null);

  if (setup.isPending) return <Loading />;
  if (
    setup.isSuccess &&
    location.pathname === "/entrar" &&
    mode === "login" &&
    !params.has("login") &&
    !params.has("pin")
  )
    return <WelcomePage install={!!setup.data?.needsSetup} />;
  if (setup.data?.needsSetup) return <Navigate to="/instalar" replace />;

  if (mode !== "login")
    return (
      <EntryLayout onBack={() => setMode("login")}>
        <EmailAccess purpose={mode} back={() => setMode("login")} />
      </EntryLayout>
    );

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!phone.includes("@") && !normalizePhone(phone)) {
      setErroFone(t.campos.celularInvalido);
      return;
    }
    setErroFone(null);
    login.mutate({ phone, password });
  }

  return (
    <EntryLayout onBack={onBack}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        <h1>{t.entrar.titulo}</h1>
        {location.pathname.startsWith("/g/") && (
          <p>
            {tr(
              "Entre com sua conta para continuar com o convite do grupo.",
              "Sign in to continue with this invitation.",
            )}
          </p>
        )}
        <BiometricLogin disabled={login.isPending} />
        {login.isError && (
          <p className="aviso" role="alert">
            {mensagemDe(login.error)}
          </p>
        )}
        <div className="pilha">
          {params.has("pin") ? (
            <PhoneField
              rotulo={t.campos.celular}
              valor={phone}
              aoMudar={setPhone}
              erro={erroFone}
              autoComplete="username"
            />
          ) : (
            <Field
              rotulo={tr("E-mail ou celular", "Email or phone")}
              autoCapitalize="none"
              autoComplete="username"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              erro={erroFone}
            />
          )}
          <Field
            rotulo={tr("Senha ou PIN", "Password or PIN")}
            type="password"
            inputMode={params.get("pin") === "1" ? "numeric" : "text"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" largo ocupado={login.isPending} disabled={!phone || !password}>
          {t.entrar.botao}
        </Button>
        {options.data?.google && location.pathname === "/entrar" && (
          <a className="botao botao--contorno" href="/api/google">
            {tr("Entrar com Google", "Sign in with Google")}
          </a>
        )}
        {params.has("google") && (
          <p role="alert">
            {tr(
              "Não foi possível entrar pelo Google. Use seu e-mail e senha.",
              "Unable to sign in with Google. Use your email and password.",
            )}
          </p>
        )}
        <Button variante="quieto" onClick={() => setMode("reset")}>
          {tr("Esqueci minha senha", "Forgot password")}
        </Button>
        <Button variante="contorno" onClick={() => setMode("register")}>
          {tr("Criar conta", "Create account")}
        </Button>
        <InstallButton variante="quieto" largo />
      </form>
    </EntryLayout>
  );
}
