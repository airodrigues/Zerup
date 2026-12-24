import { expect, it } from "vitest";
import { ownerCookie, addAndJoin, call } from "./helpers";
import { normalizeKey, pixCode } from "../../src/shared/pix";

it("normaliza chaves, distinguindo celular de CPF", () => {
  expect(normalizeKey("Celular", "(11) 98765-0001")).toBe("+5511987650001");
  expect(normalizeKey("CPF", "529.982.247-25")).toBe("52998224725");
  expect(normalizeKey("CPF", "52998224726")).toBeNull();
  expect(normalizeKey("CNPJ", "11.222.333/0001-81")).toBe("11222333000181");
  expect(normalizeKey("E-mail", "Bia@EXAMPLE.org")).toBe("bia@example.org");
  expect(normalizeKey("Aleatória", "abc")).toBeNull();
  expect(pixCode({type:"E-mail", key:"bia@example.org",city:"São Paulo"}, "Bía", 3001)).toContain("540530.015802BR5903Bia6009SAO PAULO");
});

it("avisa uma vez, restringe a chave ao acerto atual e permite pagar e reabrir", async () => {
  const cookie = await ownerCookie();
  const me = (await call("GET","/api/me",{cookie})).body.user;
  const bia = await addAndJoin(cookie,{name:"Bia",phone:"21998760102"});
  const caio = await addAndJoin(cookie,{name:"Caio",phone:"31987650104"});
  const pix = {type:"E-mail",key:"bia@example.org",city:"São Paulo"};
  expect((await call("PUT","/api/me/pix",{cookie:bia.cookie,body:{...pix,key:"..."}})).status).toBe(400);
  expect((await call("PUT","/api/me/pix",{cookie:bia.cookie,body:pix})).body).toEqual(pix);
  expect((await call("GET","/api/me/pix",{cookie})).body).toBeNull();
  const groupId = (await call("POST","/api/groups",{cookie,body:{name:"Viagem",groupType:"trip",memberIds:[bia.id,caio.id]}})).body.group.id;
  const path = "/api/groups/"+groupId;
  const entry = {guid:crypto.randomUUID(),groupId,description:"Mercado",currencyCode:"BRL",costMinor:3001,date:"2026-12-10",
    paid:{[bia.id]:3001},split:{type:"exact",amounts:{[me.id]:3001}}};
  const expense = (await call("POST","/api/expenses",{cookie,body:entry})).body.expense;
  const g = (await call("GET",path,{cookie})).body.group;
  const body = {close:true,version:g.version,debts:g.debts};
  const read = (who:string, amountMinor=3001) => call("POST","/api/payments/pix",{cookie:who,body:{groupId,amountMinor,
    otherId:who===bia.cookie?me.id:bia.id,receiving:who===bia.cookie}});
  expect((await read(cookie)).body).toEqual({onlyClosed:true});
  expect((await call("POST",path+"/closing",{cookie:caio.cookie,body})).status).toBe(403);
  expect((await call("POST",path+"/closing",{cookie,body:{...body,debts:[]}})).status).toBe(409);
  const closed = await call("POST",path+"/closing",{cookie,body});
  expect(closed.status).toBe(200);
  expect(closed.body.group.closedAt).toBeTruthy();
  expect(JSON.stringify(closed.body)).not.toContain(pix.key);
  expect((await call("POST",path+"/closing",{cookie,body})).status).toBe(409);
  const alerts = async (who:string) => (await call("GET","/api/activity",{cookie:who})).body.items.filter((i:any)=>i.kind==="group_closed");
  expect(await alerts(cookie)).toHaveLength(1);
  expect(await alerts(caio.cookie)).toHaveLength(0);
  expect((await read(caio.cookie)).status).toBe(409);
  expect((await read(cookie)).body.code).toContain("540530.01");
  expect((await read(bia.cookie)).body.key).toBe(pix.key);
  expect((await call("POST","/api/expenses",{cookie,body:{...entry,guid:crypto.randomUUID()}})).status).toBe(409);
  expect((await call("DELETE","/api/expenses/"+expense.id,{cookie})).status).toBe(409);
  expect((await call("POST","/api/payments",{cookie:bia.cookie,body:{guid:crypto.randomUUID(),groupId,fromUserId:me.id,toUserId:bia.id,amountMinor:1000,currencyCode:"BRL",date:entry.date}})).status).toBe(200);
  expect((await read(cookie)).status).toBe(409);
  expect((await read(cookie,2001)).body.code).toContain("540520.01");
  expect((await call("PUT","/api/me/pix",{cookie:bia.cookie,body:null})).status).toBe(200);
  expect((await read(cookie,2001)).body).toBeNull();
  expect((await call("POST",path+"/closing",{cookie,body:{...body,close:false,version:closed.body.group.version}})).body.group.closedAt).toBeNull();
  await call("PUT","/api/me/pix",{cookie:bia.cookie,body:pix});
  expect((await read(cookie,2001)).body).toEqual({onlyClosed:true});
});

it("preserva os destinatários dos demais Pix depois de um acerto parcial", async () => {
  const cookie = await ownerCookie();
  const a = (await call("GET", "/api/me", { cookie })).body.user.id;
  const b = await addAndJoin(cookie, { name: "Bento", phone: "21998760192" });
  const x = await addAndJoin(cookie, { name: "Xavier", phone: "21998760193" });
  const y = await addAndJoin(cookie, { name: "Yara", phone: "21998760194" });
  const groupId = (await call("POST", "/api/groups", { cookie, body: {
    name: "Acampamento", groupType: "trip", memberIds: [b.id,x.id,y.id],
  } })).body.group.id;
  const path = "/api/groups/" + groupId;
  const date = "2026-12-10";
  await call("POST", "/api/expenses", { cookie, body: {
    guid: crypto.randomUUID(), groupId, description: "Jantar", date, currencyCode: "BRL", costMinor: 17000,
    paid: { [x.id]: 9000, [y.id]: 8000 }, split: { type: "exact", amounts: { [a]: 10000, [b.id]: 7000 } },
  } });
  const g = (await call("GET", path, { cookie })).body.group;
  expect((await call("POST", path+"/closing", { cookie, body: { close: true, version: g.version, debts: g.debts } })).status).toBe(200);
  const pay = () => call("POST", "/api/payments", { cookie:x.cookie, body: {
    guid: crypto.randomUUID(), groupId, fromUserId: a, toUserId: x.id, amountMinor: 5000, currencyCode: "BRL", date,
  } });
  expect((await pay()).status).toBe(200);
  expect((await pay()).status).toBe(409);
  const after = (await call("GET", path, { cookie:b.cookie })).body.group;
  expect(after.debts).toContainEqual({ from: b.id, to: y.id, amount: 7000, currency: "BRL" });
  const friend = await call("GET", "/api/friends/" + x.id, { cookie });
  expect(friend.body.contexts.find((c:any) => c.groupName === "Acampamento").balances).toEqual([{currency:"BRL", amountMinor:-4000}]);
});
