import { expect, it } from "vitest";
import { addAndJoin, call, ownerCookie } from "./helpers";

it("admin gerencia sem participar, amigos lançam por terceiros e só os envolvidos veem acertos", async () => {
  const admin = await ownerCookie();
  const ana = await addAndJoin(admin, {name: "Ana", phone: "11998762001"});
  const bia = await addAndJoin(ana.cookie, {name: "Bia", phone: "11998762002"});
  const duda = await addAndJoin(ana.cookie, {name: "Duda", phone: "11998762003"});
  const eva = await addAndJoin(ana.cookie, {name: "Eva", phone: "11998762004"});
  const get = async (path: string, cookie: string) => call("GET", "/api/" + path, {cookie});
  const group = (await call("POST", "/api/groups", {cookie: ana.cookie, body: {
    name: "Só amigas", groupType: "trip", memberIds: [bia.id, duda.id],
  }})).body.group;
  const groupId = group.id;
  const path = "groups/" + groupId;
  const list = "expenses?groupId=" + groupId;
  const summary = (await get("groups", admin)).body;
  expect(summary.groups).toHaveLength(0);
  expect(summary.observing.map((g:any) => g.id)).toEqual([groupId]);
  expect((await get("groups", eva.cookie)).body).toMatchObject({groups: [], observing: []});
  expect((await get("groups", bia.cookie)).body.groups[0].id).toBe(groupId);
  expect((await get("people", bia.cookie)).body.people.map((p:any) => p.id)).toContain(duda.id);
  // Uma integrante comum também pode lançar só para os outros dois.
  const extra = await call("POST","/api/expenses",{cookie:bia.cookie,body:{
    guid:crypto.randomUUID(), groupId, description:"Táxi", costMinor:1000, currencyCode:"BRL", date:"2026-12-12",
    paid:{[duda.id]:1000}, split:{type:"exact",amounts:{[ana.id]:1000}},
  }});
  expect(extra.status).toBe(200);
  expect(extra.body.expense.createdBy).toBe(bia.id);
  expect((await call("DELETE","/api/expenses/"+extra.body.expense.id,{cookie:bia.cookie})).status).toBe(200);
  const entry = { groupId, description:"Mercado", costMinor:3500, currencyCode:"BRL", date:"2026-12-12",
    paid:{[duda.id]:3500}, split:{type:"exact",amounts:{[bia.id]:3500}} };
  const add = (cookie:string) => call("POST","/api/expenses",{cookie,body:{...entry,guid:crypto.randomUUID()}});
  const byAdmin = await add(admin);
  expect(byAdmin.status).toBe(200);
  expect((await call("DELETE", "/api/expenses/" + byAdmin.body.expense.id, {cookie:admin})).status).toBe(200);
  expect((await add(eva.cookie)).status).toBe(404);
  const expense = (await add(ana.cookie)).body.expense;
  expect(expense.createdBy).toBe(ana.id);
  expect(expense.shares.map((s:any) => s.userId)).not.toContain(ana.id);
  for (const url of [path, list, path+"/totals", path+"/export.csv", "expenses/"+expense.id]) {
    expect((await get(url,eva.cookie)).status, url).toBe(404);
    expect((await get(url,admin)).status, url).toBe(200);
  }
  const view = (await get(path,admin)).body.group;
  expect(view).toMatchObject({observer:true,canClose:true,myBalances:[],memberCount:3,inviteCode:null});
  expect(view.debts).toEqual([{from:bia.id,to:duda.id,currency:"BRL",amount:3500}]);
  expect((await call("DELETE","/api/expenses/"+expense.id,{cookie:eva.cookie})).status).toBe(404);
  const payer = (await get(path,bia.cookie)).body.group;
  expect(payer.debts).toEqual(view.debts);
  const own = (await get(path,ana.cookie)).body.group;
  expect(own).toMatchObject({debts:[],hasPending:true,canClose:true});
  expect((await call("POST","/api/"+path+"/closing",{cookie:ana.cookie,body:{close:true,debts:[],version:own.version}})).status).toBe(200);
  expect((await get("activity",bia.cookie)).body.items.some((i:any)=>i.kind==="group_closed")).toBe(true);
  const pay = (cookie:string) => call("POST","/api/payments",{cookie,body:{guid:crypto.randomUUID(),groupId,
    fromUserId:bia.id,toUserId:duda.id,amountMinor:1200,currencyCode:"BRL",date:entry.date}});
  expect((await pay(ana.cookie)).status).toBe(403);
  const id = (await pay(bia.cookie)).body.expense.id;
  for (const cookie of [admin,bia.cookie,duda.cookie]) expect((await get("expenses/"+id,cookie)).status).toBe(200);
  for (const cookie of [ana.cookie,eva.cookie]) expect((await get("expenses/"+id,cookie)).status).toBe(404);
  expect((await get("expenses/"+id+"/comments",ana.cookie)).status).toBe(404);
  expect((await get(list,ana.cookie)).body.expenses.map((e:any)=>e.id)).toEqual([expense.id]);
  expect((await get(path+"/export.csv",ana.cookie)).body).not.toContain("Acerto");
  expect((await get("activity",ana.cookie)).body.items.some((i:any)=>i.expenseId===id)).toBe(false);
  expect((await get("balances",admin)).body.totals).toEqual([]);
});

it("o administrador sai, continua gerindo o grupo e só volta ao rateio por escolha", async () => {
  const cookie = await ownerCookie();
  const me = (await call("GET", "/api/me", { cookie })).body.user.id;
  const ana = await addAndJoin(cookie, { name: "Ana", phone: "11998763001" });
  const bia = await addAndJoin(cookie, { name: "Bia", phone: "11998763002" });
  const guest = await addAndJoin(cookie, { name: "Fora", phone: "11998763003" });
  const g = (await call("POST", "/api/groups", {cookie, body: { name: "Ensaio", groupType: "trip", memberIds:[ana.id] }})).body.group;
  const path = "/api/groups/" + g.id;
  const get = async () => (await call("GET", path, {cookie})).body.group;
  expect((await call("DELETE", path+"/members/"+me, {cookie})).body.left).toBe(true);
  const outside = await get();
  expect(outside).toMatchObject({observer:true, canClose:true, memberCount:1, myBalances:[]});
  expect((await call("POST",path+"/members",{cookie:guest.cookie,body:{personId:guest.id}})).status).toBe(404);
  expect((await call("PATCH",path,{cookie:guest.cookie,body:{name:"Não", version:outside.version}})).status).toBe(404);
  expect((await call("PATCH",path,{cookie,body:{name:"Viagem",version:outside.version}})).status).toBe(200);
  expect((await call("DELETE",path,{cookie})).status).toBe(200);
  expect((await call("POST",path+"/restore",{cookie})).status).toBe(200);
  expect((await call("POST",path+"/members",{cookie,body:{personId:bia.id}})).status).toBe(200);
  const date = "2026-12-12";
  const entry = {guid:crypto.randomUUID(), groupId:g.id, description:"Almoço", date, currencyCode:"BRL",
    costMinor:3000, paid:{[ana.id]:3000},split:{type:"exact",amounts:{[bia.id]:3000}}};
  expect((await call("POST","/api/expenses",{cookie,body:{...entry,paid:{[me]:3000}}})).status).toBe(400);
  expect((await call("POST","/api/expenses",{cookie,body:entry})).status).toBe(200);
  expect((await call("DELETE",path,{cookie})).status).toBe(409);
  const before = await get();
  const close = (close:boolean, version:number) => call("POST",path+"/closing",{cookie,body:{close, version, debts:before.debts}});
  expect((await close(true,before.version)).status).toBe(200);
  expect((await call("POST",path+"/pix",{cookie,body:before.debts[0]})).status).toBe(403);
  expect((await call("POST","/api/payments",{cookie,body:{guid:crypto.randomUUID(),groupId:g.id,
    fromUserId:bia.id,toUserId:ana.id,amountMinor:1000,currencyCode:"BRL",date}})).status).toBe(200);
  expect((await close(false,(await get()).version)).status).toBe(200);
  const after = await get();
  expect(after).toMatchObject({observer:true,memberCount:2,myBalances:[]});
  expect(after.debts[0].amount).toBe(2000);
  const joined = (await call("POST",path+"/members",{cookie,body:{personId:me}})).body.group;
  expect(joined).toMatchObject({observer:false,memberCount:3,debts:after.debts,myBalances:[]});
});
