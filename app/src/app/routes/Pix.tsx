import { tr } from "../../shared/locale";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageCircle, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { whatsappLink, whatsappShareLink } from "../../shared/invite-text";
import { formatMoney } from "../../shared/money";
import { formatPhone } from "../../shared/phone";
import { normalizeKey, pixTypes, type Pix, type PixPayment, type PixType } from "../../shared/pix";
import type { GroupDetail, Me, Person } from "../../shared/schemas";
import { api, mensagemDe } from "../api";
import { copiarTexto } from "../copiar";
import { chaves, useRefreshLedger } from "../queries";
import { Loading, useToast } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, SelectField } from "../ui/Field";
import { Sheet } from "../ui/Sheet";

export function PixProfile({ me }: { me: Me }) {
  useEffect(() => {
    if (location.hash === "#pix") document.getElementById("pix")?.scrollIntoView();
  }, []);
  const profile = useQuery({ queryKey: ["pix", me.id], queryFn: () => api<Pix | null>("/me/pix"), gcTime: 0, retry: false });
  return <section className="pagina__bloco pilha pilha--folgada" id="pix">
    <h3>{tr("Minha chave Pix", "My Pix key")}</h3>
    {profile.isPending ? <Loading /> : profile.isError ?
      <Button variante="quieto" onClick={() => profile.refetch()}>{tr("Carregar chave Pix", "Load Pix key")}</Button> :
      <PixForm me={me} initial={profile.data} key={JSON.stringify(profile.data)} />}
  </section>;
}

function PixForm({ me, initial }: { me: Me; initial: Pix | null }) {
  const [type, setType] = useState<PixType>(initial?.type ?? "Celular");
  const [key, setKey] = useState(initial?.key ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  // Chave antiga foi salva com a promessa de só aparecer no fechamento: continua assim até a pessoa mudar.
  const [anytime, setAnytime] = useState(initial ? !!initial.anytime : true);
  const toast = useToast();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (body: Pix | null) => api<Pix | null>("/me/pix", { method: "PUT", body }),
    onSuccess: (result) => {
      qc.setQueryData(["pix", me.id], result);
      toast(result ? "Chave Pix salva." : "Chave Pix removida.");
    },
  });
  return <form className="pilha" onSubmit={e => { e.preventDefault(); save.mutate({ type, key, city, anytime }); }}>
    <p className="pequeno texto-2">{tr("Quem deve a você em reais pode ver sua chave e o valor do acerto. Use uma chave já cadastrada no banco.", "People who owe you in BRL can view your Pix key and the amount due. Use a key registered with your bank.")}</p>
    {me.phone && <Button variante="contorno" icone={<Smartphone />} onClick={() => {
      setType("Celular"); setKey(me.phone!);
    }}>{tr("Usar meu celular ·", "Use my phone ·")} {formatPhone(me.phone)}</Button>}
    <SelectField rotulo={tr("Tipo de chave", "Key type")} value={type} onChange={e => { setType(e.target.value as PixType); setKey(""); }}>
      {pixTypes.map(v => <option key={v} value={v}>{tr(v,{Celular:"Phone",CPF:"CPF",CNPJ:"CNPJ","E-mail":"Email","Aleatória":"Random"}[v])}</option>)}
    </SelectField>
    <Field rotulo={tr("Chave Pix", "Pix key")} value={key} autoCapitalize="none" autoCorrect="off" spellCheck={false} required
      inputMode={type === "Celular" ? "tel" : type === "E-mail" ? "email" : type === "Aleatória" ? "text" : "numeric"}
      maxLength={100} onChange={e => setKey(e.target.value)} />
    <Field rotulo={tr("Cidade do recebedor", "Recipient city")} ajuda={tr("Usada para gerar o QR Code do Pix.", "Used for the Pix QR code.")} value={city} required minLength={2} maxLength={60} onChange={e => setCity(e.target.value)} />
    <label className="interruptor">
      <input type="checkbox" checked={anytime} onChange={e => setAnytime(e.target.checked)} />
      <span>
        <strong>{tr("Mostrar durante a viagem", "Show while the trip is open")}</strong>
        <span className="pequeno texto-2" style={{ display: "block" }}>{tr("Vale para grupos abertos e despesas entre amigos. Desligado, a chave só aparece depois do fechamento do grupo.", "Applies to open groups and expenses between friends. When off, the key only appears after the group is closed.")}</span>
      </span>
    </label>
    {key && !normalizeKey(type, key) && <p className="pequeno texto-2">{tr("Confira se a chave corresponde ao tipo escolhido.", "Check that the key matches its type.")}</p>}
    {save.isError && <p className="aviso" role="alert">{mensagemDe(save.error)}</p>}
    <div className="linha-acoes">
      <Button type="submit" ocupado={save.isPending} disabled={!normalizeKey(type, key) || city.trim().length < 2 ||
        (initial?.key === key && initial.city === city && initial.type === type && !!initial.anytime === anytime)}>{tr("Salvar Pix", "Save Pix")}</Button>
      {initial && <Button variante="quieto" disabled={save.isPending} onClick={() => {
        if (window.confirm("Remover a chave Pix dos seus acertos?")) save.mutate(null);
      }}>{tr("Remover chave", "Remove key")}</Button>}
    </div>
  </form>;
}

export function Closing({ group, done }: { group: GroupDetail; done: () => void }) {
  const refresh = useRefreshLedger();
  const qc = useQueryClient();
  const closing = !group.closedAt;
  const action = useMutation({
    mutationFn: () => api<{ group: GroupDetail }>("/groups/" + group.id + "/closing", {
      body: { close: closing, version: group.version, debts: group.debts },
    }),
    onSuccess: res => { qc.setQueryData(chaves.group(group.id), res.group); done(); },
    onSettled: () => refresh(),
  });
  if (!group.canClose) return <p className="texto-2">{tr("Quem criou o grupo pode", "The group owner can")} {closing ? tr("encerrar","close") : tr("reabrir","reopen")} {tr("a conta.", "the bill.")}</p>;
  return <>
    <p className="texto-2 pequeno">{closing
      ? tr("As despesas ficarão bloqueadas. Quem deve receberá um aviso no Zerup e poderá consultar o Pix nos acertos em reais, se a chave estiver cadastrada.", "Expenses will be locked. Debtors will be notified in Zerup and can use Pix for BRL payments if a key is available.")
      : tr("As despesas poderão ser alteradas novamente. Os acertos registrados serão mantidos. Códigos Pix já copiados continuam válidos.", "Expenses will be editable again. Payments will be kept and copied Pix codes will remain valid.")}</p>
    {action.isError && <p role="alert" className="aviso">{mensagemDe(action.error)}</p>}
    <Button ocupado={action.isPending} onClick={() => action.mutate()}>
      {closing ? (group.hasPending ? "Encerrar e avisar" : "Encerrar conta") : "Reabrir conta"}
    </Button>
  </>;
}

export function PixSheet({ other, debt, me, group, current, close, register }: {
  other: Person | undefined;
  debt: { from: string; to: string; amount: number };
  me: string;
  /** Nulo para o que se deve fora de grupo. */
  group: { id: string; name: string; closed: boolean } | null;
  /** A dívida mostrada ainda é a que está em aberto. */
  current: boolean;
  close: () => void;
  register: () => void;
}) {
  const receiving = me === debt.to;
  const money = formatMoney(debt.amount, "BRL");
  const toast = useToast();
  const payment = useQuery({
    queryKey: ["pix", group?.id ?? "", debt.from, debt.to, debt.amount, group?.closed],
    queryFn: () => api<PixPayment>("/payments/pix", { body: {
      otherId: receiving ? debt.from : debt.to, groupId: group?.id ?? null, amountMinor: debt.amount, receiving,
    } }),
    enabled: current, gcTime: 0, staleTime: 0, retry: false,
  });
  const onlyClosed = !!payment.data && "onlyClosed" in payment.data;
  const pix = payment.data && "code" in payment.data ? payment.data : null;
  const image = useQuery({
    queryKey: ["pix", "qr", group?.id ?? "", debt.from, debt.to, payment.dataUpdatedAt],
    queryFn: () => QRCode.toDataURL(pix!.code, { margin: 4, width: 500, errorCorrectionLevel: "M" }),
    enabled: !!pix, gcTime: 0, retry: false,
  });
  const [manual, setManual] = useState("");
  async function copy(text: string, message: string) {
    if (await copiarTexto(text)) { setManual(""); toast(message); }
    else setManual(text);
  }
  const share = "Acerto de " + (group?.name ?? "despesas entre nós") + " · " + money + "\nMinha chave Pix\n" + pix?.key +
    "\n\nConfira o valor atualizado antes de pagar\n" + location.origin + (group ? "/grupos/" + group.id + "?acertos=1" : "/amigos/" + me);
  return <Sheet aberta aoFechar={close} titulo={receiving ? "Receber por Pix" : "Pagar por Pix"}>
    <div className="pilha pix-acerto">
      <p>{receiving ? "Você recebe de " : "Você paga a "}<strong>{other?.name}</strong></p>
      <h2>{money}</h2>
      {!current || payment.isError ? <p className="aviso">{tr("Acerto indisponível. Atualize os saldos antes de pagar.", "Payment unavailable. Refresh balances first.")}</p> :
        payment.isPending || payment.isFetching ? <Loading /> : pix ? <>
          <Button largo icone={<Copy />} onClick={() => copy(pix.code, tr("Código Pix copiado com o valor.", "Pix code copied with the amount."))}>{tr("Pix Copia e Cola", "Pix copy and paste")}</Button>
          <p className="texto-2 pequeno">{receiving ? tr("Compartilhe com quem vai pagar ou mostre o QR Code.","Share with the payer or show the QR code.") : tr("Cole no app do banco e confira o destinatário e o valor antes de confirmar.", "Paste into your banking app and verify the recipient and amount.")}</p>
          {image.data && <img src={image.data} alt={"QR Code Pix de " + money} width={190} height={190} />}
          <p className="pix-chave">{pix.key}</p>
          <Button variante="contorno" icone={<Copy />} onClick={() => copy(pix.key, tr("Chave Pix copiada.","Pix key copied."))}>{tr("Copiar só a chave", "Copy key only")}</Button>
          {receiving && <a className="botao botao--whatsapp" href={other?.phone ? whatsappLink(other.phone, share) : whatsappShareLink(share)}
            target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> {tr("Compartilhar no WhatsApp", "Share via WhatsApp")}</a>}
          {manual && <textarea readOnly aria-label={tr("Selecione para copiar", "Select to copy")} value={manual} onFocus={e => e.target.select()} />}
        </> : receiving ? <Link className="botao" to="/conta#pix">{tr("Cadastrar minha chave Pix", "Add my Pix key")}</Link>
          : onlyClosed ? <p className="texto-2">{other?.name} {tr("só mostra a chave Pix depois do fechamento do grupo. Combine o pagamento diretamente.", "only shows the Pix key after the group is closed. Arrange the payment directly.")}</p>
          : <p className="texto-2">{tr("A chave Pix ainda não foi cadastrada. Combine o pagamento com", "No Pix key is available. Arrange payment with")} {other?.name}.</p>}
      {current && !group?.closed && pix && <p className="pequeno texto-2">{tr("O valor pode mudar se novas despesas forem lançadas.", "The amount may change if new expenses are added.")}</p>}
      {current && <Button variante="quieto" onClick={register}>{receiving ? tr("Já recebi", "I received it") : tr("Já paguei", "I paid")}</Button>}
    </div>
  </Sheet>;
}
