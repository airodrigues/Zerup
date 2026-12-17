// Gera o par de chaves das notificações (VAPID). Rode uma vez: `npm run push:keys`.
// A chave pública pode ficar à vista; a privada é segredo (.dev.vars local, `wrangler secret put` em produção).
const b64url = (bytes) => Buffer.from(bytes).toString("base64url");
const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
const privada = await crypto.subtle.exportKey("jwk", par.privateKey);
console.log(`VAPID_PUBLIC_KEY=${b64url(publica)}`);
console.log(`VAPID_PRIVATE_KEY=${privada.d}`);
