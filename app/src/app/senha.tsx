import { tr } from "../shared/locale";
import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PASSWORD_MIN } from "../shared/schemas";
import { mensagemDe } from "./api";
import { useChangePassword } from "./queries";
import { t } from "./strings";
import { useToast } from "./ui/bits";
import { Button } from "./ui/Button";
import { Field, PinField } from "./ui/Field";
import { Sheet } from "./ui/Sheet";

/**
 * Quem entra pelo link de convite começa sem senha. A senha é opcional, mas é o
 * que permite entrar em outro aparelho (ou no app instalado no iPhone, que não
 * herda o login do Safari) sem pedir um link novo.
 */
const DISPENSADO = "zerup-senha-dispensada";

/** Criar a senha (quem não tem) ou trocar (quem tem, informando a atual). */
export function PasswordSheet({ aberta, aoFechar, temSenha, pin = false }: { aberta: boolean; aoFechar: () => void; temSenha: boolean; pin?: boolean }) {
  const change = useChangePassword();
  const avisar = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const titulo = pin ? "Trocar PIN" : temSenha ? t.conta.trocarSenha : t.conta.criarSenha;

  function fechar() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setErro(null);
    change.reset();
    aoFechar();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (pin && next !== confirm) {
      setErro(tr("Os PINs não coincidem.", "The PINs do not match."));
      return;
    }
    if (next.length < PASSWORD_MIN) {
      setErro(t.campos.senhaCurta);
      return;
    }
    setErro(null);
    change.mutate(
      { ...(temSenha ? { current } : {}), next, pin },
      {
        onSuccess: () => {
          avisar(pin ? "PIN atualizado." : temSenha ? t.conta.senhaTrocada : t.conta.senhaCriada);
          fechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={fechar} titulo={titulo}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {change.isError && <p className="aviso" role="alert">{mensagemDe(change.error)}</p>}
        {!temSenha && <p className="texto-2">{t.conta.criarSenhaTexto}</p>}
        <div className="pilha">
          {temSenha && (
            <Field
              rotulo={pin ? "Senha ou PIN atual" : t.campos.senhaAtual}
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoFocus
            />
          )}
          {pin ? <>
            <PinField rotulo={tr("Novo PIN", "New PIN")} ajuda={tr("Use 6 dígitos.", "Use 6 digits.")} valor={next} aoMudar={setNext} />
            <PinField rotulo={tr("Confirme o PIN", "Confirm PIN")} erro={erro} valor={confirm} aoMudar={setConfirm} />
          </> : <Field
            rotulo={temSenha ? t.campos.senhaNova : t.campos.senha}
            ajuda={t.campos.senhaAjuda}
            erro={erro}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />}
        </div>
        <Button type="submit" largo ocupado={change.isPending} disabled={(temSenha && !current) || !next || (pin && (next.length !== 6 || confirm.length !== 6))}>
          {titulo}
        </Button>
      </form>
    </Sheet>
  );
}

/** O convite da página inicial para criar a senha; só para quem ainda não tem e não dispensou. */
export function useFaixaSenha(temSenha: boolean): [boolean, () => void] {
  const [dispensado, setDispensado] = useState(() => {
    try {
      return localStorage.getItem(DISPENSADO) === "1";
    } catch {
      return false;
    }
  });
  const dispensar = () => {
    setDispensado(true);
    try {
      localStorage.setItem(DISPENSADO, "1");
    } catch {
      // sem armazenamento, o convite volta na próxima visita
    }
  };
  return [!temSenha && !dispensado, dispensar];
}

export function PasswordCard({ aoDispensar }: { aoDispensar: () => void }) {
  const [criando, setCriando] = useState(false);
  return (
    <aside className="pagina__bloco">
      <div className="via-instalar via-instalar--aviso">
        <div>
          <p className="via-instalar__titulo">{t.conta.senhaCartaoTitulo}</p>
          <p className="via-instalar__texto">{t.conta.criarSenhaTexto}</p>
        </div>
        <div className="linha-acoes">
          <Button icone={<KeyRound />} onClick={() => setCriando(true)}>
            {t.conta.criarSenha}
          </Button>
          <Button variante="quieto" onClick={aoDispensar}>
            {t.instalarApp.agoraNao}
          </Button>
        </div>
      </div>
      <PasswordSheet aberta={criando} aoFechar={() => setCriando(false)} temSenha={false} />
    </aside>
  );
}
