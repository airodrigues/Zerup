import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { normalizePhone } from "../../shared/phone";
import { mensagemDe } from "../api";
import { InstallButton } from "../instalar";
import { BiometricLogin } from "../biometria";
import { useLogin, useSetupStatus } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { EntryLayout } from "./EntryLayout";

export function LoginPage() {
  const setup = useSetupStatus();
  const login = useLogin();
  const [params] = useSearchParams();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [erroFone, setErroFone] = useState<string | null>(null);

  if (setup.isPending) return <Loading />;
  if (setup.data?.needsSetup) return <Navigate to="/instalar" replace />;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!normalizePhone(phone)) {
      setErroFone(t.campos.celularInvalido);
      return;
    }
    setErroFone(null);
    login.mutate({ phone, password });
  }

  return (
    <EntryLayout>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        <h1>{t.entrar.titulo}</h1>
        <BiometricLogin disabled={login.isPending} />
        {login.isError && <p className="aviso" role="alert">{mensagemDe(login.error)}</p>}
        <div className="pilha">
          <PhoneField rotulo={t.campos.celular} valor={phone} aoMudar={setPhone} erro={erroFone} autoComplete="username" autoFocus />
          <Field
            rotulo="Senha ou PIN"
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
        <div className="pilha pequeno texto-2">
          <p>{t.entrar.primeiraVez}</p>
          <p>{t.entrar.esqueci}</p>
          <Link to="/administrador">Recuperar acesso de administrador</Link>
        </div>
        <InstallButton variante="quieto" largo />
      </form>
    </EntryLayout>
  );
}
