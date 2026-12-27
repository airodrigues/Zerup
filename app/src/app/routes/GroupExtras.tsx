import { tr } from "../../shared/locale";
import { Copy, MessageCircle, NotebookPen, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, type FormEvent } from "react";
import { whatsappShareLink, wifiInviteUrl } from "../../shared/invite-text";
import type { GroupDetail } from "../../shared/schemas";
import { createWhatsappGroupLink, groupDescriptionText, groupInviteText } from "../../shared/whatsapp";
import { ApiError, mensagemDe } from "../api";
import { copiarTexto } from "../copiar";
import { instante } from "../format";
import { useGroupAction, useSaveNotes } from "../queries";
import { t } from "../strings";
import { useToast } from "../ui/bits";
import { Button, classeBotao } from "../ui/Button";
import { Field } from "../ui/Field";
import { Sheet } from "../ui/Sheet";

const linkDoGrupo = (group: GroupDetail) => `${location.origin}/grupos/${group.id}`;

function useCopiar() {
  const avisar = useToast();
  return async (texto: string, aviso: string) => {
    if (await copiarTexto(texto)) avisar(aviso);
    else avisar(t.amigos.naoCopiou, { erro: true });
  };
}

/** Vincular, abrir, trocar e desvincular o grupo de WhatsApp. Tudo por links. */
export function WhatsAppSection({ group }: { group: GroupDetail }) {
  const action = useGroupAction(group.id);
  const avisar = useToast();
  const copiar = useCopiar();
  const [link, setLink] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const comCelular = group.members.filter((m) => m.phone);
  const semCelular = group.members.length - comCelular.length;

  function vincular(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    action.mutate(
      { tipo: "editar", body: { whatsappUrl: link, version: group.version } },
      {
        onSuccess: () => {
          setLink("");
          avisar(t.whatsapp.vinculado);
        },
        onError: (err) => setErro(mensagemDe(err)),
      },
    );
  }

  return (
    <div className="secao">
      <span className="secao__titulo">{t.whatsapp.titulo}</span>
      {group.whatsappUrl ? (
        <div className="linha-acoes">
          <a className={classeBotao({ variante: "whatsapp" })} href={group.whatsappUrl} target="_blank" rel="noopener noreferrer">
            <span className="botao__icone" aria-hidden="true">
              <MessageCircle />
            </span>
            {t.whatsapp.abrirGrupo}
          </a>
          <Button
            variante="quieto"
            onClick={() =>
              action.mutate(
                { tipo: "editar", body: { whatsappUrl: null, version: group.version } },
                { onSuccess: () => avisar(t.whatsapp.desvinculado), onError: (err) => avisar(mensagemDe(err), { erro: true }) },
              )
            }
          >
            {t.whatsapp.desvincular}
          </Button>
        </div>
      ) : (
        <>
          <form className="pilha" onSubmit={vincular} noValidate>
            <Field
              rotulo={t.whatsapp.colar}
              placeholder={t.whatsapp.colarExemplo}
              value={link}
              erro={erro}
              onChange={(e) => setLink(e.target.value)}
              inputMode="url"
              autoComplete="off"
            />
            <ol className="pequeno texto-2" style={{ margin: 0, paddingLeft: "1.2em" }}>
              {t.whatsapp.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
            <div className="linha-acoes">
              <Button type="submit" pequeno ocupado={action.isPending} disabled={!link.trim()}>
                {t.whatsapp.salvarLink}
              </Button>
            </div>
          </form>
          {comCelular.length > 1 && (
            <div className="pilha">
              <a
                className={classeBotao({ variante: "whatsapp", largo: true })}
                href={createWhatsappGroupLink(comCelular.map((m) => m.phone!))}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="botao__icone" aria-hidden="true">
                  <MessageCircle />
                </span>
                {t.whatsapp.criar}
              </a>
              <p className="pequeno texto-2">
                {t.whatsapp.criarAjuda} {semCelular > 0 ? t.whatsapp.faltaCelular(semCelular) : ""}
              </p>
            </div>
          )}
        </>
      )}
      <Button
        variante="quieto"
        pequeno
        icone={<Copy />}
        onClick={() => copiar(groupDescriptionText({ groupName: group.name, url: linkDoGrupo(group) }), t.whatsapp.descricaoCopiada)}
      >
        {t.whatsapp.copiarDescricao}
      </Button>
    </div>
  );
}

/** Link e QR para quem já tem conta entrar no grupo. */
export function GroupInviteSection({ group }: { group: GroupDetail }) {
  const action = useGroupAction(group.id);
  const avisar = useToast();
  const copiar = useCopiar();
  const [qr, setQr] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const url = group.inviteCode ? `${location.origin}/g/${group.inviteCode}` : null;

  useEffect(() => {
    let vivo = true;
    if (!url) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(url, { margin: 1, width: 440, color: { dark: "#14213d", light: "#ffffff" } })
      .then((data) => vivo && setQr(data))
      .catch(() => vivo && setQr(null));
    return () => {
      vivo = false;
    };
  }, [url]);

  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  return (
    <div className="secao">
      <span className="secao__titulo">{t.conviteGrupo.titulo}</span>
      <p className="pequeno texto-2">{tr("Convite válido por 7 dias. Novos membros verão o histórico de despesas do grupo.", "This invitation expires in 7 days. New members will see the group expense history.")}</p>
      {url ? <p>{group.autoJoin ? tr("Entrada automática", "Automatic entry") : tr("Aprovação obrigatória", "Approval required")}</p> : <label><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> {tr("Permitir entrada sem aprovação", "Allow joining without approval")}</label>}
      {(url ? group.autoJoin : auto) && group.members.some((m) => m.registrationStatus !== "confirmed") && (
        <p className="pequeno">{tr("Quem você já adicionou e ainda não tem conta entraria repetido por este link. Para essas pessoas, use o convite pessoal.",
          "People you already added who have no account yet would join twice through this link. Send them a personal invitation instead.")}</p>
      )}
      {url ? (
        <>
          {qr && <img className="qr" src={qr} alt={t.conviteGrupo.qrAlt} width={220} height={220} />}
          <div className="linha-acoes">
            <a
              className={classeBotao({ variante: "whatsapp" })}
              href={whatsappShareLink(groupInviteText({ groupName: group.name, url: wifiInviteUrl(url) }))}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="botao__icone" aria-hidden="true">
                <MessageCircle />
              </span>
              {t.whatsapp.enviar}
            </a>
            <Button variante="contorno" icone={<Copy />} onClick={() => copiar(url, t.amigos.linkCopiado)}>
              {t.amigos.copiarLink}
            </Button>
            <Button
              variante="quieto"
              onClick={() => action.mutate({ tipo: "revogarLink" }, { onSuccess: () => avisar(t.conviteGrupo.revogado), onError: erro })}
            >
              {t.conviteGrupo.revogar}
            </Button>
          </div>
        </>
      ) : (
        <div className="linha-acoes">
          <Button variante="contorno" icone={<QrCode />} ocupado={action.isPending} onClick={() => action.mutate({ tipo: "gerarLink", auto }, { onError: erro })}>
            {t.conviteGrupo.gerar}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Notas do grupo: o texto na página e a folha de edição, com controle de edição concorrente. */
export function NotesBlock({ group }: { group: GroupDetail }) {
  const save = useSaveNotes(group.id);
  const avisar = useToast();
  const [aberta, setAberta] = useState(false);
  const [texto, setTexto] = useState("");
  const [versao, setVersao] = useState(0);
  const [alheio, setAlheio] = useState<string | null>(null);

  function abrir() {
    setTexto(group.notes.text);
    setVersao(group.notes.version);
    setAlheio(null);
    save.reset();
    setAberta(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    save.mutate(
      { text: texto, version: versao },
      {
        onSuccess: () => {
          avisar(t.notas.salvas);
          setAberta(false);
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            // a pessoa não perde o que escreveu: vê o texto que ganhou e concilia
            const notas = err.extra.notes as { text: string; version: number } | undefined;
            if (notas) {
              setAlheio(notas.text);
              setVersao(notas.version);
            }
          }
        },
      },
    );
  }

  return (
    <>
      <div className="pagina__bloco">
        <div className="notas">
          <div className="notas__topo">
            <h3>{t.notas.titulo}</h3>
            <Button variante="quieto" pequeno icone={<NotebookPen />} onClick={abrir}>
              {t.notas.editar}
            </Button>
          </div>
          {group.notes.text ? <p className="notas__texto">{group.notes.text}</p> : <p className="pequeno texto-2">{t.notas.vazio}</p>}
          {group.notes.updatedAt && group.notes.updatedByName && (
            <p className="pequeno texto-2">{t.notas.por(group.notes.updatedByName, instante(group.notes.updatedAt))}</p>
          )}
        </div>
      </div>

      <Sheet aberta={aberta} aoFechar={() => setAberta(false)} titulo={t.notas.titulo}>
        <form className="pilha pilha--folgada" onSubmit={enviar}>
          {save.isError && <p className="aviso" role="alert">{alheio !== null ? t.notas.conflito : mensagemDe(save.error)}</p>}
          <div className="campo">
            <label className="so-leitor" htmlFor="notas-texto">
              {t.notas.titulo}
            </label>
            <textarea
              id="notas-texto"
              className="campo__entrada"
              style={{ minHeight: 200, padding: "12px 16px" }}
              maxLength={5000}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </div>
          {alheio !== null && (
            <div className="pilha">
              <h3>{t.notas.textoNovo}</h3>
              <p className="nota">{alheio}</p>
            </div>
          )}
          <Button type="submit" largo ocupado={save.isPending}>
            {t.notas.salvar}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
