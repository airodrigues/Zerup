import { useRef, useState, type FormEvent } from "react";
import { normalizePhone } from "../../shared/phone";
import type { Person } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { useAddPerson } from "../queries";
import { t } from "../strings";
import { useToast } from "./bits";
import { Button } from "./Button";
import { Field, PhoneField } from "./Field";
import { Sheet } from "./Sheet";

/**
 * Adicionar uma pessoa digitando nome e celular. O convite sai depois, pelo
 * WhatsApp ou copiando o link. (A agenda do celular e o arquivo de contato
 * foram retirados em 2026-11-30: o Chrome do Android não entregava os contatos.)
 */
export function AddPeopleSheet({
  aberta,
  aoFechar,
  aoAdicionar,
}: {
  aberta: boolean;
  aoFechar: () => void;
  aoAdicionar?: (pessoas: Person[]) => void;
}) {
  const add = useAddPerson();
  const avisar = useToast();
  const campoNome = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [erroFone, setErroFone] = useState<string | null>(null);

  function fechar() {
    setName("");
    setPhone("");
    setErroFone(null);
    add.reset();
    aoFechar();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (phone.trim() && !normalizePhone(phone)) {
      setErroFone(t.campos.celularInvalido);
      return;
    }
    setErroFone(null);
    add.mutate(
      { name, phone: phone.trim() || undefined },
      {
        onSuccess: (res) => {
          avisar(res.created ? t.amigos.adicionada(res.person.name) : t.amigos.jaExistia(res.person.name));
          aoAdicionar?.([res.person]);
          // a folha continua aberta para a próxima pessoa
          setName("");
          setPhone("");
          campoNome.current?.querySelector("input")?.focus();
        },
      },
    );
  }

  return (
    <Sheet aberta={aberta} aoFechar={fechar} titulo={t.amigos.adicionarTitulo}>
      <form className="pilha pilha--folgada" onSubmit={enviar} noValidate>
        {add.isError && <p className="aviso" role="alert">{mensagemDe(add.error)}</p>}
        <div className="pilha">
          <div ref={campoNome}>
            <Field rotulo={t.campos.nome} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </div>
          <PhoneField rotulo={t.amigos.celularOpcional} ajuda={t.amigos.celularOpcionalAjuda} valor={phone} aoMudar={setPhone} erro={erroFone} />
        </div>
        <Button type="submit" largo ocupado={add.isPending} disabled={!name.trim()}>
          {t.amigos.adicionarBotao}
        </Button>
      </form>
    </Sheet>
  );
}
