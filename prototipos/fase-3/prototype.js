const stage=document.querySelector('#stage'),tools=document.querySelector('#tools'),modal=document.querySelector('#sheet');
const labels=['Boas-vindas','Grupos','Comanda','Nova despesa'],names=['Você','Ana','Bruno','Clara'],colors=['#448781','#df9862','#8e9d66','#af7881'];
const params=new URLSearchParams(location.search);
let view=params.get('view')||(innerWidth<720?'focus':'all'),screen=Number(params.get('screen')||0),theme=params.get('theme')==='Petrol'?'Petrol':'Cream',tab=0;
let draft={name:'Almoço na praia',value:'168,00',payer:0,people:[0,1,2,3],category:'Utensils',date:'2026-12-16'};
const ledger=[
 ['Utensils','Jantar em Ipanema',25600,1],['Car','Táxi para o hotel',6800,2],['Coffee','Café da manhã',9200,3],
 ['BedDouble','Hospedagem',43200,0],['Ticket','Bondinho',14000,2],['ShoppingBasket','Mercado',6000,3],
].map(([icon,name,amount,payer],i)=>({icon,name,amount,payer,people:[0,1,2,3],date:i<3?'2026-12-16':'2026-12-15'}));
const svg=k=>icons[k]||'', esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const cash=n=>(Math.abs(n)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const av=i=>`<span class="avatar" style="--x:${[0,33.333,66.667,100][i]}%" aria-hidden="true"></span>`;
const faces=()=>`<span class="faces">${names.map((_,i)=>av(i)).join('')}</span>`;
const iconBtn=(icon,action,title)=>`<button class="icon" data-act="${action}" aria-label="${title}" title="${title}">${svg(icon)}</button>`;
const button=(title,action,icon='',variant='primary')=>`<button class="pb-button ${variant}" data-act="${action}">${svg(icon)}${title}</button>`;
const wordmark=`<span class="wordmark">Zerup</span>`;
const sections=['Despesas','Saldos','Acertos'];
const money=(n,large=false)=>`<strong class="${large?'amount':''}"><small>R$</small> ${cash(n).slice(3)}</strong>`;
const peoplePaid=()=>names.map((_,i)=>ledger.reduce((a,e)=>a+(e.payer===i?e.amount:0),0));
const portions=(cents,people)=>names.map((_,i)=>!people.includes(i)?0:Math.floor(cents/people.length)+(people.indexOf(i)<cents%people.length?1:0));
const balances=()=>peoplePaid().map((paid,i)=>paid-ledger.reduce((sum,e)=>sum+portions(e.amount,e.people)[i],0));
function balance(n){return `<span class="${n>0?'green':n<0?'red':''}">${n===0?'Tudo certo':(n>0?'Você recebe ':'Você paga ')+cash(n)}</span>`}
function welcome(){
 return `<div class="welcome page"><div class="between"><button class="row locale" data-act="language">${svg('Globe')} PT-BR ${svg('ChevronDown')}</button>${themeButton()}</div>
 <div class="hero"><h1>${wordmark}</h1><div class="by">by <img alt="" src="assets/pluma.svg">PlumaByte</div>
 <div class="scene">${shore}</div>
 <h2>Divida as despesas.<br>Aproveite a viagem.</h2>
 <p>Organize os gastos da turma e veja<br>quem paga quanto a quem.</p></div>
 <div class="actions">${button('Continuar com e-mail','email','Mail')}
 <button class="pb-button outline" data-act="google"><b class="google">G</b>Continuar com Google</button>
 <button class="demo row" data-act="go1">Experimentar sem cadastro ${svg('ArrowRight')}</button>
 </div><p class="legal">Ao continuar, você concorda com os <button data-act="terms">Termos</button><br>e a <button data-act="terms">Política de Privacidade</button>.</p></div>`
}
function themeButton(){return iconBtn(theme==='Cream'?'Moon':'Sun','theme','Alternar tema')}
function groups(){
 const n=balances()[0],net=n-4850;
 return `<div class="page groups"><div class="between brand">${wordmark}<div class="row">${themeButton()}<button data-act="Conta" aria-label="Minha conta">${av(0)}</button></div></div>
 <div class="pad"><h1>Meus grupos</h1>
 <div class="overview"><div class="between"><span>Saldo geral</span>${svg('Wallet')}</div>
 <div class="big">${net<0?'− ':''}${money(net,true)}</div>
 <div class="stats"><div>${svg('ArrowDownLeft')}<span>A receber<b>${cash(Math.max(0,n))}</b></span></div><div>${svg('ArrowUpRight')}<span>A pagar<b>${cash(4850+Math.max(0,-n))}</b></span></div></div></div>
 <div class="between subhead"><b>Seus grupos <span class="count">3</span></b><button class="row link" data-act="newgroup">${svg('Plus')} Novo grupo</button></div>
 <div class="list">${[['beach','Rio com amigos','4 pessoas',n],['home','Apê 302','3 pessoas',-4850],['pizza','Pizza de sexta','6 pessoas',0]].map(([type,title,size,saldo],i)=>`<button class="group row" data-act="${i?type:'go2'}">${tile(type)}<span class="grow"><b>${title}</b><small>${size}</small>${balance(saldo)}</span>${svg('ChevronRight')}</button>`).join('')}</div></div>
 <div class="push"></div><div class="pad">${button('Nova despesa','go3','Plus')}</div>
 <nav>${['Grupos','Amigos','Atividade','Conta'].map((l,i)=>`<button class="${i?'':'selected'}" data-act="${i?l:'go1'}">${svg(['UsersRound','UserRound','Activity','CircleUserRound'][i])}${l}</button>`).join('')}</nav></div>`
}
function pageHeader(name,back,more){return `<div class="between title">${iconBtn('ArrowLeft','go'+back,'Voltar')}<h1>${name}</h1>${more}</div>`}
function entry(e,i){return `<button class="row item" data-act="entry${i}"><span class="symbol">${svg(e.icon)}</span><span class="grow"><b>${esc(e.name)}</b><small>${e.payer===0?'Você pagou':names[e.payer]+' pagou'}</small></span><b>${cash(e.amount)}</b></button>`}
function comanda(){
 const paid=peoplePaid(),sum=paid.reduce((x,y)=>x+y),net=balances();
 const days=[...new Set(ledger.map(e=>e.date))].sort().reverse();
 return `<div class="page comanda">${pageHeader('Rio com amigos',1,iconBtn('Ellipsis','more','Opções do grupo'))}
 <div class="pad"><section class="paper">
 <div class="between"><span class="caps">Comanda</span><button class="row link" data-act="graph">${svg('ChartColumn')} Gráficos ${svg('ChevronRight')}</button></div>
 <div class="between total"><div><small>Total da viagem</small>${money(sum,true)}</div><button data-act="members" aria-label="Participantes">${faces()}</button></div>
 <div class="bar">${paid.map((p,i)=>`<i style="flex:${p};background:${colors[i]}"></i>`).join('')}</div>
 <div class="legend">${names.map((name,i)=>`<div class="row"><i style="background:${colors[i]}"></i>${name}<b>${cash(paid[i])}</b></div>`).join('')}</div>
 <div class="tear"></div><button class="between summary" data-act="tab2"><div><small>${net[0]>=0?'Você recebe':'Você paga'}</small><strong class="${net[0]>=0?'green':'red'}">${cash(net[0])}</strong></div><span class="row">Ver acertos ${svg('ChevronRight')}</span></button>
 </section>
 <div class="pb-tabs switch">${sections.map((l,i)=>`<button data-act="tab${i}" aria-pressed="${tab===i}">${l}</button>`).join('')}</div></div>
 <div class="feed pad">${!tab?days.map(date=>`<div class="date">${day(date)}</div>`+ledger.map((e,i)=>e.date===date?entry(e,i):'').join('')).join(''):tab===1?names.map((n,i)=>`<div class="row item">${av(i)}<b class="grow">${n}</b>${balance(net[i]).replace('Você ','')}</div>`).join(''):debts(net)}</div>
 <div class="bottom pad">${button('Nova despesa','go3','Plus')}</div></div>`
}
function debts(net){
 const a=net.slice(),out=[];
 for(let i=0;i<a.length;i++)for(let j=0;j<a.length;j++)if(a[i]<0&&a[j]>0){
 const v=Math.min(-a[i],a[j]);a[i]+=v;a[j]-=v;
 if(!i||!j)out.push(`<div class="row item">${av(i||j)}<div class="grow">${!i?'Você paga a '+names[j]:'Você recebe de '+names[i]}</div><b>${cash(v)}</b></div>`)
 }
 return out.join('')||'<p>Você está em dia.</p>'
}
function day(s){return new Date(s+'T12:00').toLocaleDateString('pt-BR',{day:'numeric',month:'long'})}
function cents(){const m=/^(\d{1,6})(?:[.,](\d{0,2}))?$/.exec(draft.value.trim());return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):0}
const cats={Utensils:'Alimentação',Car:'Transporte',BedDouble:'Hospedagem',Ticket:'Passeios',ShoppingBasket:'Compras',Coffee:'Café'};
function form(){
 return `<div class="page form">${pageHeader('Nova despesa',2,iconBtn('ScanLine','scan','Ler recibo de exemplo'))}
 <div class="pad"><button class="row chip" data-act="group">${svg('TreePalm')} Rio com amigos ${svg('ChevronDown')}</button>
 <label class="value"><small>Valor da despesa</small><span><b>R$</b><input inputmode="decimal" maxlength="9" aria-label="Valor em reais" data-key="value" style="font-size:${draft.value.length>7?32:49}px" value="${esc(draft.value)}"></span></label>
 <label class="pb-field">Descrição<input class="pb-input" data-key="name" maxlength="45" value="${esc(draft.name)}"></label>
 <div class="pair"><label class="pb-field">Categoria<span class="fieldwrap">${svg(draft.category)}<select class="pb-input" data-key="category">${Object.entries(cats).map(([v,l])=>`<option value="${v}" ${v===draft.category?'selected':''}>${l}</option>`).join('')}</select></span></label>
 <label class="pb-field">Data<span class="datebox pb-input"><span>${draft.date.split("-").reverse().join("/")}</span>${svg("CalendarDays")}<input type="date" data-key="date" value="${draft.date}" aria-label="Data"></span></label></div>
 <button class="between paid" data-act="payer"><b>Pago por</b><span class="row">${av(draft.payer)} ${names[draft.payer]} ${svg('ChevronDown')}</span></button>
 <div class="between split"><b>Dividir entre</b><button class="row link" data-act="split">Igualmente ${svg('ChevronDown')}</button></div>
 <div class="people">${names.map((name,i)=>`<button class="row" data-act="pick${i}" aria-pressed="${draft.people.includes(i)}"><i>${svg('Check')}</i>${av(i)}<span class="grow">${name}</span><b data-share="${i}"></b></button>`).join('')}</div>
 </div><div class="push"></div><div class="bottom pad">${button('Salvar despesa','save','Check')}</div></div>`
}

const screens=[welcome,groups,comanda,form];
function shares(){
 const p=portions(cents(),draft.people);
 document.querySelectorAll('[data-share]').forEach(el=>el.textContent=draft.people.includes(+el.dataset.share)?cash(p[el.dataset.share]):'—')
}
function draw(){
 document.body.dataset.theme=theme;
 const mobile=innerWidth<720,mode=mobile?'focus':view;
 tools.innerHTML=`<div class="row studio"><img src="assets/pluma.svg" alt="">PlumaByte<span>/</span><strong>Zerup</strong></div>
 <div class="pb-tabs views">${[['all','Visão geral','LayoutGrid'],['compare','Comparar','Layers2'],['focus','Navegar','ArrowRight']].map(([v,name,icon])=>`<button data-act="mode${v}" aria-pressed="${v===mode}">${svg(icon)}${name}</button>`).join('')}</div>
 <div class="row choices"><div class="pb-tabs themes">${['Cream','Petrol'].map((v,i)=>`<button data-act="set${v}" aria-pressed="${v===theme}">${svg(i?'Moon':'Sun')}<span>${v}</span></button>`).join('')}</div>${iconBtn('RotateCcw','reset','Restaurar exemplos')}</div>`;
 const states=mode==='all'?labels.map((_,i)=>[i,theme]):mode==='compare'?[[screen,'Cream'],[screen,'Petrol']]:[[screen,theme]];
 stage.className=mode;
 stage.innerHTML=`<div class="picker">${iconBtn('ChevronLeft','prev','Tela anterior')}<select aria-label="Tela" id="choose">${labels.map((l,i)=>`<option value="${i}" ${screen===i?'selected':''}>${i+1} · ${l}</option>`).join('')}</select>${iconBtn('ChevronRight','next','Próxima tela')}</div><div id="frames">${states.map(([i,t])=>`<section class="frame"><button class="caption" data-act="go${i}"><span>${mode==='compare'?t:'0'+(i+1)+'  /  '+labels[i]}</span>${svg('ArrowUpRight')}</button><div class="holder"><article class="pb phone" data-screen="${i}" data-theme="${t}" aria-label="${labels[i]} · ${t}">${screens[i]().replaceAll("leaf","leaf"+i+t)}</article></div></section>`).join('')}</div>`;
 shares();fit()
}
function fit(){
 const n=document.querySelectorAll('.frame').length;
 const scale=Math.min(1,(innerWidth-48-(n-1)*22)/(390*n));
 stage.style.setProperty('--scale',scale);
}
function go(i){screen=i;if(view==='all')view='focus';draw();scrollTo(0,0)}
function show(title,html,t=theme){
 modal.dataset.theme=t;modal.className='pb pb-dialog';
 modal.innerHTML=`<div class="between"><h2>${title}</h2>${iconBtn('X','close','Fechar')}</div><div class="pb-stack">${html}</div>`;
 modal.showModal()
}
let timer;
function notify(s){const toast=document.querySelector('#toast');toast.textContent=s;clearTimeout(timer);timer=setTimeout(()=>toast.textContent='',3000)}
function toggle(){theme=theme==='Petrol'?'Cream':'Petrol';draw()}
document.addEventListener('input',e=>{
 const key=e.target.dataset.key;
 if(key){draft[key]=e.target.value;if(key==='value')e.target.style.fontSize=(e.target.value.length>7?32:49)+'px';shares()}
})
document.addEventListener('change',e=>{
 if(e.target.id==='choose')go(+e.target.value);
 if(['category','date'].includes(e.target.dataset.key))draw()
})
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]');if(!el)return;
 const x=el.dataset.act,id=Number(x.slice(-1)),tone=el.closest('[data-theme]').dataset.theme;
 if(modal.open)modal.close();
 if(x==='close')return;
 if(x.startsWith('go'))return go(id);
 if(x.startsWith('mode')){view=x.slice(4);return draw()}
 if(x.startsWith('set')){theme=x.slice(3);if(view==='compare')view='focus';return draw()}
 if(x.startsWith('tab')){tab=id;return draw()}
 if(x.startsWith('pick')){
 if(draft.people.includes(id)){if(draft.people.length===1)return notify('Selecione pelo menos uma pessoa.');draft.people=draft.people.filter(i=>i!==id)}
 else draft.people.push(id);
 draft.people.sort();draw();return
 }
 if(x.startsWith('who')){draft.payer=id;return draw()}
 if(x.startsWith('entry')){
 const item=ledger[Number(x.slice(5))];
 return show(esc(item.name),`<h2>${cash(item.amount)}</h2><p>${day(item.date)} · ${names[item.payer]} pagou</p>${item.people.map(i=>`<div class="row">${av(i)}<span class="grow">${names[i]}</span>${cash(portions(item.amount,item.people)[i])}</div>`).join('')}`,tone)
 }
 switch(x){
 case 'next':return go((screen+1)%4);
 case 'prev':return go((screen+3)%4);
 case 'theme':return toggle();
 case 'reset':return location.reload();
 case 'save':
 if(!cents()||!draft.name.trim()||!draft.date)return notify('Confira valor, descrição e data.');
 ledger.unshift({name:draft.name.trim(),amount:cents(),people:[...draft.people],payer:draft.payer,icon:draft.category,date:draft.date});
 tab=0;go(2);notify('Despesa salva na demonstração.');return;
 case 'payer':return show('Quem pagou?',names.map((n,i)=>`<button class="row item" data-act="who${i}">${av(i)}<span class="grow">${n}</span>${draft.payer===i?svg('Check'):''}</button>`).join(''),tone);
 case 'graph':case 'members':return show(x==='graph'?'Quanto cada um pagou':'Participantes',peoplePaid().map((v,i)=>`<div><div class="row">${av(i)}<b class="grow">${names[i]}</b>${cash(v)}</div><progress class="pb-progress" value="${v}" max="${Math.max(...peoplePaid())}"></progress></div>`).join(''),tone);
 case 'more':return show('Rio com amigos',button('Participantes','members','UsersRound','outline')+button('Gráficos','graph','ChartColumn','outline')+button('Nova despesa','go3','Plus'),tone);
 case 'scan':draft.name='Café na orla';draft.category='Coffee';draft.value='76,40';draw();return notify('Recibo fictício preenchido. Confira os valores.');
 case 'split':return show('Divisão igual','<p>Marque quem participou para recalcular os valores. A prévia demonstra a divisão igual. As demais modalidades ficam para a implementação.</p>'+button('Entendi','close'),tone);
 case 'email':case 'google':return show('Entrada simulada','<p>Nenhum dado pessoal será solicitado. Continue com um perfil fictício.</p>'+button('Ver meus grupos','go1','ArrowRight'),tone);
 default:return show('Prévia do Zerup','<p>Esta ação fica fora das quatro telas em avaliação. Explore a viagem Rio com amigos para testar a Comanda e a inclusão de despesas.</p>'+button('Abrir viagem','go2','ArrowRight'),tone);
 }
})
let narrow=innerWidth<720;
window.addEventListener('resize',()=>{if(narrow!==(innerWidth<720)){narrow=!narrow;draw()}else fit()});
draw();
