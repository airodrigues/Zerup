import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { tr } from "../../shared/locale";
import type { Me } from "../../shared/schemas";
import { api, mensagemDe } from "../api";
import { useSessionChange } from "../queries";
import { esquecerConta, temPendencias } from "../offline";
import { Field } from "../ui/Field";
import { Button } from "../ui/Button";
import { Language } from "../ui/Language";

export function PrivacyNotice() {
  return (
    <main className="casca__conteudo pagina__bloco pilha pilha--folgada">
      <header className="lista-topo">
        <Link to="/" className="marca">
          Zerup
        </Link>
        <Language />
      </header>
      <h1>{tr("Privacidade e termos de uso", "Privacy and terms")}</h1>
      <p>
        {tr(
          "Versão de teste. Use apenas dados fictícios. Este texto será revisado antes da publicação.",
          "Test version. Use fictional data only. This notice will be reviewed before release.",
        )}
      </p>
      <h2>{tr("Participação", "Participation")}</h2>
      <p>
        {tr(
          "O Zerup organiza despesas e não movimenta dinheiro. Confira os pagamentos no seu banco. Participantes podem consultar e corrigir despesas do grupo. Convide apenas pessoas autorizadas e compartilhe links individuais em particular.",
          "Zerup tracks expenses and does not transfer money. Check payments with your bank. Members can read and correct group expenses. Invite only authorized people and send personal links privately.",
        )}
      </p>
      <h2>{tr("Dados e armazenamento", "Data and storage")}</h2>
      <p>
        {tr(
          "Usamos nome e credenciais para acesso, histórico para calcular saldos e uma chave Pix opcional para facilitar acertos. O navegador guarda o cookie da sessão, preferências, dados de leitura e lançamentos offline. Sair limpa a leitura, mas mantém despesas pendentes para a mesma conta.",
          "We use your name and credentials for access, shared history for balances and an optional Pix key for payments. Your browser stores a session cookie, preferences, cached data and offline expenses. Signing out clears cached data and keeps pending expenses for your account.",
        )}
      </p>
      <p>
        {tr(
          "A leitura opcional de recibos envia a imagem à Cloudflare quando configurada. Confira as sugestões antes de salvar. Recibos anexados são compartilhados com quem pode ver a despesa.",
          "Optional receipt scanning sends the image to Cloudflare when configured. Review suggestions before saving. Attached receipts are shared with people who can view the expense.",
        )}
      </p>
      <h2>{tr("Exportação e exclusão", "Export and deletion")}</h2>
      <p>
        {tr(
          "Em Conta, você pode baixar seu perfil e registros pessoais. A exclusão remove os dados de acesso e o perfil. Despesas, textos e anexos compartilhados podem permanecer no histórico de outras pessoas. Transfira os grupos e resolva pendências primeiro.",
          "Download your profile and personal records in Account. Deletion removes sign-in information and your profile. Shared expenses, text and attachments may remain in other people's history. Transfer group ownership and settle pending balances first.",
        )}
      </p>
      <Link className="botao" to="/">
        {tr("Voltar ao Zerup", "Back to Zerup")}
      </Link>
    </main>
  );
}

export function PrivacyControls({ me }: { me: Me }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = useSessionChange();
  async function erase(e: FormEvent) {
    e.preventDefault();
    if (busy || confirm !== "ZERUP") return;
    setBusy(true);
    setError("");
    try {
      if (await temPendencias(me.id)) {
        setError(tr("Sincronize suas despesas antes de excluir.", "Sync pending expenses before deleting."));
        return;
      }
      await api("/privacy/erase", { body: { password, confirm } });
      await esquecerConta(me.id).catch(() => undefined);
      changed(null);
    } catch (e) {
      setError(mensagemDe(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pagina__bloco pilha">
      <h3>{tr("Seus dados", "Your data")}</h3>
      <Link to="/privacidade">{tr("Privacidade e termos de uso", "Privacy and terms")}</Link>
      <a className="botao botao--contorno" download="zerup.json" href="/api/privacy/export">
        {tr("Baixar meus dados", "Download my data")} · JSON
      </a>
      <details className="extras-despesa">
        <summary>{tr("Excluir minha conta", "Delete my account")}</summary>
        <p>
          {tr(
            "A exclusão é permanente. Seu acesso, perfil, comentários e Pix serão removidos. O histórico financeiro compartilhado continua sem seu perfil. Antes, transfira seus grupos e resolva saldos e pagamentos.",
            "Deletion is permanent. Access, profile, comments and Pix will be removed. Shared transactions will remain without your profile. Transfer your groups and settle balances first.",
          )}
        </p>
        {!me.hasPassword ? (
          <p>{tr("Crie uma senha para confirmar a exclusão.", "Create a password to confirm deletion.")}</p>
        ) : (
          <form className="pilha" onSubmit={erase}>
            <Field
              type="password"
              autoComplete="current-password"
              rotulo={tr("Senha atual", "Current password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Field
              rotulo={tr("Digite ZERUP para confirmar", "Type ZERUP to confirm")}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
            {error && (
              <p className="aviso" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" variante="perigo" ocupado={busy} disabled={!password || confirm !== "ZERUP"}>
              {tr("Excluir definitivamente", "Delete permanently")}
            </Button>
          </form>
        )}
      </details>
    </section>
  );
}
