import { tr } from "../shared/locale";
import { KeyRound } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Me } from "../shared/schemas";
import { mensagemDe } from "./api";
import { useKeys } from "./biometria";
import { useChangePassword } from "./queries";
import { EmailAccess } from "./routes/EmailAccess";
import { t } from "./strings";
import { useToast } from "./ui/bits";
import { Button } from "./ui/Button";
import { CurrentPinField, NewPinFields } from "./ui/Field";
import { Sheet } from "./ui/Sheet";

const DISPENSADO = "zerup-acesso-dispensado";

/** Criar o PIN (quem não tem) ou trocar (quem tem, informando o atual). */
export function PinSheet({ aberta, aoFechar, temPin }: { aberta: boolean; aoFechar: () => void; temPin: boolean }) {
  const change = useChangePassword();
  const avisar = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const titulo = temPin ? t.conta.trocarSenha : t.conta.criarSenha;

  function fechar() {
    setCurrent("");
    setNext("");
    change.reset();
    aoFechar();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    change.mutate(
      { ...(temPin ? { current } : {}), next },
      {
        onSuccess: () => {
          avisar(temPin ? t.conta.senhaTrocada : t.conta.senhaCriada);
          fechar();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={fechar} titulo={titulo}>
      {/* some ao fechar: os números digitados não voltam na próxima vez */}
      {aberta && <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {change.isError && <p className="aviso" role="alert">{mensagemDe(change.error)}</p>}
        {!temPin && <p className="texto-2">{t.conta.criarSenhaTexto}</p>}
        <div className="pilha">
          {temPin && <CurrentPinField valor={current} aoMudar={setCurrent} autoFocus />}
          <NewPinFields rotulo={tr("Novo PIN", "New PIN")} aoMudar={setNext} />
        </div>
        <Button type="submit" largo ocupado={change.isPending} disabled={(temPin && !current) || !next}>
          {titulo}
        </Button>
      </form>}
    </Sheet>
  );
}

/** Sem e-mail nem celular de login, a pessoa só volta por biometria ou com um novo link de quem a convidou. */
export const semLogin = (me: Me) => !me.email && !me.phone;

/** Salva o e-mail e, para quem ainda não tem, o PIN. Um PIN sozinho não serve para entrar de novo. */
export function SaveAccessSheet({ me, aberta, aoFechar }: { me: Me; aberta: boolean; aoFechar: () => void }) {
  return (
    <Sheet aberta={aberta} aoFechar={aoFechar} titulo={t.conta.salvarAcesso}>
      {aberta && <EmailAccess purpose="link" withPin={!me.hasPassword} onLinked={aoFechar} />}
    </Sheet>
  );
}

/** Lembra de salvar o acesso, uma vez por visita. Não aparece para quem já tem como voltar. */
export function AccessCard({ me, senao }: { me: Me; senao?: ReactNode }) {
  const pendente = semLogin(me) || !me.hasPassword;
  const [dispensado, setDispensado] = useState(() => {
    try {
      return sessionStorage.getItem(DISPENSADO) === "1";
    } catch {
      return false;
    }
  });
  const [aberto, setAberto] = useState(false);
  const chaves = useKeys(me.id, pendente && !dispensado);
  if (!pendente || dispensado || chaves.data?.keys.length) return senao ?? null;
  if (chaves.isPending) return null;

  function dispensar() {
    setDispensado(true);
    try {
      sessionStorage.setItem(DISPENSADO, "1");
    } catch {
      // sem armazenamento, o aviso volta na próxima tela
    }
  }

  return (
    <aside className="pagina__bloco">
      <div className="via-instalar via-instalar--aviso">
        <div>
          <p className="via-instalar__titulo">{t.conta.senhaCartaoTitulo}</p>
          <p className="via-instalar__texto">{semLogin(me) ? t.conta.salvarAcessoTexto : t.conta.criarSenhaTexto}</p>
        </div>
        <div className="linha-acoes">
          <Button icone={<KeyRound />} onClick={() => setAberto(true)}>{t.conta.salvarAcesso}</Button>
          <Button variante="quieto" onClick={dispensar}>{t.instalarApp.agoraNao}</Button>
        </div>
      </div>
      {semLogin(me) ? (
        <SaveAccessSheet me={me} aberta={aberto} aoFechar={() => setAberto(false)} />
      ) : (
        <PinSheet aberta={aberto} aoFechar={() => setAberto(false)} temPin={false} />
      )}
    </aside>
  );
}
