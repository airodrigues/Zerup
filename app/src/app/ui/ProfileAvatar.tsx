import { tr } from "../../shared/locale";
import { Camera, Check, ImagePlus, Minus, Plus } from "lucide-react";
import { useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { AVATAR_ITEMS, MAX_PHOTO_BYTES, PHOTO_SIZE } from "../../shared/avatars";
import type { Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { useSaveAvatar } from "../queries";
import { Avatar, AvatarContext, useToast } from "./bits";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import "../styles/avatar.css";

export function ProfileAvatar({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const current = useContext(AvatarContext)[me.id] ?? null;
  return <>
    <button className="perfil-avatar" aria-label={tr("Alterar foto ou avatar", "Change photo or avatar")} onClick={() => setOpen(true)}>
      <Avatar nome={me.name} id={me.id} tamanho="grande" />
      <span><Camera size={16} /></span>
    </button>
    {open && <AvatarPicker me={me} current={current} close={() => setOpen(false)} />}
  </>;
}

const center = { x: 0, y: 0, zoom: 1 };
type Crop = typeof center;

function clampCrop(image: HTMLImageElement, next: Crop) {
  const scale = next.zoom / Math.min(image.naturalWidth, image.naturalHeight);
  const limit = (size: number, value: number) => {
    const max = Math.max(0, (size * scale - 1) / 2);
    return Math.max(-max, Math.min(value, max));
  };
  return { zoom: next.zoom, x: limit(image.naturalWidth, next.x), y: limit(image.naturalHeight, next.y) };
}

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
}

function AvatarPicker({ me, current, close }: { me: Me; current: string | null; close: () => void }) {
  const [selected, setSelected] = useState(current);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const pending = useRef<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState(center);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; start: Crop } | null>(null);
  const save = useSaveAvatar(me.id);
  const toast = useToast();
  const busy = reading || save.isPending;

  useEffect(() => () => { if (pending.current) URL.revokeObjectURL(pending.current.src); }, []);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.src); }, [image]);
  useLayoutEffect(() => {
    if (!image || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!;
    const scale = PHOTO_SIZE * crop.zoom / Math.min(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (PHOTO_SIZE - w) / 2 + crop.x * PHOTO_SIZE, (PHOTO_SIZE - h) / 2 + crop.y * PHOTO_SIZE, w, h);
  }, [image, crop]);

  async function readPhoto(photo: File) {
    setError("");
    if (photo.size > 32 * 1024 * 1024 || photo.type === "image/svg+xml") {
      setError(tr("Escolha uma foto de até 32 MB em JPG, PNG ou WebP.", "Choose a JPG, PNG or WebP photo up to 32 MB."));
      return;
    }
    setReading(true);
    const source = new Image();
    pending.current = source;
    source.src = URL.createObjectURL(photo);
    try {
      await source.decode();
      pending.current = null;
      setCrop(center);
      setImage(source);
    } catch {
      pending.current = null;
      URL.revokeObjectURL(source.src);
      setError(tr("Não consegui abrir a imagem. Tente uma foto em JPG, PNG ou WebP.", "Unable to open image. Try JPG, PNG or WebP."));
    } finally {
      setReading(false);
    }
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!image || !d || d.id !== e.pointerId) return;
    const width = e.currentTarget.clientWidth;
    setCrop(clampCrop(image, {
      ...d.start, x: d.start.x + (e.clientX - d.x) / width, y: d.start.y + (e.clientY - d.y) / width,
    }));
  }

  async function confirm() {
    setError("");
    setReading(true);
    try {
      let choice: string | Blob | null = selected;
      if (image && canvas.current) {
        const blob = await encode(canvas.current, .89);
        if (!blob || blob.size > MAX_PHOTO_BYTES) {
          const smaller = await encode(canvas.current, .72);
          if (!smaller || smaller.size > MAX_PHOTO_BYTES) {
            setError(tr("Não consegui preparar a foto. Escolha outra imagem.", "Unable to prepare photo. Choose another image."));
            return;
          }
          choice = smaller;
        } else choice = blob;
      }
      await save.mutateAsync(choice);
      toast("Avatar atualizado.");
      close();
    } catch (e) {
      setError(mensagemDe(e));
    } finally {
      setReading(false);
    }
  }

  return <Sheet aberta aoFechar={close} titulo={image ? "Ajustar foto" : "Seu avatar"}>
    <div className="escolher-avatar">
      <input hidden type="file" ref={file} accept="image/*" aria-label={tr("Arquivo da foto", "Photo file")}
        onChange={e => {
          const first = e.target.files?.[0];
          e.target.value = "";
          if (first) void readPhoto(first);
        }} />
      {image ? <div className="avatar-recorte">
        <canvas width={PHOTO_SIZE} height={PHOTO_SIZE} ref={canvas} tabIndex={0}
          aria-label={tr("Arraste a imagem ou use as setas para ajustar a posição", "Drag or use the arrow keys to adjust the position")}
          onPointerDown={e => {
            if (!e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: crop };
          }}
          onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={e => {
            if (!e.key.startsWith("Arrow")) return;
            e.preventDefault();
            setCrop(clampCrop(image, { ...crop,
              x: crop.x + (e.key === "ArrowRight" ? .04 : e.key === "ArrowLeft" ? -.04 : 0),
              y: crop.y + (e.key === "ArrowDown" ? .04 : e.key === "ArrowUp" ? -.04 : 0),
            }));
          }} />
        <p className="pequeno texto-2">{tr("Arraste a foto para enquadrar o rosto.", "Drag to frame your face.")}</p>
        <div><Minus size={18} /><input type="range" aria-label={tr("Zoom da foto", "Photo zoom")} min={1} max={3} step={.01} value={crop.zoom}
          onChange={e => setCrop(clampCrop(image, { ...crop, zoom: Number(e.target.value) }))} /><Plus size={18} /></div>
        <Button variante="quieto" onClick={() => file.current?.click()} disabled={busy}>{tr("Escolher outra foto", "Choose another photo")}</Button>
      </div> : <>
        <div className="avatar-opcoes">
          <Avatar nome={me.name} id={me.id} escolha={selected} tamanho="grande" />
          <div>
            <Button pequeno variante="contorno" icone={<ImagePlus />} onClick={() => file.current?.click()} disabled={busy}>{tr("Escolher foto", "Choose photo")}</Button>
            <Button pequeno variante="quieto" onClick={() => { setSelected(null); setError(""); }} disabled={busy || !selected}>{tr("Usar iniciais", "Use initials")}</Button>
          </div>
        </div>
        {([["Pessoas", "pessoas"], ["Bichos", "bichos"], [tr("Futebol", "Football"), "futebol"]] as const).map(([title, group]) => <div key={title}>
          <h3>{title}</h3>
          <div className="avatar-grade" role="group" aria-label={title}>
            {AVATAR_ITEMS.filter(item => item.group === group).map(({ key, label }) => (
              <button key={key} aria-label={label} aria-pressed={selected === key} disabled={busy}
                onClick={() => { setSelected(key); setError(""); }}>
                <Avatar nome={label} escolha={key} />
                {selected === key && <span className="avatar-marca"><Check size={13} strokeWidth={3} /></span>}
              </button>
            ))}
          </div>
        </div>)}
      </>}
      {error && <p role="alert" className="aviso">{error}</p>}
      <div className="avatar-salvar">
        {image && <Button variante="quieto" disabled={busy} onClick={() => { setImage(null); setError(""); }}>{tr("Voltar", "Back")}</Button>}
        <Button largo ocupado={busy} disabled={!image && selected === current} onClick={confirm}>{image ? "Salvar foto" : "Salvar avatar"}</Button>
      </div>
    </div>
  </Sheet>;
}
