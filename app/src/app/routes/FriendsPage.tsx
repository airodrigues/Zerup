import { Plus, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatMoney } from "../../shared/money";
import type { Me, Money } from "../../shared/schemas";
import { mensagemDe } from "../api";
import { textoSaldo } from "../format";
import { InstallCard } from "../instalar";
import { PushCard } from "../push";
import { PasswordCard, useFaixaSenha } from "../senha";
import { useBalances } from "../queries";
import { t } from "../strings";
import { AddPeopleSheet } from "../ui/AddPeopleSheet";
import { Avatar, Comanda, EmptyState, Loading } from "../ui/bits";
import { Button } from "../ui/Button";
import { Saldos } from "../ui/ledger";

/** A comanda do topo: quanto, no total, te devem ou você deve, por moeda. */
export function ResumoGeral({ totais }: { totais: Money[] }) {
  if (totais.length === 0) {
    return (
      <Comanda>
        <p className="comanda__titulo">{t.saldo.tudoCerto}</p>
        <p className="comanda__nota">{t.saldo.tudoCertoNota}</p>
      </Comanda>
    );
  }
  const principal = totais[0]!;
  return (
    <Comanda>
      <p className="comanda__titulo">{principal.amountMinor > 0 ? t.saldo.totalReceber : t.saldo.totalPagar}</p>
      <p className="comanda__valor">{formatMoney(Math.abs(principal.amountMinor), principal.currency)}</p>
      {totais.slice(1).map((m) => (
        <div key={m.currency} className="comanda__linha">
          <span>{m.amountMinor > 0 ? t.saldo.totalReceber : t.saldo.totalPagar}</span>
          <strong>{formatMoney(Math.abs(m.amountMinor), m.currency)}</strong>
        </div>
      ))}
    </Comanda>
  );
}

export function FriendsPage({ me }: { me: Me }) {
  const balances = useBalances();
  const [pedirSenha, dispensarSenha] = useFaixaSenha(me.hasPassword);
  const [adicionando, setAdicionando] = useState(false);

  return (
    <>
      <header className="pagina__topo">
        <h1>{t.amigos.titulo}</h1>
        {balances.data && balances.data.friends.length > 0 && (
          <Button variante="contorno" pequeno icone={<UserPlus />} onClick={() => setAdicionando(true)}>
            {t.amigos.adicionar}
          </Button>
        )}
      </header>

      {/* um convite de cada vez: primeiro a senha, depois instalar, depois as notificações */}
      {pedirSenha ? (
        <PasswordCard aoDispensar={dispensarSenha} />
      ) : (
        <>
          <InstallCard />
          <PushCard />
        </>
      )}

      {balances.isPending ? (
        <Loading />
      ) : balances.isError ? (
        <div className="pagina__bloco">
          <p className="aviso" role="alert">{mensagemDe(balances.error)}</p>
        </div>
      ) : balances.data.friends.length === 0 ? (
        <EmptyState
          icone={<Users />}
          titulo={t.amigos.vazioTitulo}
          acao={
            <Button icone={<UserPlus />} onClick={() => setAdicionando(true)}>
              {t.amigos.adicionar}
            </Button>
          }
        >
          {t.amigos.vazioTexto}
        </EmptyState>
      ) : (
        <>
          <div className="pagina__bloco">
            <ResumoGeral totais={balances.data.totals} />
          </div>
          <ul className="caderneta">
            {balances.data.friends.map(({ person, balances: saldos }) => (
              <li key={person.id}>
                <Link to={`/amigos/${person.id}`} className="caderneta__linha">
                  <Avatar nome={person.name} id={person.id} />
                  <span className="caderneta__corpo">
                    <span className="caderneta__titulo" style={{ display: "block" }}>
                      {person.name}
                    </span>
                    {person.registrationStatus !== "confirmed" && (
                      <span className="caderneta__detalhe" style={{ display: "block" }}>
                        {person.registrationStatus === "invited" ? t.amigos.convidado : t.amigos.semConta}
                      </span>
                    )}
                  </span>
                  <span className="caderneta__fim">
                    <Saldos valores={saldos} texto={textoSaldo} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/despesas/nova" className="flutuante">
            <Plus aria-hidden="true" />
            {t.amigo.novaDespesa}
          </Link>
        </>
      )}

      <AddPeopleSheet aberta={adicionando} aoFechar={() => setAdicionando(false)} />
    </>
  );
}
