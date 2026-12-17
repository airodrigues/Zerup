import { useEffect, useState } from "react";
import { registerSW } from "virtual:pwa-register";
import { t } from "./strings";
import { Button } from "./ui/Button";

/** Registra o service worker e avisa quando há versão nova esperando. */
export function UpdatePrompt() {
  const [atualizar, setAtualizar] = useState<(() => void) | null>(null);

  useEffect(() => {
    const update = registerSW({
      onNeedRefresh() {
        setAtualizar(() => () => void update(true));
      },
    });
  }, []);

  if (!atualizar) return null;
  return (
    <div className="nova-versao" role="status">
      <span>{t.app.novaVersao}</span>
      <Button pequeno onClick={atualizar}>
        {t.app.atualizar}
      </Button>
    </div>
  );
}
