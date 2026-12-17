import { DurableObject } from "cloudflare:workers";
import type { BillItem } from "../../shared/itemized";
import type { LiveParticipant, LiveServerMessage, LiveState } from "../../shared/live";

const KEY = "state";
const EXPIRY_MS = 24 * 60 * 60 * 1000;

/**
 * Uma sessão de divisão ao vivo. Guarda a conta e quem marcou cada item, e avisa
 * todos os conectados a cada mudança. O Worker já conferiu quem pode o quê antes
 * de chamar qualquer método daqui.
 */
export class LiveSplit extends DurableObject<Env> {
  private async read(): Promise<LiveState | null> {
    return (await this.ctx.storage.get<LiveState>(KEY)) ?? null;
  }

  private async write(state: LiveState): Promise<LiveState> {
    await this.ctx.storage.put(KEY, state);
    this.broadcast({ type: "state", state });
    return state;
  }

  private broadcast(message: LiveServerMessage): void {
    const text = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        // conexão já caiu; o runtime remove sozinho
      }
    }
  }

  async init(state: LiveState): Promise<LiveState> {
    await this.ctx.storage.setAlarm(Date.now() + EXPIRY_MS);
    return this.write(state);
  }

  async getState(): Promise<LiveState | null> {
    return this.read();
  }

  /** Marca ou desmarca um item para uma pessoa. */
  async claim(itemId: string, userId: string, on: boolean): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId || state.frozen) return state;
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return state;
    const set = new Set(item.claimedBy);
    if (on) set.add(userId);
    else set.delete(userId);
    item.claimedBy = [...set].sort();
    return this.write(state);
  }

  async addItem(item: BillItem): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId || state.frozen) return state;
    state.items.push(item);
    return this.write(state);
  }

  async removeItem(itemId: string): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId || state.frozen) return state;
    state.items = state.items.filter((i) => i.id !== itemId);
    return this.write(state);
  }

  async addParticipant(person: LiveParticipant): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId || state.frozen) return state;
    if (!state.participants.some((p) => p.id === person.id)) state.participants.push(person);
    return this.write(state);
  }

  /**
   * Congela a conta e devolve o estado sobre o qual a despesa será calculada. A partir
   * daqui nenhuma marcação entra, então o que todos veem é o que foi gravado.
   */
  async freeze(): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId) return state;
    state.frozen = true;
    return this.write(state);
  }

  /** O fechamento não foi adiante (item sem dono, por exemplo): a conta volta a aceitar marcações. */
  async unfreeze(): Promise<LiveState | null> {
    const state = await this.read();
    if (!state || state.closedExpenseId) return state;
    state.frozen = false;
    return this.write(state);
  }

  async close(expenseId: string): Promise<LiveState | null> {
    const state = await this.read();
    if (!state) return null;
    if (!state.closedExpenseId) state.closedExpenseId = expenseId;
    state.frozen = false;
    return this.write(state);
  }

  /** Só a conexão WebSocket chega por aqui; o resto é chamada direta de método. */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade") !== "websocket") return new Response("esperava websocket", { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    const state = await this.read();
    server.send(JSON.stringify(state ? { type: "state", state } : { type: "gone" }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // o cliente só manda "ping" para manter a conexão; escritas vão por HTTP, já autenticadas
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1006 ? 1000 : code);
    } catch {
      // já fechado
    }
  }

  /** Sessão não fechada expira em 24 horas; fechada, o estado também não é mais necessário. */
  async alarm(): Promise<void> {
    this.broadcast({ type: "gone" });
    await this.ctx.storage.deleteAll();
  }
}
