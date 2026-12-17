import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { normalizePhone } from "../../shared/phone";
import { api, mensagemDe } from "../api";
import { Button } from "../ui/Button";
import { Field, PhoneField, PinField } from "../ui/Field";
import { EntryLayout } from "./EntryLayout";

export function AdminRecoveryPage() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!normalizePhone(phone)) return setError("Confira o número de celular com DDD.");
    if (password !== confirm) return setError("Os PINs não coincidem.");
    setError("");
    setSaving(true);
    try {
      await api("/setup/admin", { body: { phone, code, password } });
      setDone(true);
      setPassword("");
      setConfirm("");
      setCode("");
    } catch (err) {
      setError(mensagemDe(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <EntryLayout>
      {done ? (
        <div className="pilha pilha--folgada">
          <h1>PIN salvo</h1>
          <p>As sessões anteriores foram encerradas. Entre com seu celular e o novo PIN.</p>
          <a className="botao botao--largo" href="/entrar?pin=1">Entrar no Zerup</a>
        </div>
      ) : (
        <form className="pilha pilha--folgada" onSubmit={save}>
          <div className="pilha">
            <h1>PIN de administrador</h1>
            <p className="texto-2">Cole o código temporário do computador e escolha seu PIN de 6 dígitos.</p>
          </div>
          <div className="pilha">
            <PhoneField rotulo="Celular com DDD" autoComplete="username" name="username" valor={phone} aoMudar={setPhone} required />
            <Field rotulo="Código de recuperação" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}
              value={code} onChange={(e) => setCode(e.target.value.trim())} required />
            <PinField rotulo="Novo PIN" valor={password} aoMudar={setPassword} />
            <PinField rotulo="Confirme o PIN" valor={confirm} aoMudar={setConfirm} />
          </div>
          {error && <p className="aviso" role="alert">{error}</p>}
          <p className="pequeno texto-2">Ao salvar, você encerra as sessões anteriores e desativa as chaves de acesso desta conta.</p>
          <Button largo type="submit" ocupado={saving} disabled={password.length !== 6 || confirm.length !== 6}>Salvar PIN</Button>
          <Link className="botao botao--quieto" to="/entrar">Voltar</Link>
        </form>
      )}
    </EntryLayout>
  );
}
