import { Camera, ScanLine, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { formatMoney } from "../../shared/money";
import type { ReceiptSuggestion } from "../../shared/receipt";
import { mensagemDe } from "../api";
import { useReceiptAction, useScanReceipt } from "../queries";
import { t } from "../strings";
import { useToast } from "./bits";
import { Button } from "./Button";

const LADO_MAXIMO = 1600;

/**
 * Reduz a foto no próprio aparelho antes de enviar: foto de celular chega a
 * 10 MB, e um recibo legível cabe em poucas centenas de kB.
 */
export async function reduzir(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    // formato que o navegador não decodifica: envia como veio e a API decide
    return file;
  }
}

export function Receipt({ expenseId, temRecibo, versao, bloqueado }: { expenseId: string; temRecibo: boolean; versao: number; bloqueado: boolean }) {
  const action = useReceiptAction(expenseId);
  const avisar = useToast();
  const entrada = useRef<HTMLInputElement>(null);
  const [preparando, setPreparando] = useState(false);
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  async function escolhido(file: File | undefined) {
    if (!file) return;
    setPreparando(true);
    try {
      const blob = await reduzir(file);
      action.mutate({ tipo: "enviar", blob }, { onSuccess: () => avisar(t.recibo.anexado), onError: erro });
    } finally {
      setPreparando(false);
    }
  }

  return (
    <section className="pagina__bloco secao">
      <h3>{t.recibo.titulo}</h3>
      {temRecibo && (
        <a href={`/api/expenses/${expenseId}/receipt?v=${versao}`} target="_blank" rel="noopener noreferrer">
          {/* `v` muda quando a despesa muda, para o navegador não mostrar a foto antiga */}
          <img className="recibo" src={`/api/expenses/${expenseId}/receipt?v=${versao}`} alt={t.recibo.alt} />
        </a>
      )}
      {!bloqueado && (
        <div className="linha-acoes">
          <Button variante="contorno" icone={<Camera />} ocupado={preparando || action.isPending} onClick={() => entrada.current?.click()}>
            {temRecibo ? t.recibo.trocar : t.recibo.anexar}
          </Button>
          {temRecibo && (
            <Button variante="quieto" icone={<Trash2 />} onClick={() => action.mutate({ tipo: "remover" }, { onSuccess: () => avisar(t.recibo.removido), onError: erro })}>
              {t.recibo.remover}
            </Button>
          )}
          <input
            ref={entrada}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void escolhido(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}
    </section>
  );
}

/**
 * Botão "ler por foto": a pessoa escolhe ou tira a foto, ela é reduzida no aparelho,
 * enviada para leitura, e a sugestão volta para quem chamou preencher a tela.
 */
export function ScanButton({
  rotulo,
  moeda,
  soTotal = false,
  aoLer,
}: {
  rotulo: string;
  moeda: string;
  /** A tela só usa nome, total e data: avisos sobre os itens não fazem sentido nela. */
  soTotal?: boolean;
  aoLer: (sugestao: ReceiptSuggestion, foto: Blob) => void;
}) {
  const scan = useScanReceipt();
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [preparando, setPreparando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [lido, setLido] = useState<string | null>(null);
  // no computador não há câmera a abrir: um botão só, que escolhe o arquivo
  const celular = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  async function escolhido(file: File | undefined) {
    if (!file) return;
    setAviso(null);
    setLido(null);
    setPreparando(true);
    try {
      const blob = await reduzir(file);
      // aguardado aqui mesmo (e não por retorno de chamada), para o resultado nunca se perder
      const s = await scan.mutateAsync({ blob, currency: moeda });
      const nada = soTotal ? s.totalMinor === null : s.items.length === 0 && s.totalMinor === null && !s.merchant;
      if (nada) {
        setAviso(soTotal ? t.leitura.semTotal : t.leitura.semNada);
        // o que deu para ler (nome, data) ainda é aproveitado
        if (soTotal && (s.merchant || s.date)) aoLer(s, blob);
        return;
      }
      const soma = s.items.reduce((a, i) => a + i.amountMinor, 0) + s.adjustments.reduce((a, i) => a + i.amountMinor, 0);
      if (soTotal) {
        // nada a avisar sobre itens
      } else if (s.warnings.includes("sum_mismatch") && s.totalMinor !== null) {
        setAviso(t.leitura.naoFecha(formatMoney(soma, moeda), formatMoney(s.totalMinor, moeda)));
      } else if (s.warnings.includes("no_items")) {
        setAviso(t.leitura.semItens);
      }
      // diz o que foi lido, para a pessoa saber o que conferir na tela
      setLido(
        t.leitura.resumo({
          nome: s.merchant,
          total: s.totalMinor !== null ? formatMoney(s.totalMinor, moeda) : null,
          itens: soTotal ? 0 : s.items.length,
        }),
      );
      aoLer(s, blob);
    } catch (err) {
      setAviso(mensagemDe(err));
    } finally {
      setPreparando(false);
    }
  }

  const ocupado = preparando || scan.isPending;
  return (
    <div className="pilha">
      <div className="linha-acoes">
        <Button variante="contorno" icone={<ScanLine />} ocupado={ocupado} onClick={() => camera.current?.click()}>
          {rotulo}
        </Button>
        {celular && (
          <Button variante="quieto" disabled={ocupado} onClick={() => galeria.current?.click()}>
            {t.leitura.daGaleria}
          </Button>
        )}
        {/* `capture` faz o celular abrir a câmera traseira direto, sem passar pela galeria */}
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void escolhido(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={galeria}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void escolhido(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {ocupado ? (
        <p className="lendo" role="status">
          <span className="gira" aria-hidden="true" />
          {t.leitura.lendo}
        </p>
      ) : (
        <>
          {lido && (
            <p className="lido" role="status">
              {lido}
            </p>
          )}
          {aviso && (
            <p className="aviso" role="alert">
              {aviso}
            </p>
          )}
          {!lido && !aviso && <p className="pequeno texto-2">{t.leitura.ajuda}</p>}
        </>
      )}
    </div>
  );
}
