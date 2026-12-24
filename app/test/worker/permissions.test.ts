import { expect, it } from "vitest";
import { addAndJoin, call, ownerCookie } from "./helpers";

it("acesso restrito ao grupo e correções por qualquer integrante", async () => {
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
  expect(summary.observing).toBeUndefined();
  expect((await get("groups", eva.cookie)).body).toMatchObject({groups: []});
  expect((await get("groups", bia.cookie)).body.groups[0].id).toBe(groupId);
  expect((await get("people", bia.cookie)).body.people.map((p:any) => p.id)).not.toContain(duda.id);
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
  expect((await add(admin)).status).toBe(404);
  const expense = (await add(ana.cookie)).body.expense;
  const url = "/api/expenses/"+expense.id;
  const body = {...entry,guid:expense.guid,description:"Feira",version:expense.version};
  for (const cookie of [admin,eva.cookie]) {
    for (const route of [path,list,path+"/totals",path+"/export.csv","expenses/"+expense.id]) {
      expect((await get(route,cookie)).status,route).toBe(404);
    }
    expect((await call("PUT",url,{cookie,body})).status).toBe(404);
  }
  const edited = await call("PUT",url,{cookie:bia.cookie,body});
  expect(edited.status).toBe(200);
  expect(edited.body.history[0]).toMatchObject({name:"Bia",previous:{description:"Mercado"}});
  expect((await call("PUT",url,{cookie:duda.cookie,body})).status).toBe(409);
  expect((await get(path,bia.cookie)).body.group.members.every((m:any)=>m.phone===null)).toBe(true);
  expect((await call("POST","/api/payments",{cookie:ana.cookie,body:{guid:crypto.randomUUID(),groupId,
    fromUserId:bia.id,toUserId:duda.id,amountMinor:100,currencyCode:"BRL",date:body.date}})).status).toBe(403);
  expect((await call("DELETE","/api/"+path+"/members/"+bia.id,{cookie:bia.cookie})).status).toBe(200);
  expect((await get(path,bia.cookie)).status).toBe(404);
  expect((await get("balances",bia.cookie)).body.totals).toEqual([{currency:"BRL",amountMinor:-3500}]);
});
