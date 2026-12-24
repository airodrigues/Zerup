import { tr } from "../shared/locale";
import { locale } from "../shared/locale";
import {
  browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration,
  type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint, KeyRound, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import type { Me } from "../shared/schemas";
import { api, ApiError } from "./api";
import { useSessionChange } from "./queries";
import { useToast } from "./ui/bits";
import { Button, IconButton } from "./ui/Button";
import { CurrentPinField } from "./ui/Field";
import { Sheet } from "./ui/Sheet";

type Key = { id: string; label: string; createdAt: number; lastUsedAt: number | null };
type Access = { keys: Key[]; confirm: boolean };
const supported = window.isSecureContext && browserSupportsWebAuthn();
const queryKey = (id: string) => ["passkeys", id];
const caption = tr("Use a digital, o rosto ou o bloqueio de tela do seu aparelho. Seus dados biométricos ficam nele.", "Use your fingerprint, face or device lock. Biometric data stays on the device.");

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) {
    if (error.name === "InvalidStateError") return tr("Já existe uma chave para esta conta neste aparelho.", "This account already has a passkey on this device.");
    if (error.name === "NotAllowedError" || error.name === "AbortError") return tr("A confirmação foi cancelada ou o tempo acabou.", "Confirmation cancelled or timed out.");
  }
  return tr("Não foi possível usar a chave de acesso. Tente pelo navegador do aparelho.", "Unable to use passkey. Try the device browser.");
}

export function BiometricLogin({ disabled }: { disabled: boolean }) {
  const changed = useSessionChange();
  const login = useMutation({
    mutationFn: async () => {
      const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>("/passkeys/login/options", { method: "POST" });
      const body = await startAuthentication({ optionsJSON });
      return api<{ user: Me }>("/passkeys/login/verify", { body });
    },
    onSuccess: ({ user }) => changed(user),
    gcTime: 0,
  });
  if (!supported) return null;
  return (
    <div className="pilha">
      <Button largo variante="contorno" icone={<Fingerprint />} disabled={disabled} ocupado={login.isPending}
        onClick={() => login.mutate()}>{tr("Entrar com biometria", "Sign in with biometrics")}</Button>
      {login.isError && <p className="aviso pequeno" role="alert">{message(login.error)}</p>}
    </div>
  );
}

export function useKeys(id: string, enabled = true) {
  return useQuery({
    queryKey: queryKey(id), queryFn: () => api<Access>("/passkeys"), enabled,
    retry: false, staleTime: 0, gcTime: 0,
  });
}

function Register({ id, confirm, added, another }: {
  id: string; confirm: boolean; added?: () => void; another?: boolean;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const enroll = useMutation({
    mutationFn: async () => {
      const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>("/passkeys/register/options", {
        body: confirm ? { current } : {},
      });
      setCurrent("");
      const body = await startRegistration({ optionsJSON });
      return api("/passkeys/register/verify", { body });
    },
    onSuccess: () => {
      added?.();
      toast("Chave de acesso cadastrada.");
      void qc.invalidateQueries({ queryKey: queryKey(id) });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 403) void qc.invalidateQueries({ queryKey: queryKey(id) });
    },
    gcTime: 0,
  });
  return (
    <div className="pilha">
      {confirm && <CurrentPinField valor={current} aoMudar={setCurrent} />}
      {enroll.isError && <p className="aviso pequeno" role="alert">{message(enroll.error)}</p>}
      <Button largo variante={another ? "contorno" : "cheio"} icone={<Fingerprint />}
        ocupado={enroll.isPending} disabled={confirm && !current} onClick={() => enroll.mutate()}>
        {another ? "Adicionar outra chave" : "Ativar biometria"}
      </Button>
    </div>
  );
}

/** A oferta aparece uma vez por conta neste navegador. O acesso pela Conta continua disponível. */
export function BiometricOffer({ me }: { me: Me }) {
  const { pathname } = useLocation();
  const storage = "zerup-oferta-biometria-" + me.id;
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(storage) === "1"; } catch { return false; }
  });
  // quem entrou só pelo link vê antes o cartão de salvar o acesso, sem uma folha na primeira tela
  const eligible = supported && !dismissed && (!!me.email || !!me.phone) && /^\/(grupos(\/[^/]+)?|amigos)$/.test(pathname);
  const device = useQuery({
    queryKey: ["passkeys", "device", me.id], enabled: eligible,
    queryFn: () => platformAuthenticatorIsAvailable().catch(() => false), staleTime: Infinity,
  });
  const access = useKeys(me.id, eligible && !!device.data);
  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(storage, "1"); } catch { /* mantém a escolha nesta sessão */ }
  }
  if (!eligible || !device.data || !access.data || access.data.keys.length) return null;
  return (
    <Sheet aberta aoFechar={dismiss} titulo={tr("Entrar com biometria?", "Sign in with biometrics?")}>
      <div className="pilha pilha--folgada">
        <p>{caption}</p>
        <p className="pequeno texto-2">{tr("Crie uma chave de acesso para a próxima vez que precisar entrar no Zerup. Você também pode fazer isso depois em Conta.", "Create a passkey for your next sign-in. You can also do this later in Account.")}</p>
        <Register id={me.id} confirm={access.data.confirm} added={dismiss} />
        <Button largo variante="quieto" onClick={dismiss}>{tr("Agora não", "Not now")}</Button>
      </div>
    </Sheet>
  );
}

const date = (t: number) => new Date(t).toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });

export function BiometricSettings({ me }: { me: Me }) {
  const access = useKeys(me.id);
  const qc = useQueryClient();
  const toast = useToast();
  const [target, setTarget] = useState<Key | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api("/passkeys/" + encodeURIComponent(id), { method: "DELETE" }),
    onSuccess: () => {
      setTarget(null);
      toast("Chave removida do Zerup.");
      void qc.invalidateQueries({ queryKey: queryKey(me.id) });
    },
  });
  return (
    <section className="pagina__bloco secao biometria">
      <h3>{tr("Biometria", "Biometrics")}</h3>
      <p className="texto-2 pequeno">{supported ? caption : tr("Para criar uma chave, abra o Zerup em um navegador compatível com HTTPS.", "Open Zerup over HTTPS in a supported browser to create a passkey.")}</p>
      {access.isError && <Button variante="contorno" onClick={() => void access.refetch()}>{tr("Recarregar chaves", "Reload passkeys")}</Button>}
      {access.data?.keys.map((key) => (
        <div className="biometria__chave" key={key.id}>
          <KeyRound size={20} aria-hidden="true" />
          <div><strong>{key.label}</strong>
            <p className="pequeno texto-2">{key.lastUsedAt ? "Último uso em " + date(key.lastUsedAt) : "Criada em " + date(key.createdAt)}</p>
          </div>
          <IconButton rotulo={"Remover chave de " + key.label} onClick={() => { remove.reset(); setTarget(key); }}><Trash2 /></IconButton>
        </div>
      ))}
      {supported && access.data && <Register id={me.id} confirm={access.data.confirm} another={access.data.keys.length > 0} />}
      {target && <Sheet aberta aoFechar={() => setTarget(null)} titulo={tr("Remover chave de acesso?", "Remove passkey?")}>
        <div className="pilha pilha--folgada">
          <p>{tr("A chave de", "The passkey for")} <strong>{target.label}</strong> {tr("criada em", "created on")} {date(target.createdAt)} {tr("deixará de funcionar no Zerup, inclusive nos aparelhos sincronizados.", "will stop working in Zerup on all synced devices.")}</p>
          <p className="pequeno texto-2">{tr("As sessões abertas continuam ativas. O gerenciador do aparelho pode manter uma cópia da chave.", "Open sessions remain active. Your device may keep a copy of the passkey.")}</p>
          {!me.hasPassword && access.data?.keys.length === 1 && <p className="aviso">{tr("Sem PIN e sem outra chave, você precisará de um novo link para entrar.", "Without a PIN or another key, you will need a new link to sign in.")}</p>}
          {remove.isError && <p className="aviso" role="alert">{message(remove.error)}</p>}
          <Button variante="perigo" largo ocupado={remove.isPending} onClick={() => remove.mutate(target.id)}>{tr("Remover chave", "Remove key")}</Button>
          <Button variante="quieto" largo onClick={() => setTarget(null)}>{tr("Cancelar", "Cancel")}</Button>
        </div>
      </Sheet>}
    </section>
  );
}
