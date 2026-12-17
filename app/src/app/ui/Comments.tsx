import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { mensagemDe } from "../api";
import { instante } from "../format";
import { useCommentAction, useComments } from "../queries";
import { t } from "../strings";
import { Avatar, useToast } from "./bits";
import { Button, IconButton } from "./Button";

export function Comments({ expenseId, me }: { expenseId: string; me: string }) {
  const comments = useComments(expenseId);
  const action = useCommentAction(expenseId);
  const avisar = useToast();
  const [texto, setTexto] = useState("");
  const erro = (err: unknown) => avisar(mensagemDe(err), { erro: true });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    action.mutate({ tipo: "criar", body: texto }, { onSuccess: () => setTexto(""), onError: erro });
  }

  return (
    <section>
      <h3 className="pagina__secao-titulo">{t.comentarios.titulo}</h3>
      {comments.data && comments.data.length > 0 && (
        <ul className="caderneta">
          {comments.data.map((c) => (
            <li key={c.id} className="caderneta__linha" style={{ alignItems: "flex-start" }}>
              <Avatar nome={c.userName} id={c.userId} tamanho="pequeno" />
              <div className="caderneta__corpo">
                <div className="caderneta__detalhe">
                  {c.userId === me ? t.despesa.voce : c.userName}, {instante(c.createdAt)}
                </div>
                <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{c.body}</p>
              </div>
              {c.userId === me && (
                <IconButton rotulo={t.comentarios.apagar} onClick={() => action.mutate({ tipo: "apagar", id: c.id }, { onError: erro })}>
                  <Trash2 aria-hidden="true" width={18} height={18} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="pagina__bloco comentar" onSubmit={enviar}>
        <label className="so-leitor" htmlFor="novo-comentario">
          {t.comentarios.campo}
        </label>
        <input
          id="novo-comentario"
          className="campo__entrada"
          placeholder={t.comentarios.campo}
          maxLength={1000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button type="submit" ocupado={action.isPending} disabled={!texto.trim()}>
          {t.comentarios.enviar}
        </Button>
      </form>
    </section>
  );
}
