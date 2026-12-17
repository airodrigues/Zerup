import { drawingSprite, type AvatarMap } from "../../shared/avatars";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { t } from "../strings";

/* ---------- Avatar ---------- */

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const a = partes[0]?.[0] ?? "?";
  const b = partes.length > 1 ? partes[partes.length - 1]![0]! : "";
  return (a + b).toUpperCase();
}

/** Cor estável por pessoa, tirada das vias da nota. */
function tom(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % 4;
}

export const AvatarContext = createContext<AvatarMap>({});

export function Avatar({ nome, id, tamanho, escolha }: {
  nome: string; id?: string; tamanho?: "pequeno" | "grande"; escolha?: string | null;
}) {
  const avatars = useContext(AvatarContext);
  const key = escolha === undefined && id ? avatars[id] : escolha;
  const sprite = key ? drawingSprite(key) : null;
  const photo = id && key?.startsWith("foto-") ? "/api/avatars/" + id + "/" + key : null;
  const [failed, setFailed] = useState<string | null>(null);
  const n = tom(id ?? nome);
  const classes = ["avatar", n > 0 && "avatar--" + n, tamanho && "avatar--" + tamanho].filter(Boolean).join(" ");
  return (
    <span className={classes} aria-hidden="true">
      {sprite ? <span className="avatar__arte" style={{
        backgroundImage: `url(${sprite.sheet})`,
        backgroundPosition: (sprite.cell % 4) * 100 / 3 + "% " + Math.floor(sprite.cell / 4) * 100 / 3 + "%",
      }} /> : photo && failed !== photo ?
        <img alt="" src={photo} onError={() => setFailed(photo)} /> : iniciais(nome)}
    </span>
  );
}

/* ---------- Comanda ---------- */

export function Comanda({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={`comanda-sombra ${className ?? ""}`}>
      <div className="comanda">{children}</div>
    </div>
  );
}

/* ---------- Estado vazio e carregando ---------- */

export function EmptyState({
  icone,
  titulo,
  children,
  acao,
}: {
  icone?: ReactNode;
  titulo: string;
  children?: ReactNode;
  acao?: ReactNode;
}) {
  return (
    <div className="vazio">
      {icone && <span className="vazio__icone">{icone}</span>}
      <h2>{titulo}</h2>
      {children && <p className="texto-2">{children}</p>}
      {acao}
    </div>
  );
}

export function Loading() {
  return (
    <div className="carregando" role="status">
      <span className="gira" />
      <span className="so-leitor">{t.app.carregando}</span>
    </div>
  );
}

/* ---------- Avisos rápidos ---------- */

type Torrada = { id: number; texto: string; erro: boolean };
const ToastContext = createContext<(texto: string, opts?: { erro?: boolean }) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<Torrada[]>([]);
  const seq = useRef(0);
  const avisar = useCallback((texto: string, opts?: { erro?: boolean }) => {
    const id = ++seq.current;
    setItens((atual) => [...atual.slice(-2), { id, texto, erro: !!opts?.erro }]);
    setTimeout(() => setItens((atual) => atual.filter((x) => x.id !== id)), opts?.erro ? 5000 : 3000);
  }, []);
  const valor = useMemo(() => avisar, [avisar]);

  // Uma folha modal (<dialog>) fica na "camada do topo" do navegador, acima de qualquer
  // z-index: o aviso saía atrás dela e a pessoa não via nada. Como popover, o aviso
  // também vai para a camada do topo; reabrir a cada aviso o põe por cima da folha aberta.
  const caixa = useRef<HTMLDivElement>(null);
  const ultimo = itens[itens.length - 1]?.id;
  useEffect(() => {
    const el = caixa.current;
    if (!el || typeof el.showPopover !== "function") return;
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      if (ultimo !== undefined) el.showPopover();
    } catch {
      // navegador sem popover: o aviso continua aparecendo fora das folhas
    }
  }, [ultimo]);

  return (
    <ToastContext.Provider value={valor}>
      {children}
      <div ref={caixa} className="torradas" aria-live="polite" popover="manual">
        {itens.map((x) => (
          <div key={x.id} className={x.erro ? "torrada torrada--erro" : "torrada"} role={x.erro ? "alert" : "status"}>
            {x.texto}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/* ---------- Marca ---------- */

export function Marca() {
  return (
    <span className="marca" aria-label={t.app.nome}>
      {t.app.nome}
    </span>
  );
}
