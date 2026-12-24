import { expect, it } from "vitest";
import { addAndJoin, call, ownerCookie, db } from "./helpers";

async function scenario(n: number) {
  const cookie = await ownerCookie();
  const host = (await call("GET","/api/me",{cookie})).body.user.id;
  const a = await addAndJoin(cookie,{name:"Ana",phone:"1199200300"+n});
  const b = await addAndJoin(cookie,{name:"Bia",phone:"1199200400"+n});
  const group = (await call("POST","/api/groups",{cookie,body:{name:"Viagem",memberIds:[a.id]}})).body.group;
  const path = "/api/groups/"+group.id;
  const get = async (session=cookie) => (await call("GET",path,{cookie:session})).body.group;
  return {cookie,host,a,b,group,path,get};
}

it("a gestão é transferida somente para uma conta integrante", async () => {
  const {cookie,a,b,path,get} = await scenario(1);
  const transfer = (session:string,userId:string) => call("POST",path+"/transfer",{cookie:session,body:{userId}});
  expect((await transfer(cookie,b.id)).status).toBe(409);
  expect((await transfer(a.cookie,a.id)).status).toBe(403);
  expect((await transfer(cookie,a.id)).status).toBe(200);
  expect((await get()).canClose).toBe(false);
  expect((await get(a.cookie)).canClose).toBe(true);
  expect((await call("POST",path+"/invite-link",{cookie})).status).toBe(403);
});

it("revogar o link invalida pedidos pendentes e o próximo link pode aceitar entrada automática", async () => {
  const {cookie,b,path,get} = await scenario(2);
  const link = async (suffix="") => (await call("POST",path+"/invite-link"+suffix,{cookie})).body.group.inviteCode;
  const join = (code:string) => call("POST","/api/group-invites/"+code+"/join",{cookie:b.cookie});
  expect((await join(await link())).status).toBe(202);
  const req = (await get()).requests[0];
  await call("DELETE",path+"/invite-link",{cookie});
  expect((await call("POST",path+"/requests/"+req.id,{cookie,body:{approve:true}})).status).toBe(404);
  expect((await join(await link("?auto=1"))).status).toBe(200);
  expect((await get(b.cookie)).inviteCode).toBeNull();
});

it("uma conta existente assume somente a participação indicada após aprovação", async () => {
  const {cookie,b,path,get} = await scenario(3);
  const invite = await call("POST",path+"/personal-invites",{cookie,body:{name:"Beatriz"}});
  expect(invite.status).toBe(200);
  const token = invite.body.url.split("/").pop();
  const accept = () => call("POST","/api/invites/"+token+"/accept",{cookie:b.cookie,body:{}});
  expect((await accept()).status).toBe(202);
  const req = (await get()).requests[0];
  expect((await call("POST",path+"/requests/"+req.id,{cookie,body:{approve:true}})).status).toBe(200);
  const ids = (await get(b.cookie)).members.map((m:any)=>m.id);
  expect(ids).toContain(b.id);
  expect(ids).not.toContain(invite.body.person.id);
  expect((await accept()).status).toBe(410);
});

it.each(["cancelled","disputed"])("pagamento %s não altera o livro", async status => {
  const {cookie,a,b,host,group} = await scenario(status==="cancelled"?4:5);
  const body = {guid:crypto.randomUUID(),groupId:group.id,fromUserId:host,toUserId:a.id,amountMinor:1200,currencyCode:"BRL",date:"2026-12-16"};
  const report = await call("POST","/api/payments",{cookie,body});
  expect(report.status).toBe(202);
  const path = "/api/payments/reports/"+report.body.id;
  const resolve = (session:string) => call("POST",path,{cookie:session,body:{status}});
  expect((await resolve(b.cookie)).status).toBe(404);
  expect((await resolve(status==="cancelled"?cookie:a.cookie)).status).toBe(200);
  expect((await call("POST",path,{cookie:a.cookie,body:{status:"confirmed"}})).status).toBe(409);
  expect(await db().prepare("select id from expenses where guid=?").bind(body.guid).first()).toBeNull();
});

it("uma fila de outra conta não pode gravar despesas após troca de sessão",async () => {
  const cookie = await ownerCookie();
  expect((await call("POST","/api/expenses",{cookie,account:"outra-conta",body:{}})).status).toBe(412);
});

it("o criador organiza o acerto de participantes sem conta sem tornar o registro público",async () => {
  const {cookie,path,a,group} = await scenario(6);
  const add = async (name:string) => (await call("POST",path+"/personal-invites",{cookie,body:{name}})).body.person.id;
  const fromUserId = await add("Leo");
  const toUserId = await add("Eva");
  const body = {guid:crypto.randomUUID(),groupId:group.id,fromUserId,toUserId,amountMinor:500,currencyCode:"BRL",date:"2026-12-16"};
  expect((await call("POST","/api/payments",{cookie:a.cookie,body})).status).toBe(403);
  expect((await call("POST","/api/payments",{cookie,body})).body.recorded).toBe(true);
  expect((await call("GET","/api/expenses?groupId="+group.id,{cookie:a.cookie})).body.expenses).toHaveLength(0);
});


it("um membro fora do rateio corrige a despesa, sem acesso ao recibo ou às despesas privadas",async () => {
  const {cookie,path,a,b,host,group} = await scenario(7);
  await call("POST",path+"/members",{cookie,body:{personId:b.id}});
  const body = {guid:crypto.randomUUID(),groupId:group.id,description:"Hotel",costMinor:10000,
    date:"2026-12-16",currencyCode:"BRL",paid:{[host]:10000},split:{type:"equal",userIds:[host,a.id]}};
  const expense = (await call("POST","/api/expenses",{cookie,body})).body.expense;
  const route = "/api/expenses/"+expense.id;
  const corrected = await call("PUT",route,{cookie:b.cookie,body:{
    ...body,version:expense.version,costMinor:12000,paid:{[host]:12000},
  }});
  expect(corrected.status).toBe(200);
  expect(corrected.body.expense.createdBy).toBe(host);
  expect(corrected.body.history[0]).toMatchObject({name:"Bia",previous:{costMinor:10000}});
  expect((await call("PUT",route+"/receipt",{cookie:b.cookie,body:{}})).status).toBe(404);
  const activity = (await call("GET","/api/activity",{cookie:a.cookie})).body.items;
  expect(activity.some((e:any)=>e.kind==="expense_updated" && e.expenseId===expense.id)).toBe(true);
  const direct = (await call("POST","/api/expenses",{cookie,body:{...body,groupId:null,guid:crypto.randomUUID()}})).body.expense;
  expect((await call("PUT","/api/expenses/"+direct.id,{cookie:b.cookie,body})).status).toBe(404);
});
