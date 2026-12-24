import { tr } from "../../shared/locale";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatMoney } from "../../shared/money";
import { api, mensagemDe } from "../api";
import { useRefreshLedger } from "../queries";
import { Button } from "./Button";

type Report = {
  id: string; incoming: boolean; other: string; group?: string;
  date: string; amount: number; currency: string;
};

export function PaymentReports() {
  const refresh = useRefreshLedger();
  const reports = useQuery({
    queryKey: ["payment-reports"],
    queryFn: () => api<Report[]>("/payments/reports"),
    refetchInterval: 60000,
  });
  const action = useMutation({
    mutationFn: ({id,status}: {id:string; status:"confirmed"|"disputed"|"cancelled"}) =>
      api("/payments/reports/" + id, {body:{status}}),
    onSettled: refresh,
  });
  if (!reports.data?.length) return null;
  return <section className="pagina__bloco pilha">
    <h2>{tr("Pagamentos aguardando confirmação", "Payments awaiting confirmation")}</h2>
    {reports.data.map(p => <div className="pilha" key={p.id}>
      <strong>{p.incoming ? "De " : "Para "}{p.other} · {formatMoney(p.amount,p.currency)}</strong>
      <small>{p.group ?? "Entre amigos"} · {p.date}</small>
      {p.incoming ? <>
        <p>{tr("Confira o recebimento antes de confirmar. O Zerup não verifica transferências bancárias.", "Verify the payment before confirming. Zerup cannot check bank transfers.")}</p>
        <div className="linha-acoes">
          <Button pequeno disabled={action.isPending} onClick={() => action.mutate({id:p.id,status:"confirmed"})}>{tr("Recebi", "Received")}</Button>
          <Button pequeno variante="contorno" disabled={action.isPending} onClick={() => action.mutate({id:p.id,status:"disputed"})}>{tr("Contestar", "Dispute")}</Button>
        </div>
      </> : <Button pequeno variante="contorno" disabled={action.isPending} onClick={() => action.mutate({id:p.id,status:"cancelled"})}>{tr("Cancelar aviso", "Cancel notice")}</Button>}
    </div>)}
    {action.isError && <p role="alert">{mensagemDe(action.error)}</p>}
  </section>;
}
