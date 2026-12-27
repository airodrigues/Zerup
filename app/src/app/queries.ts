import type { AvatarMap } from "../shared/avatars";
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ActivityFeed,
  ActivityItem,
  BalancesOverview,
  CommentDto,
  GroupInviteInfo,
  ExpenseDto,
  ExpenseInput,
  ExpenseList,
  FriendDetail,
  GroupDetail,
  GroupSummary,
  GroupTotals,
  InviteInfo,
  InviteLink,
  Me,
  PaymentInput,
  PersonalInvite,
  PersonalInviteInput,
  Person,
} from "../shared/schemas";
import type { CreateLiveInput, LiveState } from "../shared/live";
import type { ReceiptSuggestion } from "../shared/receipt";
import { api, ApiError } from "./api";

export const chaves = {
  me: ["me"] as const,
  avatars: (id: string) => ["avatars", id] as const,
  setup: ["setup"] as const,
  people: ["people"] as const,
  invite: (token: string) => ["invite", token] as const,
  balances: ["balances"] as const,
  friend: (id: string) => ["friend", id] as const,
  groups: ["groups"] as const,
  group: (id: string) => ["group", id] as const,
  expenses: (filtro: ExpenseFilter) => ["expenses", filtro] as const,
  expense: (id: string) => ["expense", id] as const,
};

export type ExpenseFilter = { date?: string; groupId?: string; friendId?: string; deleted?: boolean };

/** Tudo que depende de despesas, grupos ou pessoas. Qualquer escrita invalida o conjunto. */
const LIVRO = new Set(["payment-reports", "balances", "friend", "groups", "group", "expenses", "expense", "people", "activity", "avatars"]);

export function useRefreshLedger() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => LIVRO.has(String(q.queryKey[0])) });
}

const SESSION_EVENT = "zerup-session-change";

/** Quem está logado; `null` quando não há sessão. */
export function useMe() {
  const qc = useQueryClient();
  useEffect(() => {
    function atualizarSessao(event: StorageEvent) {
      if (event.key !== SESSION_EVENT || !event.newValue) return;
      // A segunda aba descarta os dados anteriores antes de consultar o cookie compartilhado.
      qc.removeQueries({ predicate: q => q.queryKey[0] !== "me" && q.queryKey[0] !== "setup" });
      if (event.newValue.startsWith("logout:")) {
        void qc.cancelQueries({ queryKey: chaves.me });
        qc.setQueryData(chaves.me, null);
      } else {
        void qc.resetQueries({ queryKey: chaves.me });
      }
      void qc.invalidateQueries({ queryKey: chaves.setup });
    }
    window.addEventListener("storage", atualizarSessao);
    return () => window.removeEventListener("storage", atualizarSessao);
  }, [qc]);
  return useQuery({
    queryKey: chaves.me,
    queryFn: async (): Promise<Me | null> => {
      try {
        const user = (await api<{ user: Me }>("/me")).user;
        const previous = qc.getQueryData<Me | null>(chaves.me);
        if (previous && (previous.id !== user.id)) {
          qc.removeQueries({ predicate: q => q.queryKey[0] !== "me" && q.queryKey[0] !== "setup" });
          await import("./offline").then(m => m.limparCacheLeitura());
        }
        return user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // sessão acabou (venceu, ou a senha foi trocada): o que estava guardado no aparelho
          // era dessa sessão e não pode continuar aparecendo
          void import("./offline").then((m) => m.limparDadosLocais());
          qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "setup" });
          return null;
        }
        throw err;
      }
    },
    // A conta guardada no aparelho aparece na hora (é o que permite abrir o app sem rede), mas
    // a sessão é sempre reconferida ao abrir: "não logado" guardado não pode esconder um login
    // feito depois, nem uma sessão vencida continuar parecendo válida.
    staleTime: 0,
    refetchOnMount: "always",
  });
}

export function useSetupStatus() {
  return useQuery({
    queryKey: chaves.setup,
    queryFn: () => api<{ needsSetup: boolean }>("/setup/status"),
    staleTime: Infinity,
  });
}

/** Depois de entrar ou sair, tudo que estava em cache é de outra sessão. */
export function useSessionChange() {
  const qc = useQueryClient();
  return (user: Me | null) => {
    // `me` é atualizado no lugar (a tela que o observa continua montada); o resto é descartado
    void import("./offline").then(m => m.limparCacheLeitura());
    void qc.cancelQueries({ queryKey: chaves.me });
    qc.setQueryData(chaves.me, user);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "setup" });
    void qc.invalidateQueries({ queryKey: chaves.setup });
    try {
      // O marcador só sinaliza a mudança. Nenhum dado da conta ou credencial é compartilhado.
      localStorage.setItem(SESSION_EVENT, (user ? "login:" : "logout:") + Date.now());
    } catch {
      // Sem armazenamento local, useMe ainda verifica a sessão ao retomar a aba.
    }
  };
}

export function useLogin() {
  const changed = useSessionChange();
  return useMutation({
    mutationFn: (body: { phone: string; password: string }) => api<{ user: Me }>("/auth/login", { body }),
    onSuccess: (res) => changed(res.user),
  });
}

export function useSetup() {
  const changed = useSessionChange();
  return useMutation({
    mutationFn: (body: { token: string; name: string; phone: string; password: string }) =>
      api<{ user: Me }>("/setup", { body }),
    onSuccess: (res) => changed(res.user),
  });
}

export function useLogout() {
  const changed = useSessionChange();
  return useMutation({
    mutationFn: () => api<{ ok: true }>("/auth/logout", { method: "POST" }),
    onSuccess: async () => {
      const { limparDadosLocais } = await import("./offline");
      await limparDadosLocais();
      changed(null);
    },
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; defaultCurrency?: string }) => api<{ user: Me }>("/me", { method: "PATCH", body }),
    onSuccess: (res) => qc.setQueryData(chaves.me, res.user),
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { current?: string; next: string }) => api<{ ok: true }>("/me/password", { body }),
    // quem acabou de criar a primeira senha passa a "ter senha" sem recarregar
    onSuccess: () => qc.setQueryData(chaves.me, (me: Me | null | undefined) => (me ? { ...me, hasPassword: true } : me)),
  });
}

export function usePeople() {
  return useQuery({
    queryKey: chaves.people,
    queryFn: async () => (await api<{ people: Person[] }>("/people")).people,
  });
}

export function useAddPerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; phone?: string }) =>
      api<{ person: Person; created: boolean }>("/people", { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: chaves.people });
      void qc.invalidateQueries({ queryKey: chaves.balances });
    },
  });
}

export function useInvitePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      api<InviteLink>(`/people/${id}/invite`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: chaves.people }),
  });
}

export function usePersonalInvite(groupId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: PersonalInviteInput) => api<PersonalInvite>(`/groups/${groupId}/personal-invites`, { body }),
    onSettled: refresh,
    gcTime: 0,
  });
}

export function useCancelPersonalInvite(groupId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (id: string) => api<unknown>(`/groups/${groupId}/personal-invites/${id}`, { method: "DELETE" }),
    onSettled: refresh,
  });
}

export function useInviteInfo(token: string) {
  return useQuery({
    queryKey: chaves.invite(token),
    queryFn: () => api<InviteInfo>(`/invites/${token}`),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
}

export type InviteAccepted = { user: Me; groupId: string | null };

/** O link pessoal basta para entrar. Quem já está na própria conta assume o lugar do contato. */
export function useAcceptInvite(token: string) {
  const changed = useSessionChange();
  return useMutation({
    mutationFn: () => api<InviteAccepted>(`/invites/${token}/accept`, { body: {} }),
    onSuccess: (res) => changed(res.user),
  });
}

/* ---------- Saldos ---------- */

export function useBalances() {
  return useQuery({ queryKey: chaves.balances, queryFn: () => api<BalancesOverview>("/balances") });
}

export function useFriend(id: string) {
  return useQuery({ queryKey: chaves.friend(id), queryFn: () => api<FriendDetail>(`/friends/${id}`), retry: false });
}

export function useFriendListAction(id: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (action: { type: "remove"; groupIds: string[] } | { type: "restore" }) =>
      action.type === "restore"
        ? api<{ ok: true }>(`/friends/${id}/restore`, { method: "POST" })
        : api<{ ok: true }>(`/friends/${id}`, { method: "DELETE", body: { groupIds: action.groupIds } }),
    onSuccess: refresh,
  });
}

/* ---------- Grupos ---------- */

export function useGroups() {
  return useQuery({
    queryKey: chaves.groups,
    queryFn: () => api<{ groups: GroupSummary[]; deleted: GroupSummary[] }>("/groups"),
  });
}

export function useGroup(id: string) {
  return useQuery({
    queryKey: chaves.group(id),
    queryFn: async () => (await api<{ group: GroupDetail }>(`/groups/${id}`)).group,
    enabled: id !== "",
    retry: false,
  });
}

export function useCreateGroup() {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: { name: string; groupType: string; memberIds: string[] }) =>
      api<{ group: GroupDetail }>("/groups", { body }),
    onSuccess: refresh,
  });
}

export function useGroupAction(groupId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (
      acao:
        | {
            tipo: "editar";
            body: {
              name?: string;
              groupType?: string;
              simplifyByDefault?: boolean;
              whatsappUrl?: string | null;
              defaultSplit?: unknown;
              version: number;
            };
          }
        | { tipo: "pedido"; id: string; approve: boolean; participant?: string | null }
        | { tipo: "transferir"; userId: string }
        | { tipo: "gerarLink"; auto?: boolean }
        | { tipo: "revogarLink" }
        | { tipo: "adicionar"; personId: string }
        | { tipo: "remover"; userId: string }
        | { tipo: "arquivar"; archived: boolean }
        | { tipo: "excluir" }
        | { tipo: "restaurar" },
    ) => {
      switch (acao.tipo) {
        case "editar":
          return api<unknown>(`/groups/${groupId}`, { method: "PATCH", body: acao.body });
        case "adicionar":
          return api<unknown>(`/groups/${groupId}/members`, { body: { personId: acao.personId } });
        case "remover":
          return api<unknown>(`/groups/${groupId}/members/${acao.userId}`, { method: "DELETE" });
        case "pedido":
          return api("/groups/" + groupId + "/requests/" + acao.id, { body: { approve: acao.approve, participant: acao.participant } });
        case "transferir":
          return api("/groups/" + groupId + "/transfer", { body: { userId: acao.userId } });
        case "gerarLink":
          return api<unknown>(`/groups/${groupId}/invite-link?auto=${acao.auto ? 1 : 0}`, { method: "POST" });
        case "revogarLink":
          return api<unknown>(`/groups/${groupId}/invite-link`, { method: "DELETE" });
        case "arquivar":
          return api<unknown>(`/groups/${groupId}/archive`, { method: "PUT", body: { archived: acao.archived } });
        case "excluir":
          return api<unknown>(`/groups/${groupId}`, { method: "DELETE" });
        case "restaurar":
          return api<unknown>(`/groups/${groupId}/restore`, { method: "POST" });
      }
    },
    onSettled: refresh,
  });
}

/* ---------- Despesas e acertos ---------- */

export function useExpenses(filtro: ExpenseFilter, ativo = true) {
  const params = new URLSearchParams();
  if (filtro.groupId) params.set("groupId", filtro.groupId);
  if (filtro.friendId) params.set("friendId", filtro.friendId);
  if (filtro.date) params.set("date", filtro.date);
  if (filtro.deleted) params.set("deleted", "1");
  const qs = params.toString();
  return useQuery({
    queryKey: chaves.expenses(filtro),
    queryFn: () => api<ExpenseList>(`/expenses${qs ? `?${qs}` : ""}`),
    enabled: ativo,
  });
}

type ExpenseReply = { history?: { name: string; at: number; version: number; previous: { description: string; costMinor: number; currency: string; date: string } }[]; expense: ExpenseDto; people: Person[] };

export function useExpense(id: string | undefined) {
  return useQuery({
    queryKey: chaves.expense(id ?? ""),
    queryFn: () => api<ExpenseReply>(`/expenses/${id}`),
    enabled: !!id,
    retry: false,
  });
}

export function useSaveExpense(id?: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    // Uma criação sem rede precisa chegar ao onError para entrar na fila persistente.
    networkMode: id ? "online" : "always",
    mutationFn: (body: ExpenseInput) =>
      id ? api<ExpenseReply>(`/expenses/${id}`, { method: "PUT", body }) : api<ExpenseReply>("/expenses", { body }),
    onSuccess: refresh,
  });
}

export function useExpenseDeletion(id: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (excluir: boolean) =>
      excluir
        ? api<ExpenseReply>(`/expenses/${id}`, { method: "DELETE" })
        : api<ExpenseReply>(`/expenses/${id}/restore`, { method: "POST" }),
    onSettled: refresh,
  });
}

export function useCreatePayment() {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: PaymentInput) => api<{pending?:boolean}>("/payments", { body }),
    onSettled: refresh,
  });
}

/* ---------- Colaboração ---------- */

export function useSaveNotes(groupId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: { text: string; version: number }) => api<unknown>(`/groups/${groupId}/notes`, { method: "PUT", body }),
    onSuccess: refresh,
  });
}

export function useGroupInvite(code: string) {
  return useQuery({
    queryKey: ["group-invite", code],
    queryFn: () => api<GroupInviteInfo>(`/group-invites/${code}`),
    retry: false,
  });
}

export function useJoinGroup(code: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: () => api<{ groupId: string; pending?: boolean }>(`/group-invites/${code}/join`, { method: "POST" }),
    onSuccess: refresh,
  });
}

export function useActivity() {
  return useQuery({
    queryKey: ["activity"],
    queryFn: () => api<ActivityFeed>("/activity"),
    // novidade dos outros só chega consultando; um minuto é suficiente para uso em família
    refetchInterval: 60_000,
  });
}

export type ActivityReadFilter = { id?: string; expenseId?: string; groupId?: string };

export function useMarkActivityRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (filtro?: ActivityReadFilter) =>
      api<{ ok: true }>("/activity/read", { method: "POST", ...(filtro ? { body: filtro } : {}) }),
    onMutate: async (filtro) => {
      await qc.cancelQueries({ queryKey: ["activity"] });
      const prev = qc.getQueryData<ActivityFeed>(["activity"]);
      if (prev) {
        const matches = (item: ActivityItem) => {
          if (item.read) return false;
          if (!filtro) return true;
          if (filtro.id) return item.id === filtro.id;
          if (filtro.expenseId) return item.expenseId === filtro.expenseId;
          if (filtro.groupId) return item.groupId === filtro.groupId && !item.expenseId;
          return true;
        };
        let dec = 0;
        const items = prev.items.map((item) => {
          if (!matches(item)) return item;
          dec++;
          return { ...item, read: true };
        });
        qc.setQueryData<ActivityFeed>(["activity"], {
          items,
          unread: Math.max(0, prev.unread - dec),
        });
      }
      return { prev };
    },
    onError: (_err, _filtro, ctx) => {
      if (ctx?.prev) qc.setQueryData(["activity"], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["activity"] }),
  });
}

export function useComments(expenseId: string) {
  return useQuery({
    queryKey: ["comments", expenseId],
    queryFn: async () => (await api<{ comments: CommentDto[] }>(`/expenses/${expenseId}/comments`)).comments,
  });
}

export function useCommentAction(expenseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (acao: { tipo: "criar"; body: string } | { tipo: "apagar"; id: string }) =>
      acao.tipo === "criar"
        ? api<unknown>(`/expenses/${expenseId}/comments`, { body: { body: acao.body } })
        : api<unknown>(`/comments/${acao.id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["comments", expenseId] });
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

export function useSettleAll() {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: { friendId: string; date: string }) => api<{ created: number; pending: number }>("/payments/settle-all", { body }),
    onSettled: refresh,
  });
}

/* ---------- Divisão ao vivo ---------- */

export const chaveLive = (id: string) => ["live", id] as const;

export function useLive(id: string, aoVivo: boolean) {
  return useQuery({
    queryKey: chaveLive(id),
    queryFn: async () => (await api<{ state: LiveState }>(`/live/${id}`)).state,
    retry: false,
    // com o WebSocket conectado o estado chega sozinho; sem ele, consulta de tempos em tempos
    refetchInterval: aoVivo ? false : 4000,
  });
}

export function useCreateLive() {
  return useMutation({
    mutationFn: async (body: CreateLiveInput) => (await api<{ state: LiveState }>("/live", { body })).state,
  });
}

type LiveAction =
  | { tipo: "marcar"; itemId: string; userId?: string; on: boolean }
  | { tipo: "item"; name: string; amountMinor: number }
  | { tipo: "removerItem"; itemId: string }
  | { tipo: "pessoa"; name: string; phone?: string };

export function useLiveAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: LiveAction) => {
      const res =
        a.tipo === "marcar"
          ? await api<{ state: LiveState }>(`/live/${id}/claim`, { body: { itemId: a.itemId, userId: a.userId, on: a.on } })
          : a.tipo === "item"
            ? await api<{ state: LiveState }>(`/live/${id}/items`, { body: { name: a.name, amountMinor: a.amountMinor } })
            : a.tipo === "removerItem"
              ? await api<{ state: LiveState }>(`/live/${id}/items/${a.itemId}`, { method: "DELETE" })
              : await api<{ state: LiveState }>(`/live/${id}/people`, { body: { name: a.name, phone: a.phone } });
      return res.state;
    },
    onSuccess: (state) => qc.setQueryData(chaveLive(id), state),
  });
}

export function useCloseLive(id: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: () => api<{ expenseId: string }>(`/live/${id}/close`, { method: "POST" }),
    onSuccess: refresh,
  });
}

/* ---------- Extras ---------- */

export function useGroupTotals(groupId: string, enabled = true) {
  return useQuery({ enabled, queryKey: ["group", groupId, "totals"], queryFn: () => api<GroupTotals>(`/groups/${groupId}/totals`) });
}

export function useReceiptAction(expenseId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: async (a: { tipo: "enviar"; blob: Blob } | { tipo: "remover" }) => {
      // a foto vai como corpo binário, fora do `api()` que só fala JSON
      const res = await fetch(`/api/expenses/${expenseId}/receipt`, {
        method: a.tipo === "enviar" ? "PUT" : "DELETE",
        headers: a.tipo === "enviar" ? { "content-type": a.blob.type || "image/jpeg" } : undefined,
        body: a.tipo === "enviar" ? a.blob : undefined,
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!res.ok) throw new ApiError(res.status, (data?.error as never) ?? "internal", data?.message ?? "Algo deu errado. Tente de novo.");
      return data;
    },
    onSettled: refresh,
  });
}

export function useRemind(friendId: string) {
  return useMutation({ mutationFn: () => api<{ ok: true }>(`/friends/${friendId}/remind`, { method: "POST" }) });
}

export function useUpdatePerson(personId: string) {
  const refresh = useRefreshLedger();
  return useMutation({
    mutationFn: (body: { name?: string; phone?: string | null }) =>
      api<{ person: Person }>(`/people/${personId}`, { method: "PATCH", body }),
    onSuccess: refresh,
  });
}

/** Manda a foto do recibo para leitura e devolve a sugestão. Nada é gravado. */
export function useScanReceipt() {
  return useMutation({
    mutationFn: async (a: { blob: Blob; currency: string }): Promise<ReceiptSuggestion> => {
      let res: Response;
      try {
        res = await fetch(`/api/receipts/scan?currency=${encodeURIComponent(a.currency)}`, {
          method: "POST",
          headers: { "content-type": a.blob.type || "image/jpeg" },
          body: a.blob,
          credentials: "same-origin",
        });
      } catch {
        throw new ApiError(0, "network", "Sem conexão. A leitura de recibo precisa de internet.");
      }
      const data = (await res.json().catch(() => null)) as { suggestion?: ReceiptSuggestion; error?: string; message?: string } | null;
      if (!res.ok || !data?.suggestion) {
        throw new ApiError(res.status, (data?.error as never) ?? "internal", data?.message ?? "Algo deu errado. Tente de novo.");
      }
      return data.suggestion;
    },
  });
}

export function useAvatars(id: string) {
  return useQuery({
    queryKey: chaves.avatars(id),
    queryFn: () => api<AvatarMap>("/avatars"),
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: 1,
  });
}

export function useSaveAvatar(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (selection: Blob | string | null) => api<{ key: string | null }>("/avatars", {
      method: "PUT", body: selection instanceof Blob ? selection : { key: selection },
    }),
    onSuccess: async ({ key }) => {
      await qc.cancelQueries({ queryKey: chaves.avatars(id) });
      qc.setQueryData<AvatarMap>(chaves.avatars(id), old => {
        const next = { ...old };
        if (key) next[id] = key;
        else delete next[id];
        return next;
      });
    },
  });
}
