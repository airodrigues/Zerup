import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { tr } from "../../shared/locale";
import { formatPhoneInput } from "../../shared/phone";
import { obviousPin, PIN_LENGTH, pinSchema } from "../../shared/schemas";

type Base = { rotulo: string; ajuda?: ReactNode; erro?: string | null };

export function Field({ rotulo, ajuda, erro, ...rest }: Base & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className={erro ? "campo campo--erro" : "campo"}>
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      <input
        id={id}
        className="campo__entrada"
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro || ajuda ? descId : undefined}
        {...rest}
      />
      {erro ? (
        <span id={descId} className="campo__erro" role="alert">
          {erro}
        </span>
      ) : ajuda ? (
        <span id={descId} className="campo__ajuda">
          {ajuda}
        </span>
      ) : null}
    </div>
  );
}

/** Campo de celular: formata enquanto a pessoa digita; quem valida de verdade é `normalizePhone`. */
export function PhoneField({
  valor,
  aoMudar,
  ...rest
}: Base & { valor: string; aoMudar: (v: string) => void } & Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "type"
  >) {
  return (
    <Field
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="(11) 98765-4321"
      value={valor}
      onChange={(e) => aoMudar(formatPhoneInput(e.target.value))}
      {...rest}
    />
  );
}

/** Quatro números, com teclado numérico e zeros à esquerda. */
function PinField({ valor, aoMudar, ...rest }: Base & { valor: string; aoMudar: (value: string) => void }) {
  return (
    <Field {...rest} type="password" autoComplete="off" inputMode="numeric" maxLength={PIN_LENGTH} required value={valor}
      onChange={(e) => { if (/^[0-9]*$/.test(e.target.value)) aoMudar(e.target.value); }} />
  );
}

/** Cria um PIN, digitado duas vezes. `aoMudar` recebe o PIN pronto ou, enquanto não vale, um texto vazio. */
export function NewPinFields({ rotulo, aoMudar }: { rotulo: string; aoMudar: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const obvious = pin.length === PIN_LENGTH && obviousPin(pin);
  const differs = again.length === PIN_LENGTH && again !== pin;
  function change(first: string, second: string) {
    setPin(first);
    setAgain(second);
    aoMudar(first === second && pinSchema.safeParse(first).success ? first : "");
  }
  return (
    <>
      <PinField rotulo={rotulo} valor={pin} aoMudar={(v) => change(v, again)}
        ajuda={tr("4 números. Não use a senha do banco.", "4 digits. Don't reuse your bank PIN.")}
        erro={obvious ? tr("Esse é fácil de adivinhar. Escolha outro.", "Too easy to guess. Choose another.") : null} />
      <PinField rotulo={tr("Repita o PIN", "Repeat PIN")} valor={again} aoMudar={(v) => change(pin, v)}
        erro={differs ? tr("Os PINs não são iguais.", "The PINs do not match.") : null} />
    </>
  );
}

/** Confirma quem está usando a conta. Quem ainda tem senha antiga, com letras, troca o teclado. */
export function CurrentPinField({ valor, aoMudar, ...rest }: { valor: string; aoMudar: (value: string) => void; autoFocus?: boolean }) {
  const [old, setOld] = useState(false);
  return (
    <div>
      <Field {...rest} key={String(old)} rotulo={old ? tr("Senha antiga", "Old password") : tr("PIN atual", "Current PIN")} type="password"
        inputMode={old ? "text" : "numeric"} autoComplete="current-password" maxLength={200} required value={valor}
        onChange={(e) => aoMudar(e.target.value)} />
      <button type="button" className="link-discreto" onClick={() => { setOld(!old); aoMudar(""); }}>
        {old ? tr("Usar meu PIN", "Use my PIN") : tr("Ainda uso uma senha com letras", "I still have a password")}
      </button>
    </div>
  );
}

export function SelectField({
  rotulo,
  ajuda,
  erro,
  children,
  ...rest
}: Base & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={erro ? "campo campo--erro" : "campo"}>
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      <select id={id} className="campo__entrada" {...rest}>
        {children}
      </select>
      {erro ? <span className="campo__erro">{erro}</span> : ajuda ? <span className="campo__ajuda">{ajuda}</span> : null}
    </div>
  );
}
