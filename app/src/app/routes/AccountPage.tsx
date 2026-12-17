import { ProfileAvatar } from "../ui/ProfileAvatar";
import { PixProfile } from "./Pix";
import { KeyRound, LogOut, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatPhone } from "../../shared/phone";
import type { Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { InstallButton, useModoInstalar } from "../instalar";
import { PushSection } from "../push";
import { BiometricSettings } from "../biometria";
import { PasswordSheet } from "../senha";
import { useLogout, useResetTestData, useUpdateMe } from "../queries";
import { MOEDAS, t } from "../strings";
import { useTema, type Tema } from "../tema";
import { useToast } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, SelectField } from "../ui/Field";
import { Sheet } from "../ui/Sheet";

const CHAVE_MODO_TESTE = "zerup-modo-teste";

function lerModoTeste(): boolean {
  try {
    return localStorage.getItem(CHAVE_MODO_TESTE) === "1";
  } catch {
    return false;
  }
}

export function AccountPage({ me }: { me: Me }) {
  const update = useUpdateMe();
  const logout = useLogout();
  const resetTest = useResetTestData(me.id);
  const avisar = useToast();
  const [name, setName] = useState(me.name);
  const [currency, setCurrency] = useState(me.defaultCurrency);
  const [trocando, setTrocando] = useState(false);
  const [modoTeste, setModoTeste] = useState(lerModoTeste);
  const [confirmandoLimpeza, setConfirmandoLimpeza] = useState(false);
  const [textoConfirmacao, setTextoConfirmacao] = useState("");
  const [tema, escolherTema] = useTema();
  const modoInstalar = useModoInstalar();
  const mudou = name.trim() !== me.name || currency !== me.defaultCurrency;

  function alternarModoTeste(ativo: boolean) {
    setModoTeste(ativo);
    try {
      if (ativo) localStorage.setItem(CHAVE_MODO_TESTE, "1");
      else localStorage.removeItem(CHAVE_MODO_TESTE);
    } catch {
      /* sem armazenamento local */
    }
  }

  function limparBase() {
    resetTest.mutate(undefined, {
      onSuccess: () => {
        setConfirmandoLimpeza(false);
        setTextoConfirmacao("");
        alternarModoTeste(false);
        avisar("Base limpa. Só a sua conta foi mantida.");
      },
      onError: (err) => avisar(mensagemDe(err), { erro: true }),
    });
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    update.mutate(
      { name, defaultCurrency: currency },
      {
        onSuccess: () => avisar(t.app.salvo),
        onError: (err) => avisar(mensagemDe(err), { erro: true }),
      },
    );
  }

  return (
    <>
      <header className="pagina__topo">
        <h1>{t.conta.titulo}</h1>
      </header>

      <div className="pagina__bloco" style={{ display: "flex", alignItems: "center", gap: "var(--e4)" }}>
        <ProfileAvatar me={me} />
        <div>
          <h2>{me.name}</h2>
          {me.isOwner && <span className="selo selo--amarelo">Administrador</span>}
          <p className="texto-2">{me.phone ? formatPhone(me.phone) : ""}</p>
        </div>
      </div>

      <BiometricSettings me={me} />
      <form className="pagina__bloco pilha pilha--folgada" onSubmit={salvar}>
        <h3>{t.conta.perfil}</h3>
        <div className="pilha">
          <Field rotulo={t.campos.nome} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <SelectField rotulo={t.conta.moeda} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {MOEDAS.map((m) => (
              <option key={m.code} value={m.code}>
                {m.nome}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="linha-acoes">
          <Button type="submit" ocupado={update.isPending} disabled={!mudou || !name.trim()}>
            {t.app.salvar}
          </Button>
        </div>
      </form>

      <PixProfile me={me} />

      <div className="pagina__bloco secao">
        <h3>{t.conta.aparencia}</h3>
        <div className="segmentado" role="group" aria-label={t.conta.aparencia}>
          {(["auto", "claro", "escuro"] as Tema[]).map((opcao) => (
            <button key={opcao} type="button" className="segmentado__opcao" aria-pressed={tema === opcao} onClick={() => escolherTema(opcao)}>
              {t.conta.temas[opcao]}
            </button>
          ))}
        </div>
        <p className="pequeno texto-2">{t.conta.aparenciaAjuda}</p>
      </div>

      <PushSection />

      {modoInstalar !== "instalado" && (
        <div className="pagina__bloco secao">
          <h3>{t.conta.instalarTitulo}</h3>
          <p className="pequeno texto-2">{t.conta.instalarAjuda}</p>
          <div className="linha-acoes">
            <InstallButton variante="contorno" />
          </div>
        </div>
      )}

      {me.isOwner && (
        <div className="pagina__bloco secao">
          <h3>Administração</h3>
          <label className="interruptor">
            <input
              type="checkbox"
              checked={modoTeste}
              onChange={(e) => alternarModoTeste(e.target.checked)}
            />
            <span>
              <strong>Modo de teste</strong>
              <span className="pequeno texto-2" style={{ display: "block" }}>
                Ative enquanto estiver testando. Libera a opção de apagar todos os dados e deixar a base limpa só com a sua conta.
              </span>
            </span>
          </label>
          {modoTeste && (
            <div className="pilha">
              <p className="aviso">
                Apaga todos os grupos (abertos, encerrados e excluídos), despesas, acertos, histórico, convites, amigos e recibos.
              </p>
              <div className="linha-acoes">
                <Button variante="perigo" icone={<Trash2 />} onClick={() => { setTextoConfirmacao(""); setConfirmandoLimpeza(true); }}>
                  Apagar todos os dados de teste
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="pagina__bloco linha-acoes">
        <Button variante="contorno" icone={<KeyRound />} onClick={() => setTrocando(true)}>
          {me.isOwner ? "Trocar PIN" : me.hasPassword ? t.conta.trocarSenha : t.conta.criarSenha}
        </Button>
        <Button variante="perigo" icone={<LogOut />} onClick={() => logout.mutate()} ocupado={logout.isPending}>
          {t.conta.sair}
        </Button>
      </div>

      <PasswordSheet aberta={trocando} aoFechar={() => setTrocando(false)} temSenha={me.hasPassword} pin={me.isOwner} />
      {me.isOwner && (
        <Sheet
          aberta={confirmandoLimpeza}
          aoFechar={() => {
            if (!resetTest.isPending) setConfirmandoLimpeza(false);
          }}
          titulo="Limpar toda a base?"
        >
          <div className="pilha pilha--folgada">
            <p>
              Serão apagados permanentemente <strong>todos os grupos</strong> (abertos, encerrados e excluídos), despesas, acertos,
              comentários, atividades, convites, amigos e recibos.
            </p>
            <p className="texto-2 pequeno">
              Será mantida apenas a sua conta de administrador (login/PIN, biometria, avatar e Pix).
            </p>
            <Field
              rotulo="Digite LIMPAR para confirmar"
              placeholder="LIMPAR"
              value={textoConfirmacao}
              onChange={(e) => setTextoConfirmacao(e.target.value)}
              disabled={resetTest.isPending}
              autoCapitalize="characters"
            />
            <Button
              largo
              variante="perigo"
              ocupado={resetTest.isPending}
              disabled={textoConfirmacao.trim().toUpperCase() !== "LIMPAR"}
              onClick={limparBase}
            >
              Confirmar limpeza total
            </Button>
            <Button
              largo
              variante="quieto"
              disabled={resetTest.isPending}
              onClick={() => setConfirmandoLimpeza(false)}
            >
              {t.app.cancelar}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}
