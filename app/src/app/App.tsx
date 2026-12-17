import { Navigate, Route, Routes } from "react-router";
import { mensagemDe } from "./api";
import { useMe } from "./queries";
import { AccountPage } from "./routes/AccountPage";
import { AdminRecoveryPage } from "./routes/AdminRecoveryPage";
import { FriendsPage } from "./routes/FriendsPage";
import { InvitePage } from "./routes/InvitePage";
import { LoginPage } from "./routes/LoginPage";
import { ExpenseFormPage } from "./routes/ExpenseFormPage";
import { ExpensePage } from "./routes/ExpensePage";
import { FriendPage } from "./routes/FriendPage";
import { GroupPage } from "./routes/GroupPage";
import { GroupsPage } from "./routes/GroupsPage";
import { ActivityPage } from "./routes/ActivityPage";
import { JoinGroupPage } from "./routes/JoinGroupPage";
import { LiveNewPage } from "./routes/LiveNewPage";
import { LivePage } from "./routes/LivePage";
import { SetupPage } from "./routes/SetupPage";
import { TotalsPage } from "./routes/TotalsPage";
import { AppShell } from "./shell/AppShell";
import { Loading } from "./ui/bits";

export function App() {
  const me = useMe();

  if (me.isPending) return <Loading />;
  if (me.isError) {
    return (
      <div className="carregando">
        <p className="aviso" role="alert">{mensagemDe(me.error)}</p>
      </div>
    );
  }

  const user = me.data;

  return (
    <Routes>
      <Route path="/administrador" element={<AdminRecoveryPage />} />
      {/* o link de convite vale mesmo para quem já está logado em outra conta */}
      <Route path="/convite/:token" element={<InvitePage signedIn={!!user} />} />
      {user ? (
        <Route element={<AppShell me={user} />}>
          <Route path="/amigos" element={<FriendsPage me={user} />} />
          <Route path="/amigos/:id" element={<FriendPage me={user} />} />
          <Route path="/grupos" element={<GroupsPage />} />
          <Route path="/grupos/:id" element={<GroupPage me={user} />} />
          <Route path="/grupos/:id/totais" element={<TotalsPage me={user} />} />
          <Route path="/despesas/nova" element={<ExpenseFormPage me={user} />} />
          <Route path="/despesas/:id" element={<ExpensePage me={user} />} />
          <Route path="/despesas/:id/editar" element={<ExpenseFormPage me={user} />} />
          <Route path="/atividade" element={<ActivityPage me={user} />} />
          <Route path="/g/:code" element={<JoinGroupPage />} />
          <Route path="/ao-vivo/nova" element={<LiveNewPage me={user} />} />
          <Route path="/ao-vivo/:id" element={<LivePage me={user} />} />
          <Route path="/conta" element={<AccountPage me={user} />} />
          <Route path="*" element={<Navigate to="/grupos" replace />} />
        </Route>
      ) : (
        <>
          <Route path="/entrar" element={<LoginPage />} />
          {/* quem chega por link de grupo sem sessão entra e continua no mesmo endereço */}
          <Route path="/g/:code" element={<LoginPage />} />
          <Route path="/grupos/:id" element={<LoginPage />} />
          <Route path="/ao-vivo/:id" element={<LoginPage />} />
          <Route path="/instalar" element={<SetupPage />} />
          <Route path="*" element={<Navigate to="/entrar" replace />} />
        </>
      )}
    </Routes>
  );
}
