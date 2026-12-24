import { fail, type Ctx } from "./http";

export type MailMessage = { from: { email: string; name: string }; to: string; subject: string; text: string; html: string };
type Content = Pick<MailMessage, "subject" | "text" | "html">;
type Transport = (message: MailMessage) => Promise<unknown>;

let transport: Transport | null = null;
/** Só para testes: troca a entrega por uma função que anota o que seria enviado. */
export function setMailTransport(t: Transport | null): void {
  transport = t;
}

export const mailEnabled = (env: Env) => !!(env.EMAIL && env.MAIL_FROM);

/** Texto simples e HTML com o mesmo conteúdo. Nada digitado por terceiros entra na mensagem. */
function layout(subject: string, before: string, highlight: string, after: string): Content {
  return {
    subject,
    text: [before, highlight, after].filter(Boolean).join("\n\n") + "\n\nZerup by PlumaByte",
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f6f3ec;color:#1f1d1a;font-family:system-ui,sans-serif">
<div style="max-width:440px;margin:auto;padding:28px;background:#fffdf9;border:1px solid #e8e2d5;border-radius:22px">
<p style="margin:0 0 20px;font-size:24px;font-weight:700">Zerup</p>
<p style="margin:0 0 18px;line-height:1.5">${before}</p>
${highlight ? `<p style="margin:0 0 18px;font-size:30px;font-weight:700;letter-spacing:4px;color:#a54418">${highlight}</p>` : ""}
<p style="margin:0;line-height:1.5;color:#6b6359">${after}</p>
</div></body></html>`,
  };
}

const PURPOSE = { register: "criar sua conta", reset: "trocar seu PIN", link: "vincular este e-mail à sua conta" };

export const codeMessage = (purpose: keyof typeof PURPOSE, code: string): Content =>
  layout(
    `${code} é o seu código do Zerup`,
    `Use este código para ${PURPOSE[purpose]}:`,
    code,
    "Ele vale por 10 minutos. Não passe o código a ninguém. Se não foi você que pediu, ignore esta mensagem.",
  );

/** Vai para o dono do endereço, em vez de a tela contar a qualquer um que ele tem conta. */
export function accountExistsMessage(origin: string): Content {
  const url = origin + "/entrar?login=1";
  const message = layout(
    "Você já tem uma conta no Zerup",
    "Pediram para criar uma conta com este e-mail, mas ele já tem uma.",
    "",
    `Entre em ${url}. Se esqueceu o PIN, use a opção Esqueci meu PIN. Se não foi você que pediu, ignore esta mensagem.`,
  );
  return { ...message, html: message.html.replace(url, `<a href="${url}" style="color:#a54418">${url}</a>`) };
}

export async function sendMail(env: Env, to: string, content: Content): Promise<boolean> {
  const message = { from: { email: env.MAIL_FROM!, name: "Zerup" }, to, ...content };
  try {
    await (transport ? transport(message) : env.EMAIL!.send(message));
    return true;
  } catch (err) {
    // só o código do erro: a mensagem do serviço pode trazer o endereço
    console.error("e-mail não enviado", (err as { code?: string }).code ?? "sem código");
    return false;
  }
}

/** Entrega cujo resultado a pessoa precisa saber. */
export async function sendOrFail(c: Ctx, to: string, content: Content) {
  if (!(await sendMail(c.env, to, content))) fail("unavailable", "Não foi possível enviar o e-mail. Tente de novo em alguns minutos.");
}
