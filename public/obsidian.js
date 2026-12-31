// Пространство Obsidian: заметки читаются и пишутся прямо в файлы хранилища (см. ../obsidian.js).
(()=>{
const V=Object.create(null),T=Object.create(null),IMG=new Map(),pending=new Map(),unsaved=new Set();
let COL={},index,chain=Promise.resolve(),loaded=false,loading=null,swapDone=Promise.resolve();
const saved=(()=>{try{return JSON.parse(localStorage.getItem('sb.obs'))||{}}catch{return{}}})();
const O={changed:0,q:'',open:{},dirs:new Set(),off:new Set(),orphans:true,last:'',marks:new Set(saved.marks),az:true,src:false,folder:'',newFolder:false,view:'all',sel:0,zoom:1,px:0,py:0};
const api=async(name,input={})=>(await(await window.claude.use('mcp')).callTool('',name,input)).payload;
const title=p=>p.split('/').pop().replace(/\.md$/,'');
const byTitle=n=>{n=n.split('|')[0].split('#')[0].replace(/\\$/,'').replace(/\.md$/,'').trim().toLowerCase();
  if(!index){index=new Map();for(const p in V){index.set(title(p).toLowerCase(),p);index.set(p.slice(0,-3).toLowerCase(),p)}}
  return index.get(n)};
const tagsOf=p=>{const x=front(p)[0].find(x=>x.k==='tags');return x?items(x):[]};
const links=p=>[...V[p].matchAll(/(?<!!)\[\[([^\]]+)\]\]/g)].map(m=>byTitle(m[1])).filter(q=>q&&q!==p);
const href=(v,a='')=>'#obs/'+v+(a?'/'+encodeURIComponent(a):'');
const here=()=>{const[,v='home',a='']=location.hash.slice(1).split('/');return[v,decodeURIComponent(a)]};
const obs=()=>location.hash.startsWith('#obs');
const keep=()=>localStorage.setItem('sb.obs',JSON.stringify({marks:[...O.marks],last:here()[0]==='note'?here()[1]:saved.last}));
const home=()=>V['Programming/Programming.md']!=null?'Programming/Programming.md':Object.keys(V).sort((a,b)=>a.split('/').length-b.split('/').length)[0]||'';

/* запись: правки копятся полсекунды и уходят по очереди; чужую версию файла не затираем */
const run=f=>chain=chain.then(f).catch(e=>toast(e.message,true));
function touch(p){index=null;unsaved.add(p);clearTimeout(pending.get(p));pending.set(p,setTimeout(()=>write(p),500))}
function write(p){clearTimeout(pending.get(p));pending.delete(p);return run(async()=>{
  const text=V[p];if(text==null||!unsaved.has(p))return;
  try{T[p]=(await api('obs-write',{path:p,text,mtime:T[p]??null})).mtime;if(V[p]===text)unsaved.delete(p)}
  catch(e){
    if(e.code!=='conflict')throw new Error('Не сохранено: '+e.message);
    const copy=p.replace(/\.md$/,` (конфликт ${Date.now()}).md`);await api('obs-create',{path:copy,text});
    unsaved.delete(p);toast('Заметку изменили в другом месте: ваша версия сохранена копией',true);setTimeout(reload);
  }
  api('obs-status').then(r=>{O.changed=r.changed;badge()},()=>{});
})}
const flush=()=>{for(const p of new Set([...pending.keys(),...unsaved]))write(p);return chain};
// пока в открытой заметке печатают, её не подменяем
let stamp=null,typed=0;
addEventListener('input',()=>typed=Date.now(),true);
const typing=()=>!!document.querySelector('dialog[open]')||Date.now()-typed<10000&&!!document.activeElement?.closest?.('#main [contenteditable],#main input,#main textarea');
// diff: что-то изменилось; main: изменилось то, что сейчас на странице
async function load(){
  await flush();const d=await api('obs-load'),seen=new Set(),had=new Set(Object.keys(V));let diff=false,main=false;
  const[view,open]=here(),before=view==='note'?V[open]:null;
  for(const f of d.files){seen.add(f.path);if(unsaved.has(f.path)||T[f.path]===f.mtime)continue;
    if(f.path===open&&before!=null&&typing()){stamp=null;continue}
    diff=true;if(f.path===open&&before!==f.text)main=true;V[f.path]=f.text;T[f.path]=f.mtime}
  for(const p in V)if(!seen.has(p)&&!unsaved.has(p)){diff=true;delete V[p];delete T[p]}
  // открытую заметку переименовали или перенесли: идём за ней, если такой же текст появился ровно в одном новом файле
  if(before!=null&&!seen.has(open)){main=true;const to=d.files.filter(f=>!had.has(f.path)&&f.text===before);
    if(before&&to.length===1){const q=to[0].path;if(O.marks.delete(open))O.marks.add(q);history.replaceState(null,'',href('note',q));lastO=location.hash;reveal(q);keep()}}
  if([...O.dirs].sort().join('\n')!==[...d.dirs].sort().join('\n'))diff=true;
  if(view==='folder'&&diff)main=true;
  O.dirs=new Set(d.dirs);O.changed=d.changed;index=null;loaded=true;
  COL={};for(const g of d.groups){const t=g.query?.match(/^tag:#?(\S+)$/)?.[1];if(t)COL[t]='#'+g.color.rgb.toString(16).padStart(6,'0')}
  return{diff,main};
}
const reload=()=>loading??=load().then(({diff,main})=>{if(!obs())return;if(main)redraw();else if(diff&&document.activeElement?.id!=='o-dir')drawSide();else badge()}).catch(e=>toast(e.message,true)).finally(()=>loading=null);
// правки из Obsidian: раз в 3 секунды сравниваем только времена изменения файлов
async function check(){
  if(!obs()||!loaded||loading||document.hidden||unsaved.size)return;
  const s=(await api('obs-stamp')).stamp;if(s===stamp)return;
  stamp=s;await reload();
}
setInterval(()=>check().catch(()=>{}),3000);
const P2={notion:'M5 4h11l3 3v13H5zM9 17V9l6 8V9',obsidian:'M13 2 6 8 4 15l5 7 8-2 3-7-3-8zM13 2l-2 8 6 10M6 8l5 2-2 12',sync:'M20 11a8 8 0 0 0-14-5L4 8M4 4v4h4M4 13a8 8 0 0 0 14 5l2-2M20 20v-4h-4',
  new:'M12 5H5v14h14v-7M10 14l1-3 8-8 2 2-8 8z',folder:'M3 6h6l2 2h10v11H3zM12 11v5M9.500 13.500h5',sort:'M7 4v15M4 16l3 3 3-3M13 7h8M13 12h6M13 17h4',fold:'M8 4l4 4 4-4M8 20l4-4 4 4',
  graph:'M6 7a2 2 0 1 0 0-.1M18 6a2 2 0 1 0 0-.1M13 18a2 2 0 1 0 0-.1M8 7h8M7 9l5 7M17 8l-3 8',star:'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.200 9.400l6.1-.8z',
  copy:'M9 9h11v11H9zM15 5V4H4v11h1',done:'M5 12l5 5L19 7',
  panel:'M4 5h16v14H4zM15 5v14',code:'M9 8l-4 4 4 4M15 8l4 4-4 4',note:'M6 3h8l4 4v14H6zM14 3v4h4'};
const S_=d=>`<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
let lastN='#home',lastO=saved.last?href('note',saved.last):href('home');
const btn=(o,ic,label,on)=>`<button data-o="${o}" class="${on?'on':''}" title="${label}" aria-label="${label}">${S_(P2[ic])}</button>`;
const switcher=()=>`<div class="env ${obs()?'o':''}" role="group" aria-label="Среда"><i aria-hidden="true"></i><button data-o="space" data-p="n" class="${obs()?'':'on'}" title="Notion (⌥1)" aria-label="Notion">${S_(P2.notion)}</button><button data-o="space" data-p="o" class="${obs()?'on':''}" title="Obsidian (⌥2)" aria-label="Obsidian">${S_(P2.obsidian)}</button></div>`;
const badge=()=>{const b=document.querySelector('.o-sync');if(b)b.outerHTML=syncBtn()};
const syncBtn=()=>{const n=O.changed;return`<button data-o="sync" class="o-sync ${O.busy?'spin':''}" title="${n?'Обновить и отправить в GitHub: '+n:'Обновить из GitHub'}" aria-label="Синхронизировать с GitHub">${S_(P2.sync)}${n?'<i></i>':''}</button>`};
const toast=(t,err)=>{status(t,err);clearTimeout(toast.t);toast.t=setTimeout(()=>status(''),err?8000:2200)};

/* проводник */
function tree(cur){
  if(O.view==='marks')return'<div class="m">Закладки</div>'+([...O.marks].filter(p=>V[p]).map(p=>`<a class="${p===cur?'on':''}" href="${href('note',p)}">${esc(title(p))}</a>`).join('')||'<div class="m">пусто</div>');
  const root={d:{},f:[]},dir=a=>{let n=root;for(const s of a)n=n.d[s]??={d:{},f:[]};return n};
  Object.keys(V).forEach(p=>{const a=p.split('/');a.pop();dir(a).f.push(p)});O.dirs.forEach(p=>dir(p.split('/')));
  const count=n=>n.f.length+Object.values(n.d).reduce((s,x)=>s+count(x),0),by=(a,b)=>(O.az?1:-1)*a.localeCompare(b,'ru');
  const walk=(n,path,depth)=>Object.entries(n.d).sort((a,b)=>by(a[0],b[0])).map(([name,x])=>{const k=path?path+'/'+name:name;return`<button class="o-fold ${k===O.folder?'sel':''}" data-o="fold" data-p="${esc(k)}"><em class="${O.open[k]?'open':''}">›</em><span>${esc(name)}</span><small>${count(x)}</small></button>`+(O.open[k]?`<div class="o-kids">${walk(x,k,depth+1)}</div>`:'')}).join('')
    +n.f.sort((a,b)=>by(title(a),title(b))).map(p=>`<a title="${esc(title(p))}" class="${p===cur?'on':''}" href="${href('note',p)}">${esc(title(p))}</a>`).join('');
  return(O.newFolder?`<input id="o-dir" placeholder="Название папки в «${esc(O.folder.split('/').pop())}»">`:'')+walk(root,'',0);
}
let swapping=false;
function drawSide(){
  if(swapping)return; // до снимка перехода панель не трогаем, её нарисует paint
  const nav=document.getElementById('nav'),[v,a]=here(),scroll=nav.querySelector('.o-tree')?.scrollTop;
  nav.dataset.space='o';
  nav.innerHTML=`<div class="top"><a href="${href('note',home())}" class="homeic" title="Главная заметка" aria-label="Главная заметка">${I('home')}</a>${switcher()}${syncBtn()}</div>
   <button class="o-search" data-o="search">Поиск<kbd>⌘K</kbd></button>
   <div class="o-head">${btn('new','new','Новая заметка (N)')}${btn('newdir','folder','Новая папка')}${btn('sort','sort','Сортировка: '+(O.az?'А→Я':'Я→А'))}${btn('collapse','fold','Свернуть все')}<span class="grow"></span>${btn('marks','star','Закладки',O.view==='marks')}${btn('graph','graph','Граф (G)',v==='graph')}</div>
   <div class="o-tree">${tree(v==='note'?a:'')}</div>`;
  const t=nav.querySelector('.o-tree'),on=t.querySelector('a.on');
  if(scroll!=null)t.scrollTop=scroll;else if(on)t.scrollTop=on.offsetTop-t.clientHeight/2;
  document.getElementById('o-dir')?.focus();
}

/* заметка: страница как в Notion, блоки редактирует тот же редактор */
/* разбор Markdown */
const unq=s=>s.trim().replace(/^(["'])([\s\S]*)\1$/,'$2');
// свойства хранятся вместе с исходными строками: то, что не меняли, записывается байт в байт
function front(p){
  const text=V[p]??'',m=text.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/),props=[];
  if(m)for(const l of (m[1]??'').split('\n')){const k=l.match(/^([^\s#-][^:]*):(.*)$/);
    if(k)props.push({k:k[1],v:k[2].trim(),lines:[l]});else if(props.length)props.at(-1).lines.push(l);else props.push({k:null,v:'',lines:[l]})}
  return[props,m?text.slice(m[0].length):text];
}
const pack=(props,body)=>(props.length?`---\n${props.flatMap(x=>x.lines).join('\n')}\n---\n`:'')+body;
const isList=x=>x.lines.length>1&&!x.v||x.v.startsWith('[')&&!x.v.startsWith('[[');
const items=x=>(!isList(x)?[x.v]:x.v?x.v.slice(1,-1).split(','):x.lines.slice(1).map(l=>l.replace(/^\s*-\s*/,''))).map(unq).filter(Boolean);
function setList(x,a){x.lines=x.lines.length>1&&a.length?[x.k+':',...a.map(t=>'  - '+t)]:[`${x.k}: [${a.join(', ')}]`];x.v=x.lines.length>1?'':`[${a.join(', ')}]`}
function setValue(x,v){v=/^["']/.test(x.v)||/^[\[\]{}"'#&*!|>%@`-]|: | #/.test(v)?JSON.stringify(v):v;x.v=v;x.lines=[`${x.k}: ${v}`]}
const outside=(t,f)=>t.split(/(^[\t> ]*```[\s\S]*?^[\t> ]*```[ \t]*$)/m).map((s,i)=>i%2?s:f(s)).join('');
const enc=s=>encodeURIComponent(s).replace(/[()!*'~_]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const wiki=t=>outside(t,s=>s.replace(/(?<!!)\[\[([^\]|\n]+)(\|[^\]\n]*)?\]\]/g,(_,n,a)=>`[${a?a.slice(1):n}](https://wiki/${enc(n)})`));
const toBlocksMd=t=>wiki(t).replace(/^> ?\[!([^\]\n]+)\] ?(.*)(?:\n|$)((?:>.*(?:\n|$))*)/gm,(_,type,h,b)=>`<callout icon="${type}" color="blue_bg">\n\t**${h.trim()||type}**\n${b?b.replace(/\n$/,'').split('\n').map(l=>'\t'+l.replace(/^> ?/,'')).join('\n')+'\n':''}</callout>\n`);
const fromBlocksMd=t=>outside(t,s=>s.replace(/\[((?:[^\[\]]|\\[\[\]])*)\]\(https:\/\/wiki\/([^)]*)\)/g,(_,a,n)=>{n=decodeURIComponent(n);a=a.replace(/\\(?=[^\n])/g,'');return a&&a!==n?`[[${n}|${a}]]`:`[[${n}]]`}).replace(/\\([\\`*_~\[\]{}<>^|$#().+\-!=])/g,'$1'))
  .replace(/<callout icon="([^"]*)"[^>]*>\n([\s\S]*?)\n<\/callout>/g,(_,type,b)=>{const[h,...r]=b.split('\n').map(l=>l.replace(/^\t/,'')),name=h.replace(/\*\*/g,'');return[`> [!${type}] ${name===type?'':name}`.trim(),...r.map(l=>l?'> '+l:'>')].join('\n')});
// в файл уходят только изменённые строки; остальные берутся из оригинала
function merge(base,real,next){
  const a=base.split('\n'),r=real.split('\n'),b=next.split('\n');let p=0,s=0;
  while(p<a.length&&p<b.length&&a[p]===b[p])p++;
  while(s<a.length-p&&s<b.length-p&&a[a.length-1-s]===b[b.length-1-s])s++;
  return[...r.slice(0,p),...b.slice(p,b.length-s),...r.slice(r.length-s)].join('\n');
}
// чётные куски это текст, нечётные: вставки картинок ![[…]]
const embedParts=t=>t.split(/(!\\?\[\\?\[[^\]|\n]+?\.(?:png|jpe?g|gif|webp|svg)(?:\\?\|[^\]\n]*?)?\\?\]\\?\])/i);
/* конец разбора */
/* блоки кода: подсветка, язык, копирование, правка на месте */
const KW={javascript:'class|constructor|super|extends|const|let|var|return|function|if|else|for|while|new|this|import|export|from|async|await|try|catch|throw|typeof',bash:'if|then|else|fi|for|do|done|echo|cd|sudo|export|node|npm|git|docker',sql:'SELECT|FROM|WHERE|JOIN|ON|GROUP|ORDER|BY|LIMIT|INSERT|UPDATE|DELETE|CREATE|TABLE|AND|OR|AS',yaml:'true|false|null'};
function hl(code,lang){
  const kw=KW[lang]||KW[{js:'javascript',ts:'javascript',jsx:'javascript',typescript:'javascript'}[lang]];if(!kw)return esc(code);
  const com=lang==='sql'?'--.*':lang==='bash'||lang==='yaml'?'#.*':'\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/';
  const re=new RegExp(`(${com})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(\\d+)\\b|\\b(${kw})\\b`,'g');
  let out='',at=0;for(const m of code.matchAll(re)){out+=esc(code.slice(at,m.index))+`<span class="h${m[1]?'c':m[2]?'s':m[3]?'n':'k'}">${esc(m[0])}</span>`;at=m.index+m[0].length}
  return out+esc(code.slice(at));
}
const codeParts=src=>{const l=src.split('\n'),pad=l[0].match(/^\s*/)[0];return{pad,head:l[0].trim(),lang:l[0].trim().slice(3).trim(),body:l.slice(1,-1).map(x=>x.startsWith(pad)?x.slice(pad.length):x).join('\n')}};
const kanban=p=>`<div class="o-kan">${front(p)[1].split(/^## /m).slice(1).map((c,i)=>{const[h,...l]=c.trim().split('\n');return`<div class="col" data-col="${i}"><h4>${esc(h)}</h4>${l.filter(x=>x.startsWith('- ')).map((x,j)=>`<div class="card" draggable="true" data-col="${i}" data-n="${j}">${inl(x.replace(/^- (\[.\] )?/,''))}</div>`).join('')}</div>`}).join('')}</div>`;
// переносит одну строку карточки, остальное в файле не трогает
function moveCard(p,from,n,to){
  const[props,body]=front(p),l=body.split('\n'),heads=l.flatMap((x,i)=>x.startsWith('## ')?[i]:[]);
  const cards=c=>l.flatMap((x,i)=>i>heads[c]&&i<(heads[c+1]??l.length)&&x.startsWith('- ')?[i]:[]);
  const at=cards(from)[n];if(at==null||from===to)return;
  const after=cards(to).at(-1)??heads[to],[card]=l.splice(at,1);
  l.splice(after+(at<after?0:1),0,card.replace(/\[.\]/,to===heads.length-1?'[x]':'[ ]'));
  V[p]=pack(props,l.join('\n'));touch(p);noteView(p);
}
const inl=s=>esc(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g,(_,t,a)=>`<a class="wl${byTitle(t)?'':' no'}" href="${href('note',byTitle(t)||(O.folder?O.folder+'/':'')+t+'.md')}">${a||t}</a>`);
const propRow=(x,i)=>x.k==null||x.k==='kanban-plugin'?'':`<dt>${esc(x.k)}</dt><dd>${x.k==='tags'?items(x).map(t=>`<span class="tag"><button data-o="tag" data-p="${esc(t)}">${esc(t)}</button><button data-o="untag" data-p="${esc(t)}" aria-label="Убрать тег">×</button></span>`).join('')+'<input data-k="+tag" placeholder="+ тег">'
  :isList(x)?items(x).map(inl).join(', '):unq(x.v).startsWith('[[')?inl(unq(x.v)):`<input data-i="${i}" data-k="prop" value="${esc(unq(x.v))}" placeholder="пусто">`}</dd>`;
function dataview(q){
  const m=q.replace(/\s+/g,' ').trim().match(/^TABLE (?!WITHOUT)(.+?)(?: FROM ("[^"]*"|#[^\s]+))?(?: SORT .*)?$/i);
  if(!m||/\b(WHERE|GROUP|FLATTEN|LIMIT)\b/i.test(q))return null;
  const cols=m[1].split(',').map(c=>c.trim()),from=m[2];
  const rows=Object.keys(V).filter(p=>!from||(from[0]==='#'?tagsOf(p).includes(from.slice(1)):p.startsWith(unq(from)+'/'))).sort().slice(0,50);
  return`<table class="o-dv"><tr><th>Заметка</th>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr>${rows.map(p=>{const f=front(p)[0];return`<tr><td><a href="${href('note',p)}">${esc(title(p))}</a></td>${cols.map(c=>{const x=f.find(x=>x.k===c);return`<td>${x?items(x).map(inl).join(', '):''}</td>`}).join('')}</tr>`}).join('')}</table>`;
}
function picture(x,name){
  const show=url=>{x.querySelector('.o-pic').innerHTML=`<img class="o-img" src="${url}" alt="${esc(name)}">`};
  if(IMG.has(name))return show(IMG.get(name));
  fetchImage(name).then(show,()=>{x.querySelector('.o-pic').textContent=`Нет вложения: ${name}`});
}
// blob-ссылка вместо data:-строки на мегабайты: страница с картинками рисуется без заминки
const fetchImage=async name=>{const url=URL.createObjectURL(await(await fetch((await api('obs-image',{name})).url)).blob());IMG.set(name,url);return url};
// хранилище и картинки последней заметки читаются заранее, чтобы первое переключение не ждало диска
const fetchVault=()=>loading??=load().finally(()=>loading=null);
setTimeout(()=>{if(obs()||loaded)return;fetchVault().then(()=>embedParts(V[saved.last]||'').forEach((part,i)=>{
  if(i%2){const name=part.replace(/^!\\?\[\\?\[|\\?\]\\?\]$/g,'').split(/\\?\|/)[0];if(!IMG.has(name))fetchImage(name).catch(()=>{})}})).catch(()=>{})},500);
// картинка в строке: неделимая вставка, которая сохраняется своим исходным текстом (data-src)
function embeds(el){
  const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),texts=[];
  while(walk.nextNode())if(!walk.currentNode.parentElement.closest('code,.o-emb'))texts.push(walk.currentNode);
  for(const node of texts){
    const parts=embedParts(node.data);if(parts.length<2)continue;
    const made=parts.map((part,i)=>{
      if(!(i%2))return document.createTextNode(part);
      const x=document.createElement('span');x.className='o-emb';x.contentEditable='false';x.dataset.src=part;
      // скрытый исходник оставляет картинку «текстом» для редактора: пустой такая строка не считается
      x.innerHTML=`<span hidden>${esc(part)}</span><span class="o-pic"></span>`;
      picture(x,part.replace(/^!\\?\[\\?\[|\\?\]\\?\]$/g,'').split(/\\?\|/)[0]);return x});
    node.replaceWith(...made.filter(n=>n.textContent||n.nodeType===1));
  }
}
const crumbs=parts=>[`<a href="${href('folder')}">Хранилище</a>`,...parts.map((n,i)=>`<a href="${href('folder',parts.slice(0,i+1).join('/'))}">${esc(n)}</a>`)].join(' / ');
function folderView(a){
  const main=document.getElementById('main');cancelAnimationFrame(raf);
  const parts=a?a.split('/'):[],pre=a?a+'/':'',under=Object.keys(V).filter(p=>p.startsWith(pre)),by=(x,y)=>x.localeCompare(y,'ru',{numeric:true});
  const subs=[...new Set([...under,...[...O.dirs].filter(d=>d.startsWith(pre)).map(d=>d+'/')].map(p=>p.slice(pre.length).split('/')).filter(s=>s.length>1).map(s=>s[0]))].sort(by);
  const notes=under.filter(p=>!p.slice(pre.length).includes('/')).sort((x,y)=>by(title(x),title(y)));
  main.innerHTML=`<section class="o-page">
   <div class="o-top"><button class="o-nav" data-o="back" title="Назад" aria-label="Назад">←</button><button class="o-nav" data-o="fwd" title="Вперёд" aria-label="Вперёд">→</button><span class="m">${crumbs(parts.slice(0,-1))}</span></div>
   <h1>${S_(P2.folder.split('M12 ')[0])}<span>${esc(parts.at(-1)||'Хранилище')}</span></h1>
   ${subs.length?`<h4>Темы · ${subs.length}</h4><div class="o-topics">${subs.map(n=>`<a class="card" href="${href('folder',pre+n)}"><b>${esc(n)}</b><small>заметок: ${under.filter(p=>p.startsWith(pre+n+'/')).length}</small></a>`).join('')}</div>`:''}
   ${notes.length?`<h4>Заметки · ${notes.length}</h4><div class="o-list">${notes.map(p=>`<a href="${href('note',p)}">${S_(P2.note)}<span>${esc(title(p))}</span><small>${tagsOf(p).slice(0,3).map(t=>'#'+esc(t)).join(' ')}</small></a>`).join('')}</div>`:''}
   ${subs.length||notes.length?'':'<div class="m">В этой папке пусто.</div>'}
  </section>`;
}
function noteView(p){
  const main=document.getElementById('main');cancelAnimationFrame(raf);
  if(V[p]==null){main.innerHTML=`<div class="o-page"><h1>${esc(title(p))}</h1><div class="note">Такой заметки ещё нет.</div><div class="acts"><button class="pri" data-o="create" data-p="${esc(p)}">Создать</button></div></div>`;return}
  const[props,full]=front(p),board=props.some(x=>x.k==='kanban-plugin');
  const m1=full.match(/^\s*# (.*)\n?/),h1=m1&&m1[1].trim()===title(p)?m1[0]:'';
  const rest=full.slice(h1.length),lead=rest.match(/^\n*/)[0],real=rest.slice(lead.length).replace(/\n+$/,''),end=rest.slice(lead.length+real.length)||'\n';
  const blocks=parse(toBlocksMd(real));if(!blocks.length)blocks.push(blank()[0]);else addTail(blocks);
  const ser=()=>fromBlocksMd(blocks.filter(b=>!(b.virtual&&!b.dirty)).map(srcOf).join('\n').replace(/<empty-block\/>/g,'')).replace(/\n+$/,'');
  const base=ser(),safe=base.split('\n').length===real.split('\n').length,source=O.src||!safe&&!board;
  const back=Object.keys(V).filter(q=>links(q).includes(p)).sort();
  main.innerHTML=`<section class="o-page">
   <div class="o-top"><button class="o-nav" data-o="back" title="Назад" aria-label="Назад">←</button><button class="o-nav" data-o="fwd" title="Вперёд" aria-label="Вперёд">→</button><span class="m">${crumbs(p.split('/').slice(0,-1))} / ${esc(title(p))}</span><span class="grow"></span>${btn('star','star','В закладки',O.marks.has(p))}${btn('src','code','Показать .md',source)}</div>
   <h1>${S_(P2.note)}<span id="o-title" contenteditable="true" spellcheck="false">${esc(title(p))}</span></h1>
   <dl class="o-props">${props.map(propRow).join('')}<dt><button data-o="addprop">+ Свойство</button></dt><dd></dd></dl>
   ${source&&!O.src?'<div class="m">Эта заметка редактируется как .md, чтобы не исказить разметку.</div>':''}
   ${source?`<textarea id="src">${esc(V[p])}</textarea>`:board?kanban(p):'<div class="page" id="o-ed" data-obs="1"></div>'}
   ${back.length?`<div class="o-backs"><h4>Ссылаются сюда · ${back.length}</h4>${back.slice(0,12).map(q=>`<a class="o-back" href="${href('note',q)}">${esc(title(q))}</a>`).join('')}${back.length>12?`<span class="m">и ещё ${back.length-12}</span>`:''}</div>`:''}
  </section>`;
  const host=document.getElementById('o-ed');
  if(host){
    const save=()=>{if(V[p]==null)return;const body=merge(base,real,ser());V[p]=pack(front(p)[0],h1+lead+body+end);touch(p)};
    const toc=()=>{const x=host.querySelector('.o-tocbox');if(!x)return;const hs=blocks.map((b,i)=>[b,i]).filter(([b])=>!b.raw&&b.pre.startsWith('#')&&b.text),min=Math.min(...hs.map(([b])=>b.pre.length));
      x.innerHTML=hs.length?'<b>Оглавление</b>'+hs.map(([b,i])=>`<button style="padding-left:${(b.pre.length-min)*18}px" data-o="toc" data-p="${i}">${esc(plain(b.text).replace(/\*\*/g,''))}</button>`).join(''):''};
    const rich=()=>{host.querySelectorAll('.blk.r').forEach(x=>{const b=blocks[+x.dataset.i],t=x.querySelector('.tx0');if(b?.raw!=='code')return;const c=codeParts(b.src);x.style.marginLeft=c.pad.length*22+'px';
        if(c.lang==='table-of-contents'){t.innerHTML='<div class="o-tocbox"></div>';return}
        const dv=c.lang==='dataview'&&dataview(c.body);if(dv){t.innerHTML=dv;return}
        t.innerHTML=`<div class="o-code"><div><span>${esc(c.lang||'код')}</span><button data-o="copy" title="Копировать" aria-label="Копировать">${S_(P2.copy)}</button></div><pre><code contenteditable="plaintext-only" spellcheck="false">${hl(c.body,c.lang)}</code></pre></div>`;
        const k=t.querySelector('code');
        k.oninput=()=>{b.src=[c.pad+c.head,...k.innerText.replace(/\n$/,'').split('\n').map(l=>c.pad+l),c.pad+'```'].join('\n');save()};
        k.onblur=()=>k.innerHTML=hl(k.innerText.replace(/\n$/,''),c.lang);
        ['keydown','paste','input'].forEach(n=>k.addEventListener(n,e=>e.stopPropagation()));
        k.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();document.execCommand('insertText',false,'\t')}})});
      host.querySelectorAll('.tx,.cell').forEach(embeds);toc()};
    editor(host,blocks,false,()=>{save();rich()});
    rich();
  }
  const s=document.getElementById('src');if(s)s.oninput=()=>{V[p]=s.value;touch(p)};
}
/* граф: простая силовая раскладка на canvas */
const pos=new Map();let raf=0;
function graphData(local){
  let ids=Object.keys(V);const E=[];ids.forEach(p=>links(p).forEach(q=>E.push([p,q])));
  if(local){const near=new Set([local]);E.forEach(([a,b])=>{if(a===local)near.add(b);if(b===local)near.add(a)});ids=[...near]}
  const deg={};E.forEach(([a,b])=>{deg[a]=(deg[a]||0)+1;deg[b]=(deg[b]||0)+1});
  const shown=ids.filter(p=>{const t=tagsOf(p);return local||((O.orphans||deg[p])&&!t.some(x=>O.off.has(x)))});
  const N=shown.map((p,i)=>{const t=tagsOf(p),a=i*2.39996,r=(local?14:26)*Math.sqrt(i+1),old=!local&&pos.get(p);
    return{p,x:old?old.x:Math.cos(a)*r,y:old?old.y:Math.sin(a)*r,vx:0,vy:0,d:deg[p]||0,c:COL[t.includes('карта')&&COL['карта']?'карта':t.find(x=>COL[x])]||'#777'}});
  const at=new Map(N.map(n=>[n.p,n]));
  return{N,E:E.map(([a,b])=>[at.get(a),at.get(b)]).filter(([a,b])=>a&&b)};
}
function startGraph(cv,local){
  cancelAnimationFrame(raf);
  const{N,E}=graphData(local),g=cv.getContext('2d'),dpr=devicePixelRatio||1;
  const view=local?{z:1,x:0,y:0}:{get z(){return O.zoom},set z(v){O.zoom=v},get x(){return O.px},set x(v){O.px=v},get y(){return O.py},set y(v){O.py=v}};
  let alpha=1,drag=null,hover=null,down=null;
  const W=()=>cv.clientWidth,H=()=>cv.clientHeight;
  const toWorld=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left-W()/2-view.x)/view.z,(e.clientY-r.top-H()/2-view.y)/view.z]};
  const pick=e=>{const[x,y]=toWorld(e);let best=null,bd=(10/view.z)**2;for(const n of N){const d=(n.x-x)**2+(n.y-y)**2;if(d<bd){bd=d;best=n}}return best};
  function tick(){
    for(let i=0;i<N.length;i++){const a=N[i];for(let j=i+1;j<N.length;j++){const b=N[j];let dx=a.x-b.x,dy=a.y-b.y,d=dx*dx+dy*dy||1;if(d>90000)continue;const f=(local?520:1100)*alpha/d;dx*=f/Math.sqrt(d)*4;dy*=f/Math.sqrt(d)*4;a.vx+=dx;a.vy+=dy;b.vx-=dx;b.vy-=dy}}
    for(const[a,b]of E){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,len=local?70:80,f=(d-len)/d*.06*alpha/Math.max(1,Math.min(a.d,b.d));a.vx+=dx*f;a.vy+=dy*f;b.vx-=dx*f;b.vy-=dy*f}
    for(const n of N){n.vx-=n.x*(local?.012:.006)*alpha;n.vy-=n.y*(local?.012:.006)*alpha;n.vx*=.6;n.vy*=.6;if(n!==drag){n.x+=Math.max(-12,Math.min(12,n.vx));n.y+=Math.max(-12,Math.min(12,n.vy))}if(!local)pos.set(n.p,n)}
    alpha=Math.max(drag?.3:0,alpha*.985);
  }
  function paint(){
    if(cv.width!==W()*dpr||cv.height!==H()*dpr){cv.width=W()*dpr;cv.height=H()*dpr}
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W(),H());g.translate(W()/2+view.x,H()/2+view.y);g.scale(view.z,view.z);
    const q=!local&&O.q?O.q.toLowerCase():'',near=new Set();if(hover){near.add(hover);E.forEach(([a,b])=>{if(a===hover)near.add(b);if(b===hover)near.add(a)})}
    const lit=n=>hover?near.has(n):q?(q[0]==='#'?tagsOf(n.p).includes(q.slice(1)):title(n.p).toLowerCase().includes(q)):true;
    g.lineWidth=1/view.z;
    for(const[a,b]of E){g.strokeStyle=hover&&(a===hover||b===hover)?'#cb7b37':hover||q?'#ffffff0d':'#ffffff26';g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()}
    for(const n of N){g.globalAlpha=lit(n)?1:.15;g.fillStyle=n.c;g.beginPath();g.arc(n.x,n.y,3+Math.sqrt(n.d)*1.1,0,7);g.fill();if(local&&n.p===local){g.strokeStyle='#cb7b37';g.lineWidth=2.5;g.stroke()}
      if(hover?near.has(n):(n.d>=10&&lit(n))||(local&&N.length<14)||view.z>1.6){g.fillStyle='#ececec';g.font=`${11/view.z}px -apple-system,sans-serif`;g.textAlign='center';g.fillText(title(n.p),n.x,n.y+(14+Math.sqrt(n.d))/Math.max(view.z,.8))}}
    g.globalAlpha=1;
  }
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);const n=pick(e);down={n,x:e.clientX,y:e.clientY,ox:view.x,oy:view.y,moved:false};drag=n};
  cv.onpointermove=e=>{if(down){if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)down.moved=true;if(drag){[drag.x,drag.y]=toWorld(e);alpha=Math.max(alpha,.3)}else{view.x=down.ox+e.clientX-down.x;view.y=down.oy+e.clientY-down.y}}else{hover=pick(e);cv.style.cursor=hover?'pointer':'grab'}};
  cv.onpointerup=()=>{const d=down;down=drag=null;if(d?.n&&!d.moved)location.hash=href('note',d.n.p)};
  cv.onpointerleave=()=>hover=null;
  if(!local)cv.onwheel=e=>{e.preventDefault();const[x,y]=toWorld(e),z=Math.max(.15,Math.min(4,view.z*Math.exp(-e.deltaY*.0015)));view.x+=x*(view.z-z);view.y+=y*(view.z-z);view.z=z};
  if(local||!pos.size)for(let i=0;i<60;i++)tick();
  (function loop(){if(!cv.isConnected)return;if(alpha>.02)tick();paint();raf=requestAnimationFrame(loop)})();
}
const legend=()=>Object.entries(COL).map(([t,c])=>`<button data-o="group" data-p="${t}" class="${O.off.has(t)?'off':''}"><i style="background:${c}"></i>${t}</button>`).join('')+`<button data-o="orphans" class="${O.orphans?'':'off'}">без связей</button>`;
function graphView(){
  document.getElementById('main').innerHTML=`<div class="o-graph"><canvas id="g"></canvas><div class="o-legend">${legend()}</div><div class="o-hint">Колесо: масштаб. Перетаскивание: сдвиг и узлы. Клик: открыть заметку.</div></div>`;
  startGraph(document.getElementById('g'));
}

/* поиск в духе Omnisearch */
const find_=document.createElement('dialog');find_.className='o-find';document.body.append(find_);
const hits=q=>{q=q.toLowerCase();if(!q)return[...O.marks].filter(p=>V[p]!=null);const tag=q[0]==='#';return Object.keys(V).filter(p=>tag?tagsOf(p).includes(q.slice(1)):(title(p)+V[p]).toLowerCase().includes(q)).sort((a,b)=>title(b).toLowerCase().includes(q)-title(a).toLowerCase().includes(q)).slice(0,12)};
function results(){
  const q=find_.querySelector('input').value,a=hits(q);
  find_.querySelector('div').innerHTML=a.map((p,i)=>{const t=front(p)[1],k=q&&q[0]!=='#'?t.toLowerCase().indexOf(q.toLowerCase()):-1;return`<a class="${i===O.sel?'on':''}" href="${href('note',p)}"><b>${esc(title(p))}</b><small>${esc(p.split('/').slice(0,-1).join(' / '))}${k>=0?' · …'+esc(t.slice(Math.max(0,k-20),k+50).replace(/\n/g,' '))+'…':''}</small></a>`}).join('')||'<div class="m">Ничего не найдено</div>';
}
function search(q=''){find_.innerHTML=`<input placeholder="Название, текст или #тег" value="${esc(q)}"><div></div>`;O.sel=0;if(!find_.open)find_.showModal();find_.querySelector('input').focus();results()}
find_.addEventListener('input',()=>{O.sel=0;results()});
find_.addEventListener('click',e=>{if(e.target===find_||e.target.closest('a'))find_.close()});
find_.addEventListener('keydown',e=>{const a=find_.querySelectorAll('a');
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();O.sel=(O.sel+(e.key==='ArrowDown'?1:a.length-1))%(a.length||1);results()}
  if(e.key==='Enter'){e.preventDefault();if(a[O.sel]){location.hash=a[O.sel].getAttribute('href');find_.close()}}});

function drawObs(force){
  const key=location.hash;
  if(!force&&O.last===key&&document.querySelector('.o-graph,.o-page'))return;
  O.last=key;const[v,a]=here(),main=document.getElementById('main');
  if(!loaded){
    drawSide();main.innerHTML='<div class="m">Загружаю хранилище…</div>';
    // готовую страницу рисуем после перехода: иначе она обрывает анимацию на середине
    fetchVault().then(()=>swapDone).then(()=>{if(here()[0]==='note')reveal(here()[1]);if(obs())drawObs(true)},e=>{O.last='';main.innerHTML=`<div class="note">${esc(e.message)}</div>`});
    return;
  }
  if(v==='home'){const p=V[saved.last]!=null?saved.last:home();if(p){reveal(p);return location.replace(href('note',p))}}
  if(v==='folder'){O.folder=a;if(a)reveal(a+'/x')}
  drawSide();v==='graph'?graphView():v==='folder'?folderView(a):noteView(a);
}
const redraw=()=>drawObs(true);
const notionDraw=draw;
function paint(){
  const nav=document.getElementById('nav');
  if(obs()){const entering=nav.dataset.space!=='o';if(here()[0]!=='home')lastO=location.hash;drawObs();if(entering&&loaded)swapDone.then(()=>{if(obs())reload()});return}
  lastN=location.hash||'#home';cancelAnimationFrame(raf);O.last='';
  if(nav.dataset.space==='o'){nav.innerHTML='';delete nav.dataset.space;document.getElementById('main').dataset.view=''}
  notionDraw();
  if(!nav.querySelector('.env'))nav.querySelector('.top a').insertAdjacentHTML('afterend',switcher());
};
// смена пространства: рамка боковой панели стоит на месте, содержимое меняется с короткой анимацией
let swapId=0;
draw=function(){
  const nav=document.getElementById('nav'),to=obs(),root=document.documentElement;
  if(swapping)return;
  if(!nav.firstChild||(nav.dataset.space==='o')===to||matchMedia('(prefers-reduced-motion: reduce)').matches)return paint();
  const dir=to?1:-1,parts=()=>[...nav.children].filter(e=>!e.matches('.top,.pill'));
  if(!document.startViewTransition){paint();[document.getElementById('main'),...parts()].forEach(e=>e.animate([{opacity:0,transform:`translateX(${dir*14}px)`},{opacity:1,transform:'none'}],220));return}
  const name=n=>parts().forEach((e,i)=>{e.style.viewTransitionName=n?n+i:'';e.style.viewTransitionClass=n?'side':''}),id=++swapId;
  swapping=true;root.style.setProperty('--dir',dir);root.style.setProperty('--seen',scrollY+innerHeight+'px');root.classList.add('swap');name('old');
  const t=document.startViewTransition(()=>{swapping=false;paint();name('new')});
  t.ready.catch(()=>{});
  swapDone=t.finished.catch(()=>{});
  t.finished.finally(()=>{if(id===swapId){root.classList.remove('swap');name('')}});
};
const go=k=>{if((k==='o')!==obs())location.hash=k==='o'?lastO:lastN};
function reveal(p){const a=p.split('/');a.pop();a.reduce((k,s)=>{const n=k?k+'/'+s:s;O.open[n]=true;return n},'');O.folder=a.join('/')}
async function create(p,fill=''){
  try{T[p]=(await api('obs-create',{path:p,text:fill})).mtime}catch(e){return toast(e.message,true)}
  V[p]=fill;index=null;O.changed++;reveal(p);O.src=false;O.view='all';location.hash=href('note',p);drawObs(true);
  const t=document.getElementById('o-title');t?.focus();if(t)getSelection().selectAllChildren(t)}
function newNote(){
  const list=['',...Object.keys(V).filter(p=>p.startsWith('Шаблоны/')).sort()],dir=O.folder==='Шаблоны'?'':O.folder;let sel=0;
  const d=document.createElement('dialog');d.className='o-find o-pick';document.body.append(d);
  const paint=()=>{d.innerHTML=`<div class="m">Новая заметка${dir?` в «${esc(dir)}»`:''}. Выберите шаблон:</div>`+list.map((p,i)=>`<button data-i="${i}" class="${i===sel?'on':''}">${S_(P2.note)}<span>${p?esc(title(p).replace(/ Template$/,'')):'Пустая заметка'}</span></button>`).join('');d.querySelector('.on').focus()};
  const pick=i=>{d.close();d.remove();const at=dir?dir+'/':'';let q=at+'Без названия.md',n=1;while(V[q]!=null)q=`${at}Без названия ${++n}.md`;
    const now=new Date(),today=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
    create(q,list[i]?V[list[i]].replace(/\{\{date(:YYYY-MM-DD)?\}\}/g,today).replace(/\{\{title\}\}/g,title(q)):`---\ntags: []\ncreated: ${today}\n---\n`)};
  d.onclick=e=>{const b=e.target.closest('[data-i]');if(b)pick(+b.dataset.i);else if(e.target===d){d.close();d.remove()}};
  d.oncancel=()=>d.remove();
  d.onkeydown=e=>{e.stopPropagation();if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();sel=(sel+(e.key==='ArrowDown'?1:list.length-1))%list.length;paint()}if(e.key==='Enter'){e.preventDefault();pick(sel)}};
  d.showModal();paint();
}
// в GitHub уходит всё незакоммиченное в хранилище, не только правки из приложения: сначала показываем, сколько
function confirmSync(){
  if(!O.changed){document.querySelector('.o-sync')?.click();return}
  const d=document.createElement('dialog');d.className='o-find o-pick';document.body.append(d);
  d.innerHTML=`<div class="m">Незакоммиченных файлов в хранилище: ${O.changed}. Они все будут отправлены в GitHub, включая удаления и правки, сделанные вне приложения.</div><div class="acts"><button data-no autofocus>Отмена</button><button class="pri" data-yes>Отправить</button></div>`;
  d.onclose=()=>d.remove();d.onkeydown=e=>e.stopPropagation();
  d.onclick=e=>{if(e.target.closest('[data-yes]')){d.close();const b=document.querySelector('.o-sync');if(b){b.dataset.ok='1';b.click()}}else if(e.target===d||e.target.closest('[data-no]'))d.close()};
  d.showModal();
}
async function rename(p,name){
  name=name.replace(/[\\\/\[\]|#^:\n]/g,' ').replace(/^\.+/,'').trim();const q=p.replace(/[^\/]+$/,name+'.md'),old=title(p);if(!name||q===p)return;
  if(V[q]!=null)return toast('Такая заметка уже есть',true);
  await flush();if(unsaved.has(p))return;
  try{T[q]=(await api('obs-rename',{from:p,to:q})).mtime}catch(e){return toast(e.message,true)}
  const unique=!Object.keys(V).some(k=>k!==p&&title(k)===old);
  V[q]=V[p].replace(new RegExp(`^# ${old.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`,'m'),()=>'# '+name);if(V[q]!==V[p])touch(q);delete V[p];delete T[p];index=null;
  if(unique)for(const k in V){const t=V[k].replace(/\[\[([^\]|#\n]+)/g,(m,n)=>n===old?'[['+name:m);if(t!==V[k]){V[k]=t;touch(k)}}
  if(O.marks.delete(p))O.marks.add(q);
  if(here()[1]===p){lastO=href('note',q);history.replaceState(null,'',lastO);keep();drawObs(true)}
}
addEventListener('click',e=>{
  const w=e.target.closest('a[href^="https://wiki/"]');
  if(w){e.preventDefault();e.stopPropagation();const n=decodeURIComponent(w.getAttribute('href').split('/wiki/')[1]);location.hash=href('note',byTitle(n)||(O.folder?O.folder+'/':'')+n.split('#')[0]+'.md');return}
  const out=e.target.closest('#o-ed a[href^="http"]');if(out){e.preventDefault();window.open(out.href,'_blank');return}
  const x=e.target.closest('[data-o]');if(!x)return;e.stopPropagation();const{o,p}=x.dataset,cur=here()[1];
  if(o==='space')return go(p);
  if(o==='new')return newNote();
  if(o==='create')return create(p);
  if(o==='search')return search();
  if(o==='tag')return search('#'+p);
  if(o==='graph')return location.hash=href('graph');
  if(o==='back')return history.back();
  if(o==='fwd')return history.forward();
  if(o==='toc')return document.querySelector(`#o-ed .blk[data-i="${p}"]`)?.scrollIntoView({behavior:'smooth',block:'start'});
  if(o==='copy'){const t=document.createElement('textarea');t.value=x.closest('.o-code').querySelector('code').innerText.replace(/\n$/,'');document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)return toast('Не удалось скопировать',true);x.innerHTML=S_(P2.done);x.title='Скопировано';setTimeout(()=>{x.innerHTML=S_(P2.copy);x.title='Копировать'},1200);return}
  if(o==='sync'){if(O.busy)return;
    if(O.changed&&!x.dataset.ok)return void flush().then(()=>api('obs-status')).then(r=>{O.changed=r.changed;badge();confirmSync()},e=>toast(e.message,true));
    O.busy=true;badge();return void(async()=>{
    try{await flush();if(unsaved.size)throw new Error('Есть несохранённые заметки');
      const r=O.changed==null?null:await api('obs-sync');await load();toast(r?.sent?`Отправлено в GitHub: ${r.sent}`:'Уже актуально')}
    catch(e){toast(e.message,true)}
    O.busy=false;if(obs())drawObs(true)})()}
  if(o==='fold'){O.open[p]=!O.open[p];O.folder=p;return drawSide()}
  if(o==='collapse'){O.open={};return drawSide()}
  if(o==='sort'){O.az=!O.az;return drawSide()}
  if(o==='marks'){O.view=O.view==='marks'?'all':'marks';return drawSide()}
  if(o==='newdir'){O.newFolder=!O.newFolder;O.view='all';if(O.folder)reveal(O.folder+'/x');return drawSide()}
  if(o==='star'){O.marks.has(cur)?O.marks.delete(cur):O.marks.add(cur);keep()}
  if(o==='src')O.src=!O.src;
  if(o==='group'){O.off.has(p)?O.off.delete(p):O.off.add(p)}
  if(o==='orphans')O.orphans=!O.orphans;
  if(o==='untag'||o==='addprop'){const[f,body]=front(cur);
    if(o==='untag'){const t=f.find(x=>x.k==='tags');setList(t,items(t).filter(x=>x!==p))}
    else{const k=['status','source','aliases','поле'].find(k=>!f.some(x=>x.k===k));if(!k)return;f.push({k,v:'',lines:[k+':']})}
    V[cur]=pack(f,body);touch(cur)}
  drawObs(true);
},true);
addEventListener('change',e=>{const k=e.target.dataset.k;if(!k||!obs())return;e.stopPropagation();const cur=here()[1],[f,body]=front(cur);
  if(k==='+tag'){let t=f.find(x=>x.k==='tags');const v=e.target.value.replace(/[#,\[\]]/g,'').trim();if(!v)return;setList(t,[...items(t),v])}
  else setValue(f[+e.target.dataset.i],e.target.value);
  V[cur]=pack(f,body);touch(cur);noteView(cur);
},true);
addEventListener('focusout',e=>{if(e.target.id==='o-title'){const p=here()[1];if(V[p]!=null)rename(p,e.target.textContent)}});
let card=null;
addEventListener('dragstart',e=>{const c=e.target.closest?.('.o-kan .card');if(c){card=c.dataset;e.dataTransfer.setData('text/plain','')}});
addEventListener('dragover',e=>{if(card&&e.target.closest?.('.o-kan .col'))e.preventDefault()});
addEventListener('drop',e=>{const c=e.target.closest?.('.o-kan .col');if(card&&c){e.preventDefault();moveCard(here()[1],+card.col,+card.n,+c.dataset.col)}card=null});
// url-into-selection: ссылка поверх выделенного текста
addEventListener('paste',e=>{const u=e.clipboardData.getData('text/plain').trim(),el=e.target.closest?.('#o-ed .tx');if(el&&/^https:\/\/\S+$/.test(u)&&!getSelection().isCollapsed){e.preventDefault();e.stopPropagation();document.execCommand('createLink',false,u);el.dispatchEvent(new Event('input',{bubbles:true}))}},true);
addEventListener('hashchange',()=>{if(obs()&&loaded){const[v,a]=here();if(v==='note'&&V[a]!=null){reveal(a);O.newFolder=false;drawSide();keep()}}});
// колесо над боковой панелью крутит только её списки, страницу не трогает
document.getElementById('nav').addEventListener('wheel',e=>{
  if(matchMedia('(max-width:760px)').matches)return; // там панель сверху и является частью страницы
  for(let x=e.target;x&&x!==e.currentTarget;x=x.parentElement)
    if(x.scrollHeight>x.clientHeight+1&&/auto|scroll/.test(getComputedStyle(x).overflowY)&&(e.deltaY<0?x.scrollTop>0:x.scrollTop+x.clientHeight<x.scrollHeight-1))return;
  e.preventDefault();
},{passive:false});
addEventListener('blur',()=>flush());addEventListener('pagehide',()=>flush());
addEventListener('focus',()=>{if(obs()&&loaded)reload()});
addEventListener('keydown',e=>{
  if(e.altKey&&/^Digit[12]$/.test(e.code)){e.preventDefault();e.stopImmediatePropagation();find_.open&&find_.close();return go(e.code==='Digit1'?'n':'o')}
  if(!obs()||find_.open||document.querySelector('.o-pick'))return;
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'){e.preventDefault();return search()}
  if(e.target.id==='o-title'&&e.key==='Enter'){e.preventDefault();e.target.blur();return document.querySelector('#o-ed .tx')?.focus()}
  if(e.target.id==='o-dir'){if(e.key==='Escape'){O.newFolder=false;drawSide()}
    if(e.key==='Enter'){const n=e.target.value.replace(/\//g,' ').trim();if(n){const k=(O.folder?O.folder+'/':'')+n;api('obs-mkdir',{path:k}).then(()=>{O.dirs.add(k);O.open[k]=true;O.folder=k;O.newFolder=false;drawSide()},x=>toast(x.message,true))}}return}
  if(e.target.isContentEditable||e.target.closest?.('input,textarea')||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.code==='KeyN'){e.preventDefault();newNote()}
  if(e.code==='KeyG'){e.preventDefault();location.hash=href('graph')}
},true);
draw();
// помощнику (assistant.js): что открыто и как перечитать хранилище после его правок
window.vault={api,flush,here,obs,async reread(){if(loaded){await loading;await reload()}}};
})();
