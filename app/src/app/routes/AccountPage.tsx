import { PrivacyControls } from "./Privacy";
import { tr } from "../../shared/locale";
import { Language } from "../ui/Language";
import { EmailAccess } from "./EmailAccess";
import { ProfileAvatar } from "../ui/ProfileAvatar";
import { PixProfile } from "./Pix";
import { KeyRound, LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatPhone } from "../../shared/phone";
import type { Me } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { InstallButton, useModoInstalar } from "../instalar";
import { PushSection } from "../push";
import { BiometricSettings } from "../biometria";
import { PinSheet, SaveAccessSheet, semLogin } from "../senha";
import { useLogout, useUpdateMe } from "../queries";
import { MOEDAS, t } from "../strings";
import { useLayout, type Layout } from "../layout";
import { useTema, type Tema } from "../tema";
import { useToast } from "../ui/bits";
import { Button } from "../ui/Button";
import { Field, SelectField } from "../ui/Field";

export function AccountPage({ me }: { me: Me }) {
  const [linkEmail,setLinkEmail] = useState(false);
  const update = useUpdateMe();
  const logout = useLogout();
  const avisar = useToast();
  const [name, setName] = useState(me.name);
  const [currency, setCurrency] = useState(me.defaultCurrency);
  const [trocando, setTrocando] = useState(false);
  const [layout, escolherLayout] = useLayout();
  const [tema, escolherTema] = useTema();
  const modoInstalar = useModoInstalar();
  const mudou = name.trim() !== me.name || currency !== me.defaultCurrency;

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
        <h1>{t.conta.titulo}</h1><Language />
      </header>

      <div className="pagina__bloco" style={{ display: "flex", alignItems: "center", gap: "var(--e4)" }}>
        <ProfileAvatar me={me} />
        <div>
          <h2>{me.name}</h2>
          <p className="texto-2">{me.email ?? (me.phone ? formatPhone(me.phone) : "")}</p>
        </div>
      </div>

      {!me.email && <div className="pagina__bloco">{linkEmail ? <EmailAccess purpose="link" withPin={!me.hasPassword} back={()=>setLinkEmail(false)} /> :
        <Button variante="contorno" onClick={()=>setLinkEmail(true)}>{semLogin(me) ? t.conta.salvarAcesso : tr("Vincular e-mail", "Link email")}</Button>}</div>}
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

      <div className="pagina__bloco secao">
        <h3>{tr("Visual dos grupos", "Group view")}</h3>
        <div className="segmentado" role="group" aria-label={tr("Visual dos grupos", "Group view")}>
          {(["comanda", "pulso"] as Layout[]).map(opcao => (
            <button key={opcao} type="button" className="segmentado__opcao" aria-pressed={layout === opcao} onClick={() => escolherLayout(opcao)}>
              {opcao === "comanda" ? "Comanda" : tr("Pulso", "Pulse")}
            </button>
          ))}
        </div>
        <p className="pequeno texto-2">{tr("Comanda mostra quanto cada pessoa pagou. Pulso destaca os gastos por dia. A escolha vale neste aparelho.", "Comanda shows how much each person paid. Pulse shows daily spending. Applies to this device only.")}</p>
      </div>

      <PushSection />
      <PrivacyControls me={me}/>

      {modoInstalar !== "instalado" && (
        <div className="pagina__bloco secao">
          <h3>{t.conta.instalarTitulo}</h3>
          <p className="pequeno texto-2">{t.conta.instalarAjuda}</p>
          <div className="linha-acoes">
            <InstallButton variante="contorno" />
          </div>
        </div>
      )}


      <div className="pagina__bloco linha-acoes">
        <Button variante="contorno" icone={<KeyRound />} onClick={() => setTrocando(true)}>
          {me.hasPassword ? t.conta.trocarSenha : t.conta.criarSenha}
        </Button>
        <Button variante="perigo" icone={<LogOut />} onClick={async () => {
          if (semLogin(me) && !confirm(tr("Você ainda não salvou um e-mail. Se sair, só volta com biometria ou com um novo link de quem te convidou. Sair mesmo assim?", "You haven't saved an email. You can only return with biometrics or a new link from whoever invited you. Sign out anyway?"))) return;
          const {temPendencias} = await import("../offline");
          if (await temPendencias(me.id).catch(() => true) && !confirm(tr("Pode haver despesas sem sincronizar. Elas ficarão neste aparelho até você entrar novamente. Sair?", "You may have unsynced expenses. They will stay on this device until you sign in again. Sign out?"))) return;
          logout.mutate();
        }} ocupado={logout.isPending}>
          {t.conta.sair}
        </Button>
      </div>

      {semLogin(me) && !me.hasPassword
        ? <SaveAccessSheet me={me} aberta={trocando} aoFechar={() => setTrocando(false)} />
        : <PinSheet aberta={trocando} aoFechar={() => setTrocando(false)} temPin={me.hasPassword} />}
    </>
  );
}
