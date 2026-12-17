import { Moon, Sun } from "lucide-react";
import { t } from "../strings";
import { aplicarTema, useEscuro } from "../tema";
import { IconButton } from "./Button";

/** Troca entre claro e escuro com um toque. O "automático" continua na Conta. */
export function ThemeToggle() {
  const escuro = useEscuro();
  return (
    <IconButton rotulo={escuro ? t.conta.usarClaro : t.conta.usarEscuro} onClick={() => aplicarTema(escuro ? "claro" : "escuro")}>
      {escuro ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </IconButton>
  );
}
