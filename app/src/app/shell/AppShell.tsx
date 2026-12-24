import { Activity, CircleUserRound, HeartHandshake, UsersRound, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useMatch } from "react-router";
import type { Me } from "../../shared/schemas";
import { useLayout } from "../layout";
import { useOutbox, useSemRede } from "../offline";
import { usePushSync } from "../push";
import { BiometricOffer } from "../biometria";
import { useActivity, useAvatars } from "../queries";
import { formatMoney } from "../../shared/money";
import { t } from "../strings";
import { Avatar, AvatarContext, Marca } from "../ui/bits";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { ThemeToggle } from "../ui/ThemeToggle";

const AREAS: { to: string; rotulo: string; Icone: LucideIcon }[] = [
  { to: "/grupos", rotulo: t.nav.grupos, Icone: UsersRound },
  { to: "/amigos", rotulo: t.nav.amigos, Icone: HeartHandshake },
  { to: "/atividade", rotulo: t.nav.atividade, Icone: Activity },
  { to: "/conta", rotulo: t.nav.conta, Icone: CircleUserRound },
];

/** Casca do app logado: abas embaixo no celular, barra lateral a partir de 900 px. */
export function AppShell({ me }: { me: Me }) {
  const avatars = useAvatars(me.id);
  const [layout] = useLayout();
  const noGrupo = useMatch("/grupos/:id");
  const nosTotais = useMatch("/grupos/:id/totais");
  const despesa = useMatch("/despesas/nova");
  const editar = useMatch("/despesas/:id/editar");
  const telaLimpa = Boolean(noGrupo || (nosTotais && layout === "comanda"));
  const naoLidas = useActivity().data?.unread ?? 0;
  const fila = useOutbox(me.id);
  const pendentes = fila.esperando;
  const [revisando, setRevisando] = useState(false);
  const temRecusadas = fila.recusadas.length > 0;
  useEffect(() => {
    // sem nada a revisar, a folha fecha de vez e não reabre sozinha na próxima recusa
    if (!temRecusadas) setRevisando(false);
  }, [temRecusadas]);
  const semRede = useSemRede();
  usePushSync(me.id);
  useEffect(() => {
    try {
      const nav = navigator as Navigator & {
        setAppBadge?: (n?: number) => Promise<void>;
        clearAppBadge?: () => Promise<void>;
      };
      if (naoLidas > 0) void nav.setAppBadge?.(naoLidas).catch(() => undefined);
      else void nav.clearAppBadge?.().catch(() => undefined);
    } catch {
      /* navegador sem App Badging API */
    }
  }, [naoLidas]);
  const marca = (to: string) =>
    to === "/atividade" && naoLidas > 0 ? <span className="ponto" role="img" aria-label={t.feed.naoLidas(naoLidas)} /> : null;
  return (
    <AvatarContext.Provider value={avatars.data ?? {}}>
    <div className={despesa || editar ? "casca casca--despesa" : telaLimpa ? "casca casca--grupo" : "casca"}>
      <header className="barra-topo">
        <Marca />
        <div className="barra-topo__fim">
          {/* no celular não há lateral: é aqui que se vê de quem é a conta aberta */}
          <NavLink to="/conta" className="barra-topo__conta" aria-label={`${t.nav.conta}: ${me.name}`}>
            <Avatar nome={me.name} id={me.id} tamanho="pequeno" />
            <span>{me.name.trim().split(/\s+/)[0]}</span>
          </NavLink>
          <ThemeToggle />
        </div>
      </header>

      <aside className="lateral">
        <div className="lateral__topo">
          <Marca />
          <ThemeToggle />
        </div>
        <nav className="lateral__nav" aria-label="Principal">
          {AREAS.map(({ to, rotulo, Icone }) => (
            <NavLink key={to} to={to} className="lateral__item">
              <Icone aria-hidden="true" />
              {rotulo}
              {marca(to)}
            </NavLink>
          ))}
        </nav>
        <div className="lateral__pe">
          <Avatar nome={me.name} id={me.id} tamanho="pequeno" />
          <span className="caderneta__titulo">{me.name}</span>
        </div>
      </aside>

      <main className="casca__principal">
        <div className="casca__conteudo">
          {(semRede || pendentes > 0) && (
            <p className="faixa-rede" role="status">
              {pendentes > 0 ? t.offline.pendentes(pendentes) : t.offline.semRede}
            </p>
          )}
          {temRecusadas && (
            <button type="button" className="faixa-rede faixa-rede--erro" onClick={() => setRevisando(true)}>
              {t.offline.revisar(fila.recusadas.length)}
            </button>
          )}
          <Outlet />
        </div>
      </main>

      <Sheet aberta={revisando && temRecusadas} aoFechar={() => setRevisando(false)} titulo={t.offline.revisarTitulo}>
        <div className="pilha pilha--folgada">
          <p className="texto-2">{t.offline.revisarTexto}</p>
          {fila.recusadas.map((p) => (
            <div className="pilha" key={p.guid}>
              <strong>{p.body.description} · {formatMoney(p.body.costMinor, p.body.currencyCode)}</strong>
              <p className="aviso">{p.error}</p>
              <div className="linha-acoes">
                <Button pequeno onClick={() => void fila.tentarDeNovo(p.guid)}>{t.offline.tentar}</Button>
                <Button pequeno variante="quieto" onClick={() => {
                  if (confirm(t.offline.confirmarDescarte(p.body.description))) void fila.descartar(p.guid);
                }}>{t.offline.descartar}</Button>
              </div>
            </div>
          ))}
        </div>
      </Sheet>
      <BiometricOffer key={me.id} me={me} />
      <nav className="abas" aria-label="Principal">
        {AREAS.map(({ to, rotulo, Icone }) => (
          <NavLink key={to} to={to} className="abas__item">
            <span className="abas__marca">
              <Icone aria-hidden="true" />
              {marca(to)}
            </span>
            {rotulo}
          </NavLink>
        ))}
      </nav>
    </div>
    </AvatarContext.Provider>
  );
}
