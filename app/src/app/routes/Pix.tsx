import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageCircle, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { whatsappLink, whatsappShareLink } from "../../shared/invite-text";
import { formatMoney } from "../../shared/money";
import { formatPhone } from "../../shared/phone";
import { normalizeKey, pixTypes, type Pix, type PixPayment, type PixType } from "../../shared/pix";
import type { DebtDto, GroupDetail, Me } from "../../shared/schemas";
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
    <h3>Minha chave Pix</h3>
    {profile.isPending ? <Loading /> : profile.isError ?
      <Button variante="quieto" onClick={() => profile.refetch()}>Carregar chave Pix</Button> :
      <PixForm me={me} initial={profile.data} key={JSON.stringify(profile.data)} />}
  </section>;
}

function PixForm({ me, initial }: { me: Me; initial: Pix | null }) {
  const [type, setType] = useState<PixType>(initial?.type ?? "Celular");
  const [key, setKey] = useState(initial?.key ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const toast = useToast();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (body: Pix | null) => api<Pix | null>("/me/pix", { method: "PUT", body }),
    onSuccess: (result) => {
      qc.setQueryData(["pix", me.id], result);
      toast(result ? "Chave Pix salva." : "Chave Pix removida.");
    },
  });
  return <form className="pilha" onSubmit={e => { e.preventDefault(); save.mutate({ type, key, city }); }}>
    <p className="pequeno texto-2">Após o fechamento, quem deve a você poderá ver sua chave e o valor do acerto. Use uma chave já cadastrada no banco.</p>
    {me.phone && <Button variante="contorno" icone={<Smartphone />} onClick={() => {
      setType("Celular"); setKey(me.phone!);
    }}>Usar meu celular · {formatPhone(me.phone)}</Button>}
    <SelectField rotulo="Tipo de chave" value={type} onChange={e => { setType(e.target.value as PixType); setKey(""); }}>
      {pixTypes.map(v => <option key={v}>{v}</option>)}
    </SelectField>
    <Field rotulo="Chave Pix" value={key} autoCapitalize="none" autoCorrect="off" spellCheck={false} required
      inputMode={type === "Celular" ? "tel" : type === "E-mail" ? "email" : type === "Aleatória" ? "text" : "numeric"}
      maxLength={100} onChange={e => setKey(e.target.value)} />
    <Field rotulo="Cidade do recebedor" ajuda="Usada para gerar o QR Code do Pix." value={city} required minLength={2} maxLength={60} onChange={e => setCity(e.target.value)} />
    {key && !normalizeKey(type, key) && <p className="pequeno texto-2">Confira se a chave corresponde ao tipo escolhido.</p>}
    {save.isError && <p className="aviso" role="alert">{mensagemDe(save.error)}</p>}
    <div className="linha-acoes">
      <Button type="submit" ocupado={save.isPending} disabled={!normalizeKey(type, key) || city.trim().length < 2 ||
        (initial?.key === key && initial.city === city && initial.type === type)}>Salvar Pix</Button>
      {initial && <Button variante="quieto" disabled={save.isPending} onClick={() => {
        if (window.confirm("Remover a chave Pix dos seus acertos?")) save.mutate(null);
      }}>Remover chave</Button>}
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
  if (!group.canClose) return <p className="texto-2">Quem criou o grupo ou administra o Zerup pode {closing ? "encerrar" : "reabrir"} a conta.</p>;
  return <>
    <p className="texto-2 pequeno">{closing
      ? "As despesas ficarão bloqueadas. Quem deve receberá um aviso no Zerup e poderá consultar o Pix nos acertos em reais, se a chave estiver cadastrada."
      : "As despesas poderão ser alteradas novamente. Os acertos registrados serão mantidos. Códigos Pix já copiados continuam válidos."}</p>
    {action.isError && <p role="alert" className="aviso">{mensagemDe(action.error)}</p>}
    <Button ocupado={action.isPending} onClick={() => action.mutate()}>
      {closing ? (group.hasPending ? "Encerrar e avisar" : "Encerrar conta") : "Reabrir conta"}
    </Button>
  </>;
}

export function PixSheet({ group, debt, me, close, register }: {
  group: GroupDetail; debt: DebtDto; me: string; close: () => void; register: () => void;
}) {
  const receiving = me === debt.to;
  const other = group.members.find(m => m.id === (receiving ? debt.from : debt.to));
  const money = formatMoney(debt.amount, "BRL");
  const toast = useToast();
  const current = group.closedAt && group.debts.some(d => d.currency === "BRL" && d.to === debt.to && d.from === debt.from && d.amount === debt.amount);
  const payment = useQuery({
    queryKey: ["pix", group.id, debt.from, debt.to, debt.amount, group.closedAt],
    queryFn: () => api<PixPayment>("/groups/" + group.id + "/pix", { body: debt }),
    enabled: !!current, gcTime: 0, staleTime: 0, retry: false,
  });
  const pix = payment.data;
  const image = useQuery({
    queryKey: ["pix", "qr", group.id, debt.from, debt.to, payment.dataUpdatedAt],
    queryFn: () => QRCode.toDataURL(pix!.code, { margin: 4, width: 500, errorCorrectionLevel: "M" }),
    enabled: !!pix, gcTime: 0, retry: false,
  });
  const [manual, setManual] = useState("");
  async function copy(text: string, message: string) {
    if (await copiarTexto(text)) { setManual(""); toast(message); }
    else setManual(text);
  }
  const share = "Acerto de " + group.name + " · " + money + "\nMinha chave Pix\n" + pix?.key +
    "\n\nConfira o valor atualizado antes de pagar\n" + location.origin + "/grupos/" + group.id + "?acertos=1";
  return <Sheet aberta aoFechar={close} titulo={receiving ? "Receber por Pix" : "Pagar por Pix"}>
    <div className="pilha pix-acerto">
      <p>{receiving ? "Você recebe de " : "Você paga a "}<strong>{other?.name}</strong></p>
      <h2>{money}</h2>
      {!current || payment.isError ? <p className="aviso">Acerto indisponível. Atualize os saldos antes de pagar.</p> :
        payment.isPending || payment.isFetching ? <Loading /> : pix ? <>
          <Button largo icone={<Copy />} onClick={() => copy(pix.code, "Código Pix copiado com o valor.")}>Pix Copia e Cola</Button>
          <p className="texto-2 pequeno">{receiving ? "Compartilhe com quem vai pagar ou mostre o QR Code." : "Cole no app do banco e confira o destinatário e o valor antes de confirmar."}</p>
          {image.data && <img src={image.data} alt={"QR Code Pix de " + money} width={190} height={190} />}
          <p className="pix-chave">{pix.key}</p>
          <Button variante="contorno" icone={<Copy />} onClick={() => copy(pix.key, "Chave Pix copiada.")}>Copiar só a chave</Button>
          {receiving && <a className="botao botao--whatsapp" href={other?.phone ? whatsappLink(other.phone, share) : whatsappShareLink(share)}
            target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> Compartilhar no WhatsApp</a>}
          {manual && <textarea readOnly aria-label="Selecione para copiar" value={manual} onFocus={e => e.target.select()} />}
        </> : receiving ? <Link className="botao" to="/conta#pix">Cadastrar minha chave Pix</Link>
          : <p className="texto-2">A chave Pix ainda não foi cadastrada. Combine o pagamento com {other?.name}.</p>}
      {current && <Button variante="quieto" onClick={register}>{receiving ? "Já recebi" : "Já paguei"}</Button>}
    </div>
  </Sheet>;
}
