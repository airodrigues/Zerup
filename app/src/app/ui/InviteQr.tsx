import { QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { Button } from "./Button";

/** A imagem é gerada no aparelho. O endereço não sai do Zerup. */
export function InviteQr({ url }: { url: string }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  async function toggle() {
    if (image) return setImage("");
    setFailed(false);
    try {
      setImage(await QRCode.toDataURL(url, { margin: 4, width: 440 }));
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="pilha">
      <Button variante="quieto" largo icone={<QrCode />} aria-expanded={!!image} onClick={toggle}>
        {image ? "Ocultar QR Code" : "Mostrar QR Code"}
      </Button>
      {image && <img className="qr" style={{ marginInline: "auto", maxWidth: "100%", height: "auto" }}
        src={image} alt="QR Code pessoal do convite" width={220} height={220} />}
      {failed && <p role="alert">Não foi possível gerar o QR Code. Use o link direto.</p>}
    </div>
  );
}
