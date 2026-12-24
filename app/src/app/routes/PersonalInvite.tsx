import { tr } from "../../shared/locale";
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
    if (phone && !normalizePhone(phone)) return setInvalid(true);
    create.mutate({ name: name.trim(), phone: phone || undefined });
  }

  function revoke() {
    if (!target) return;
    cancel.mutate(target.id, { onSuccess: () => {
      toast("Convite cancelado. A pessoa continua no grupo.");
      close();
    } });
  }

  return (
    <Sheet aberta aoFechar={close} titulo={link ? (existing ? "Compartilhar grupo" : "Convite pronto") : person ? person.name : tr("Convidar participante", "Invite participant")}>
      <div className="pilha pilha--folgada convite-pessoal">
        {target && (
          <div className="convite-pessoal__nome">
            <Avatar nome={target.name} id={target.id} />
            <div><strong>{target.name}</strong><p className="texto-2 pequeno">{target.phone && formatPhone(target.phone)}</p></div>
          </div>
        )}
        {link ? (
          <>
            <p>{link.person.name} {tr("já faz parte de", "already belongs to")} <strong>{group.name}</strong>. {existing
              ? tr("O link abre o grupo com a conta que essa pessoa já usa.", "This link opens the group with their existing account.")
              : tr("Você já pode dividir despesas com essa pessoa.", "You can already share expenses with this person.")}</p>
            {!existing && <p className="texto-2 pequeno">{tr("A pessoa entra com um toque, sem senha. O link vale uma vez, por 7 dias. Mande no privado: quem abrir primeiro entra no lugar dela.", "One tap to join, no password. Single use, expires in 7 days. Send it privately: whoever opens it first joins in their place.")}</p>}
            <div className="pilha">
              <a className={classeBotao({ largo: true })} target="_blank" rel="noreferrer" href={link.whatsappUrl}>
                <MessageCircle size={20} /> {tr("Abrir no WhatsApp", "Open WhatsApp")}
              </a>
              <InviteQr key={link.url} url={link.url} />
              <Button variante="contorno" largo icone={copied ? <Check /> : <Copy />} onClick={async () => {
                if (await copiarTexto(link.url)) setCopied(true);
                else toast(t.amigos.naoCopiou, { erro: true });
              }}>{copied ? "Link copiado" : "Copiar link direto"}</Button>
              <input className="campo__entrada" readOnly aria-label={tr("Link do convite", "Invitation link")} value={link.url} onFocus={(e) => e.target.select()} />
            </div>
          </>
        ) : (
          <form className="pilha pilha--folgada" onSubmit={submit} noValidate>
            {person ? (
              <p>{existing ? tr("Compartilhe o endereço do grupo. A pessoa usa a conta que já tem.", "Share the group link. The recipient can use their existing account.")
                : active ? tr("O convite está pendente. Gerar outro link invalida o anterior.", "This invitation is pending. A new link replaces the previous one.")
                : tr("A pessoa entra com um toque e vê as despesas já lançadas no nome dela.", "They join with one tap and see the expenses already added for them.")}</p>
            ) : (
              <>
                <p>{tr("Adicione alguém ao grupo", "Add someone to the group")} <strong>{group.name}</strong> {tr("e envie o convite pelo WhatsApp.", "and send the invitation via WhatsApp.")}</p>
                <div className="pilha">
                  <Field rotulo={tr("Nome", "Name")} placeholder={tr("Nome do amigo", "Friend's name")} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
                  <PhoneField rotulo={tr("Celular (opcional)", "Phone number (optional)")} autoComplete="off" valor={phone} aoMudar={(v) => { setInvalid(false); setPhone(v); }}
                    erro={invalid ? t.campos.celularInvalido : null} />
                </div>
                <p className="pequeno texto-2">{tr("Quem receber o convite entra direto no grupo, sem criar senha.", "The recipient joins the group directly, without a password.")}</p>
              </>
            )}
            {create.isError && <p role="alert" className="aviso">{mensagemDe(create.error)}</p>}
            <Button type="submit" largo ocupado={busy} disabled={!person && !name.trim()}
              icone={person ? <Link2 /> : <UserPlus />}>
              {existing ? "Compartilhar grupo" : active ? "Gerar novo link" : person ? "Gerar convite" : "Adicionar e convidar"}
            </Button>
          </form>
        )}
        {cancel.isError && <p role="alert" className="aviso">{mensagemDe(cancel.error)}</p>}
        {active && !existing && <Button variante="quieto" largo disabled={busy} onClick={revoke}>{tr("Cancelar convite", "Cancel invitation")}</Button>}
      </div>
    </Sheet>
  );
}
