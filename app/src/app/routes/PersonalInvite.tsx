import { Check, Copy, Link2, MessageCircle, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatPhone, normalizePhone } from "../../shared/phone";
import type { GroupDetail, Person } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { copiarTexto } from "../copiar";
import { useCancelPersonalInvite, usePersonalInvite } from "../queries";
import { t } from "../strings";
import { Avatar, useToast } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { Field, PhoneField } from "../ui/Field";
import { InviteQr } from "../ui/InviteQr";
import { Sheet } from "../ui/Sheet";

export function PersonalInviteSheet({ group, person, close }: {
  group: GroupDetail;
  person: Person | null;
  close: () => void;
}) {
  const create = usePersonalInvite(group.id);
  const cancel = useCancelPersonalInvite(group.id);
  const toast = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = create.data;
  const target = link?.person ?? person;
  const active = target && (link?.kind === "invite" || group.pendingInviteIds?.includes(target.id));
  const existing = target?.registrationStatus === "confirmed";
  const busy = create.isPending || cancel.isPending;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (person) return create.mutate({ personId: person.id });
    if (!normalizePhone(phone)) return setInvalid(true);
    create.mutate({ name: name.trim(), phone });
  }

  function revoke() {
    if (!target) return;
    cancel.mutate(target.id, { onSuccess: () => {
      toast("Convite cancelado. A pessoa continua no grupo.");
      close();
    } });
  }

  return (
    <Sheet aberta aoFechar={close} titulo={link ? (existing ? "Compartilhar grupo" : "Convite pronto") : person ? person.name : "Convidar amigo"}>
      <div className="pilha pilha--folgada convite-pessoal">
        {target && (
          <div className="convite-pessoal__nome">
            <Avatar nome={target.name} id={target.id} />
            <div><strong>{target.name}</strong><p className="texto-2 pequeno">{target.phone && formatPhone(target.phone)}</p></div>
          </div>
        )}
        {link ? (
          <>
            <p>{link.person.name} já faz parte de <strong>{group.name}</strong>. {existing
              ? "O link abre o grupo com a conta que essa pessoa já usa."
              : "Você já pode dividir despesas com essa pessoa."}</p>
            {!existing && <p className="texto-2 pequeno">Envie só para essa pessoa. O link dá acesso à conta uma única vez e vale por 7 dias.</p>}
            <div className="pilha">
              <a className={classeBotao({ largo: true })} target="_blank" rel="noreferrer" href={link.whatsappUrl}>
                <MessageCircle size={20} /> Abrir no WhatsApp
              </a>
              <InviteQr key={link.url} url={link.url} />
              <Button variante="contorno" largo icone={copied ? <Check /> : <Copy />} onClick={async () => {
                if (await copiarTexto(link.url)) setCopied(true);
                else toast(t.amigos.naoCopiou, { erro: true });
              }}>{copied ? "Link copiado" : "Copiar link direto"}</Button>
              <input className="campo__entrada" readOnly aria-label="Link do convite" value={link.url} onFocus={(e) => e.target.select()} />
            </div>
          </>
        ) : (
          <form className="pilha pilha--folgada" onSubmit={submit} noValidate>
            {person ? (
              <p>{existing ? "Compartilhe o endereço do grupo. A pessoa usa a conta que já tem."
                : active ? "O convite está pendente. Gerar outro link invalida o anterior."
                : "Ao confirmar o convite, a pessoa entra direto no grupo, sem criar senha."}</p>
            ) : (
              <>
                <p>Adicione alguém ao grupo <strong>{group.name}</strong> e envie o convite pelo WhatsApp.</p>
                <div className="pilha">
                  <Field rotulo="Nome" placeholder="Nome do amigo" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
                  <PhoneField rotulo="Celular" autoComplete="off" valor={phone} aoMudar={(v) => { setInvalid(false); setPhone(v); }}
                    erro={invalid ? t.campos.celularInvalido : null} />
                </div>
                <p className="pequeno texto-2">Quem já usa o Zerup mantém a própria conta. Quem é novo entra com um toque, sem senha.</p>
              </>
            )}
            {create.isError && <p role="alert" className="aviso">{mensagemDe(create.error)}</p>}
            <Button type="submit" largo ocupado={busy} disabled={!person && (!name.trim() || !phone)}
              icone={person ? <Link2 /> : <UserPlus />}>
              {existing ? "Compartilhar grupo" : active ? "Gerar novo link" : person ? "Gerar convite" : "Adicionar e convidar"}
            </Button>
          </form>
        )}
        {cancel.isError && <p role="alert" className="aviso">{mensagemDe(cancel.error)}</p>}
        {active && !existing && <Button variante="quieto" largo disabled={busy} onClick={revoke}>Cancelar convite</Button>}
      </div>
    </Sheet>
  );
}
