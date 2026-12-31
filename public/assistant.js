// Помощник: кнопка с маскотом Claude и небольшой чат. Claude только предлагает действия, выполняются они после «Сделать».
(()=>{
const{api,flush,here,obs,reread:rereadVault}=window.vault;
// ноги, тело и глаза отдельно, чтобы их можно было анимировать (assistant.css)
const MASCOT=`<svg class="mascot" viewBox="121 74 59 56" shape-rendering="crispEdges" aria-hidden="true"><g class="m-legs" fill="#cc7b5c">${[133,145,162,174].map(x=>`<rect x="${x}" y="115" width="${x===145?5:6}" height="15"/>`).join('')}</g><g class="m-body"><path fill="#cc7b5c" d="M156 80h24v38h-47v-8h-12V98h12V83h23z"/><g class="m-eyes" fill="#1a1a1a"><path d="M139 89h6v6h-6zM168 86h6v6h-6z"/></g></g></svg>`;
const svg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const make=(tag,cls,html)=>{const e=document.createElement(tag);e.className=cls;e.innerHTML=html;return e};
const fab=make('button','as-fab',MASCOT);fab.title='Claude (⌘J)';fab.setAttribute('aria-label','Открыть Claude');
const native=window.webkit?.messageHandlers?.notion;
const box=make('section','as-box',`<header><span>${MASCOT}<b class="as-name">Claude</b></span><small></small><button data-a="clear" aria-label="Очистить чат" title="Очистить чат">${svg('M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12')}</button><button data-a="close" aria-label="Закрыть" title="Закрыть (Esc)">${svg('M7 7l10 10M17 7L7 17')}</button></header>
<div class="as-log" aria-live="polite"></div>
<form><div class="as-files" hidden></div><div class="as-row"><input type="file" multiple hidden><button type="button" data-a="clip" aria-label="Прикрепить файл или фото" title="Прикрепить файл или фото">${svg('M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700l-8.500 8.500a1.700 1.700 0 0 1-2.400-2.400L14.500 7')}</button><textarea rows="1" placeholder="Что изменить?" aria-label="Сообщение"></textarea>${native?`<button type="button" data-a="mic" aria-label="Диктовать" title="Диктовка macOS">${svg('M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3')}</button>`:''}<button class="as-send" aria-label="Отправить" title="Отправить (Enter)" disabled>${svg('M12 19V5M6 11l6-6 6 6')}</button></div><p class="as-hint" hidden></p></form>`);
box.hidden=true;box.setAttribute('aria-label','Чат с Claude');document.body.append(box,fab);
const log=box.querySelector('.as-log'),input=box.querySelector('textarea'),picker=box.querySelector('input[type=file]'),strip=box.querySelector('.as-files');
const sendBtn=box.querySelector('.as-send'),clearBtn=box.querySelector('[data-a=clear]'),hint=box.querySelector('.as-hint');
const say=(who,html)=>{log.querySelector('.as-empty')?.remove();clearBtn.hidden=false;const d=make('div','as-msg '+who,html);log.append(d);log.scrollTop=log.scrollHeight;return d};

/* пустой чат: примеры под то, что сейчас открыто; нажатие подставляет текст в поле */
const examples=()=>{
  if(!obs())return['Создай задачу на завтра: ','Новая заметка во «Входящие»: ','Отметь выполненной задачу '];
  const[view]=here();
  return view==='note'?['Добавь в эту заметку пункт: ','Допиши в конец краткое резюме этой заметки','Создай задачу повторить эту тему на завтра']:['Создай заметку про ','Создай задачу на завтра: '];
};
function empty(){
  if(log.querySelector('.as-msg'))return;
  const[view,open]=here(),where=!obs()?'в Notion':view==='note'?`в заметке «${open.split('/').pop().replace(/\.md$/,'')}»`:'в Obsidian';
  log.innerHTML=`<div class="as-empty"><p>Что сделать ${esc(where)}? Сначала покажу изменения.</p>${examples().map(t=>`<button type="button" data-a="ex">${esc(t.replace(/:? $/,'…'))}</button>`).join('')}</div>`;
  log.querySelectorAll('[data-a=ex]').forEach((b,i)=>b.dataset.text=examples()[i]);
  clearBtn.hidden=true;
}
// поле растёт вместе с текстом; отправлять пустое нечего
const sync=()=>{input.style.height='0';input.style.height=Math.min(input.scrollHeight,120)+'px';sendBtn.disabled=busy||!input.value.trim()&&!files.length};
const chip=()=>{box.querySelector('small').textContent=obs()?'Obsidian':'Notion';empty()};
// кто сейчас отвечает: Claude или ChatGPT
const named=agent=>{box.querySelector('.as-name').textContent=agent==='codex'?'ChatGPT':'Claude'};
const toggle=(on=box.hidden)=>{if(on)api('claude-agent').then(r=>named(r.agent),()=>{});box.hidden=!on;fab.classList.toggle('open',on);hint.hidden=true;if(on){chip();sync();input.focus()}};
// obsidian.js перерисовывает по тому же событию: читаем адрес после него
addEventListener('hashchange',()=>setTimeout(chip));
const working=on=>{busy=on;box.classList.toggle('busy',on);fab.classList.toggle('busy',on);clearBtn.disabled=on;sync()};
const happy=()=>{for(const e of[fab,box]){e.classList.remove('happy');void e.offsetWidth;e.classList.add('happy')}};

/* вложения */
let files=[],busy=false;const history_=[];
const card=(f,i)=>`<span class="as-file">${f.type.startsWith('image/')?`<img src="data:${esc(f.type)};base64,${f.data}" alt="">`:'<b>📄</b>'}<span>${esc(f.name)}</span>${i==null?'':`<button type="button" data-a="drop" data-i="${i}" aria-label="Убрать ${esc(f.name)}">×</button>`}</span>`;
const paintFiles=()=>{strip.hidden=!files.length;strip.innerHTML=files.map(card).join('');sync()};
function attach(list){
  let total=files.reduce((n,f)=>n+f.size,0);
  for(const f of list){
    if((total+=f.size)>10e6){say('bot','Вложения вместе не больше 10 МБ: '+esc(f.name)+' не добавил.');total-=f.size;continue}
    const r=new FileReader();r.onload=()=>{files.push({name:f.name||'image.png',type:f.type,size:f.size,data:r.result.slice(r.result.indexOf(',')+1)});paintFiles()};r.readAsDataURL(f);
  }
  input.focus();
}
picker.onchange=()=>{attach([...picker.files]);picker.value=''};
box.ondragover=e=>{e.preventDefault();box.classList.add('drag')};
box.ondragleave=e=>{if(!box.contains(e.relatedTarget))box.classList.remove('drag')};
box.ondrop=e=>{e.preventDefault();box.classList.remove('drag');attach([...e.dataTransfer.files])};
box.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach([...e.clipboardData.files])}};

/* что будет сделано: человеческими словами, до подтверждения */
const short=s=>s.length>400?s.slice(0,400)+'…':s;
const taskName=id=>{const t=list('tasks').find(x=>pid(x.url)===pid(id));return t?nm(t):id};
const WHAT={
  obs_create:a=>[`Obsidian: новая заметка «${a.path}»`,a.text],
  obs_append:a=>[`Obsidian: допишу в «${a.path}»`,a.text],
  obs_replace:a=>[`Obsidian: изменю в «${a.path}»`,`Было:\n${a.find}\n\nСтанет:\n${a.text}`],
  notion_task:a=>[`Notion: новая задача «${a.title}»${a.date?' на '+human(a.date):''}`,a.text],
  notion_note:a=>[`Notion: новая заметка «${a.title}»`,a.text],
  notion_done:a=>[`Notion: отмечу выполненной «${taskName(a.id)}»`,''],
};
const describe=a=>{const[head,body]=WHAT[a.type]?.(a)||['Непонятное действие',''];return`<div class="as-step"><b>${esc(head)}</b>${body?`<pre>${esc(short(body))}</pre>`:''}</div>`};

// после изменений перечитываем то пространство, которое их получило
async function reread(actions){
  if(actions.some(a=>a.type.startsWith('obs_')))await rereadVault();
  if(actions.some(a=>a.type.startsWith('notion_'))){for(const k of['tasks','notes'])delete at[k];if(!obs())await refresh()}
}

async function send(){
  const text=input.value.trim(),sent=files;if(busy||!text&&!sent.length)return;
  files=[];input.value='';hint.hidden=true;working(true);paintFiles();
  say('me',(sent.length?`<div class="as-sent">${sent.map(f=>card(f)).join('')}</div>`:'')+esc(text));
  const wait=say('bot',`<span class="as-think">${MASCOT}Думаю<span class="as-dots"><i></i><i></i><i></i></span></span>`);
  const attached=sent.map(({name,type,data})=>({name,type,data}));
  try{
    await flush();
    const[view,open]=here();
    if(mcp)await load('tasks').catch(()=>{});
    const plan=await api('claude-ask',{text,space:obs()?'o':'n',open:obs()&&view==='note'?open:null,history:history_,files:attached,
      tasks:list('tasks').filter(t=>!yes(t['Выполнено'])).map(t=>({id:pid(t.url),title:nm(t),date:day(t['date:Дата:start'])}))});
    named(plan.agent);
    const turn={me:text,reply:plan.reply};history_.push(turn);
    if(!plan.actions.length){wait.textContent=plan.reply||'Не понял, что изменить.';return}
    const names=sent.map(f=>'«'+f.name+'»').join(', '),can=plan.actions.some(a=>a.type!=='notion_done');
    wait.classList.add('as-plan');
    wait.innerHTML=`${plan.reply?`<div>${esc(plan.reply)}</div>`:''}${plan.actions.map(describe).join('')}${names?`<div class="as-step">${can?'Прикреплю: ':'Прикрепить некуда: '}${esc(names)}</div>`:''}<div class="as-acts"><button class="pri">Сделать</button><button>Отмена</button></div>`;
    const acts=wait.querySelector('.as-acts'),[yes_,no]=acts.querySelectorAll('button');
    no.onclick=()=>{acts.innerHTML='<em>Ничего не менял.</em>';turn.reply+=' (человек отменил)'};
    yes_.onclick=async()=>{
      acts.innerHTML='<em>Делаю…</em>';working(true);
      try{
        await flush();
        const r=await api('claude-apply',{actions:plan.actions,files:attached});
        turn.reply+=' (выполнено)';
        const warn=[r.error,...r.done.map(d=>d.warning)].filter(Boolean).join('. ');
        acts.innerHTML=`<em>${warn?'Сделано не всё: '+esc(warn):'✓ Готово'}</em><button>Отменить</button>`;
        acts.querySelector('button').onclick=async()=>{
          try{await flush();await api('claude-undo',{done:r.done});acts.innerHTML='<em>Отменено.</em>';await reread(plan.actions)}
          catch(x){acts.insertAdjacentHTML('beforeend',`<em>${esc(x.message)}</em>`)}
        };
        await reread(plan.actions);
        if(!warn)happy();
      }catch(x){acts.innerHTML=`<em>${esc(x.message)}</em>`}
      working(false);
      log.scrollTop=log.scrollHeight;
    };
  }catch(x){wait.textContent=x.message;input.value=text;files=sent;paintFiles()}
  finally{working(false);log.scrollTop=log.scrollHeight}
}

fab.onclick=()=>toggle();
box.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;e.stopPropagation();const a=b.dataset.a;
  if(a==='close')toggle(false);
  if(a==='clear'&&!busy){log.innerHTML='';history_.length=0;empty();input.focus()}
  if(a==='ex'){input.value=b.dataset.text;sync();input.focus()}
  if(a==='clip')picker.click();
  if(a==='drop'){files.splice(+b.dataset.i,1);paintFiles()}
  // системная диктовка macOS печатает в то поле, где стоит курсор; начаться она может и не суметь
  if(a==='mic'){
    input.focus();native.postMessage({name:'dictate'});
    hint.textContent='Если диктовка не началась: включите её в Настройки → Клавиатура → Диктовка и нажмите клавишу микрофона.';hint.hidden=false;
  }
};
input.oninput=sync;
box.querySelector('form').onsubmit=e=>{e.preventDefault();send()};
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}};
addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyJ'){e.preventDefault();e.stopImmediatePropagation();toggle()}
  else if(e.key==='Escape'&&!box.hidden&&!document.querySelector('dialog[open]')){e.preventDefault();toggle(false)}
},true);
})();
