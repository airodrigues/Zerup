/**
 * Saldo nunca é guardado: sai destas contas, feitas sobre as partes de cada despesa.
 * Tudo em unidades mínimas de uma única moeda; quem chama separa por moeda.
 */

export type ShareRow = { expenseId: string; userId: string; paid: number; owed: number };

/** `from` deve `amount` a `to`. */
export type Debt = { from: string; to: string; amount: number };

/** Pago menos devido, somado por pessoa. Positivo: tem a receber. */
export function netByUser(shares: ShareRow[]): Record<string, number> {
  const net: Record<string, number> = {};
  for (const s of shares) net[s.userId] = (net[s.userId] ?? 0) + s.paid - s.owed;
  return net;
}

/**
 * Casa devedores com credores até zerar todos. `order` decide a vez de cada um.
 * Entrada precisa somar zero.
 */
function settle(net: Record<string, number>, order: (a: [string, number], b: [string, number]) => number): Debt[] {
  const creditors = Object.entries(net)
    .filter(([, v]) => v > 0)
    .sort(order);
  const debtors = Object.entries(net)
    .filter(([, v]) => v < 0)
    .map(([id, v]): [string, number] => [id, -v])
    .sort(order);
  const out: Debt[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci]!;
    const d = debtors[di]!;
    const amount = Math.min(c[1], d[1]);
    if (amount > 0) out.push({ from: d[0], to: c[0], amount });
    c[1] -= amount;
    d[1] -= amount;
    if (c[1] === 0) ci++;
    if (d[1] === 0) di++;
  }
  return out;
}

const byId = (a: [string, number], b: [string, number]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const byAmountDesc = (a: [string, number], b: [string, number]) => b[1] - a[1] || byId(a, b);

/** Quem deve a quem dentro de uma despesa: devedores casados com credores em ordem de id. */
export function expenseDebts(shares: ShareRow[]): Debt[] {
  return settle(netByUser(shares), byId);
}

/** Soma dívidas par a par e compensa os dois sentidos; pares zerados somem. */
export function sumDebts(debts: Debt[]): Debt[] {
  const pairs = new Map<string, { a: string; b: string; net: number }>();
  for (const d of debts) {
    const [a, b] = d.from < d.to ? [d.from, d.to] : [d.to, d.from];
    const key = `${a}\u0000${b}`;
    const p = pairs.get(key) ?? { a, b, net: 0 };
    // net > 0: `a` deve a `b`
    p.net += d.from === a ? d.amount : -d.amount;
    pairs.set(key, p);
  }
  const out: Debt[] = [];
  for (const p of pairs.values()) {
    if (p.net > 0) out.push({ from: p.a, to: p.b, amount: p.net });
    else if (p.net < 0) out.push({ from: p.b, to: p.a, amount: -p.net });
  }
  return out.sort((x, y) => (x.from === y.from ? (x.to < y.to ? -1 : 1) : x.from < y.from ? -1 : 1));
}

/**
 * Reduz o número de pagamentos de um grupo mantendo o líquido de cada pessoa:
 * o maior devedor paga ao maior credor, e assim por diante.
 */
export function simplifyDebts(net: Record<string, number>): Debt[] {
  return settle(net, byAmountDesc);
}

/** Dívidas originais de um conjunto de despesas: por despesa, depois somadas por par. */
export function originalDebts(shares: ShareRow[]): Debt[] {
  const byExpense = new Map<string, ShareRow[]>();
  for (const s of shares) {
    const list = byExpense.get(s.expenseId);
    if (list) list.push(s);
    else byExpense.set(s.expenseId, [s]);
  }
  const all: Debt[] = [];
  for (const rows of byExpense.values()) all.push(...expenseDebts(rows));
  return sumDebts(all);
}
