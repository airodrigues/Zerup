import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variante = "cheio" | "contorno" | "quieto" | "perigo" | "whatsapp";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: Variante;
  largo?: boolean;
  pequeno?: boolean;
  ocupado?: boolean;
  icone?: ReactNode;
};

export function classeBotao(opts: { variante?: Variante; largo?: boolean; pequeno?: boolean } = {}): string {
  const { variante = "cheio", largo, pequeno } = opts;
  return [
    "botao",
    variante !== "cheio" && `botao--${variante}`,
    largo && "botao--largo",
    pequeno && "botao--pequeno",
  ]
    .filter(Boolean)
    .join(" ");
}

export function Button({ variante, largo, pequeno, ocupado, icone, children, disabled, type, ...rest }: Props) {
  return (
    <button
      type={type ?? "button"}
      className={classeBotao({ variante, largo, pequeno })}
      disabled={disabled || ocupado}
      aria-busy={ocupado || undefined}
      {...rest}
    >
      {icone && <span className="botao__icone" aria-hidden="true">{icone}</span>}
      {children}
    </button>
  );
}

export function IconButton({ rotulo, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { rotulo: string }) {
  return (
    <button type="button" className="botao-icone" aria-label={rotulo} title={rotulo} {...rest}>
      {children}
    </button>
  );
}
