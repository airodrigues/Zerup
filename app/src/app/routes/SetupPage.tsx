import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { normalizePhone } from "../../shared/phone";
import { PASSWORD_MIN } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { useSetup, useSetupStatus } from "../queries";
import { t } from "../strings";
import { Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { EntryLayout } from "./EntryLayout";

/** Primeira execução: cria a primeira conta local. */
export function SetupPage() {
  const status = useSetupStatus();
  const setup = useSetup();
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [erros, setErros] = useState<{ phone?: string; password?: string }>({});

  if (status.isPending) return <Loading />;
  if (status.data && !status.data.needsSetup && !setup.isSuccess) return <Navigate to="/entrar" replace />;

  function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: typeof erros = {};
    if (!normalizePhone(phone)) novos.phone = t.campos.celularInvalido;
    if (password.length < PASSWORD_MIN) novos.password = t.campos.senhaCurta;
    setErros(novos);
    if (Object.keys(novos).length > 0) return;
    setup.mutate({ token, name, phone, password });
  }

  return (
    <EntryLayout>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        <div className="pilha">
          <h1>{t.instalar.titulo}</h1>
          <p className="texto-2">{t.instalar.intro}</p>
        </div>
        {setup.isError && <p className="aviso" role="alert">{mensagemDe(setup.error)}</p>}
        <div className="pilha">
          <Field
            rotulo={t.instalar.codigo}
            ajuda={t.instalar.codigoAjuda}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            type="password" autoComplete="off"
          />
          <Field
            rotulo={t.campos.nome}
            ajuda={t.campos.nomeAjuda}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={60}
          />
          <PhoneField rotulo={t.campos.celular} valor={phone} aoMudar={setPhone} erro={erros.phone} />
          <Field
            rotulo={t.campos.senha}
            ajuda={t.campos.senhaAjuda}
            erro={erros.password}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" largo ocupado={setup.isPending} disabled={!token || !name.trim() || !phone || !password}>
          {t.instalar.botao}
        </Button>
      </form>
    </EntryLayout>
  );
}
