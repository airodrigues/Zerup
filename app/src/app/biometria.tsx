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
import { Field } from "./ui/Field";
import { Sheet } from "./ui/Sheet";

type Key = { id: string; label: string; createdAt: number; lastUsedAt: number | null };
type Access = { keys: Key[]; confirm: boolean };
const supported = window.isSecureContext && browserSupportsWebAuthn();
const queryKey = (id: string) => ["passkeys", id];
const caption = "Use a digital, o rosto ou o bloqueio de tela do seu aparelho. Seus dados biométricos ficam nele.";

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) {
    if (error.name === "InvalidStateError") return "Já existe uma chave para esta conta neste aparelho.";
    if (error.name === "NotAllowedError" || error.name === "AbortError") return "A confirmação foi cancelada ou o tempo acabou.";
  }
  return "Não foi possível usar a chave de acesso. Tente pelo navegador do aparelho.";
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
        onClick={() => login.mutate()}>Entrar com biometria</Button>
      {login.isError && <p className="aviso pequeno" role="alert">{message(login.error)}</p>}
    </div>
  );
}

function useKeys(id: string, enabled = true) {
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
      {confirm && <Field rotulo="Confirme seu PIN ou senha" type="password" value={current}
        autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />}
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
  const eligible = supported && !dismissed && /^\/(grupos(\/[^/]+)?|amigos)$/.test(pathname);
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
    <Sheet aberta aoFechar={dismiss} titulo="Entrar com biometria?">
      <div className="pilha pilha--folgada">
        <p>{caption}</p>
        <p className="pequeno texto-2">Crie uma chave de acesso para a próxima vez que precisar entrar no Zerup. Você também pode fazer isso depois em Conta.</p>
        <Register id={me.id} confirm={access.data.confirm} added={dismiss} />
        <Button largo variante="quieto" onClick={dismiss}>Agora não</Button>
      </div>
    </Sheet>
  );
}

const date = (t: number) => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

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
      <h3>Biometria</h3>
      <p className="texto-2 pequeno">{supported ? caption : "Para criar uma chave, abra o Zerup em um navegador compatível com HTTPS."}</p>
      {access.isError && <Button variante="contorno" onClick={() => void access.refetch()}>Recarregar chaves</Button>}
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
      {target && <Sheet aberta aoFechar={() => setTarget(null)} titulo="Remover chave de acesso?">
        <div className="pilha pilha--folgada">
          <p>A chave de <strong>{target.label}</strong> criada em {date(target.createdAt)} deixará de funcionar no Zerup, inclusive nos aparelhos sincronizados.</p>
          <p className="pequeno texto-2">As sessões abertas continuam ativas. O gerenciador do aparelho pode manter uma cópia da chave.</p>
          {!me.hasPassword && access.data?.keys.length === 1 && <p className="aviso">Sem senha e sem outra chave, você precisará de um novo link para entrar.</p>}
          {remove.isError && <p className="aviso" role="alert">{message(remove.error)}</p>}
          <Button variante="perigo" largo ocupado={remove.isPending} onClick={() => remove.mutate(target.id)}>Remover chave</Button>
          <Button variante="quieto" largo onClick={() => setTarget(null)}>Cancelar</Button>
        </div>
      </Sheet>}
    </section>
  );
}
