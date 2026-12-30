// Finn UI Vista · desktop workbench. The delivery supplies the screens and runtime.
import glyphs from './vista-icons.js';

export function startVista(source) {
  const { title, views, sizes, languages = {} } = source;
  const defaultSize=source.device??Object.keys(sizes)[0];
  const defaultLanguage=source.language??Object.keys(languages)[0];
  const canResize=Object.keys(sizes).length>1, canTranslate=Object.keys(languages).length>1;
  let device=defaultSize, lang=defaultLanguage;
  const cases=views.map((row,position)=>({
    ...row, view:row.id, name:row.title, position,
    get size(){return sizes[device]}
  }));
  const pages=new Map(cases.map(item=>[item.view,item]));
  // The directory and tiles use the same group boundaries, in delivery order.
  for(const row of cases)row.group=String(row.group||pages.get(row.gridId)?.group||'').trim();
  const startsGroup=(list,i)=>i===0||list[i].group!==list[i-1].group;
  const overview=cases.filter(item=>!item.singleOnly);
  if(!overview.length||pages.size!==views.length||cases.some(row=>
    typeof row.id!=='string'||!row.id.trim()||typeof row.title!=='string'||!row.title.trim()||
    (row.singleOnly?(!pages.has(row.gridId)||pages.get(row.gridId).singleOnly):row.gridId))){
    throw new Error('请核对画面 ID、标题和变体对应的主画面。');
  }
  if(!Object.hasOwn(sizes,defaultSize)||Object.values(sizes).some(size=>
    !Array.isArray(size)||size.length!==2||!size.every(n=>Number.isFinite(n)&&n>0))){
    throw new Error('请核对默认尺寸和各个画面的宽高。');
  }
  document.title=source.pageTitle||title;
  const hasPRD=Boolean(source.prd && /^https:\/\/prd\.airdroid\.com\/prd-link\.html\?id=(?:[a-z0-9]{8}|[a-f0-9]{32})$/.test(source.prd));
  const canTile=overview.length>1;
  const canFlow=source.flow!==false;

  // A selected variant occupies its main screen's tile.
  function gridPages() {
    return current.gridId ? overview.map(item => item.view === current.gridId ? current : item) : overview;
  }

  const $=s=>document.getElementById(s);
  // Shared shell terms. User-facing text must never select or dispatch an action.
  const W={
    views:{flow:'交互流程',tiles:'平铺走查',single:'单页预览',review:'需求评审'},
    directory:'目录',options:'画面选项',keys:'键鼠快捷键',prev:'上一页',next:'下一页',
    reset:'重置',current:'当前画面',all:'全部画面',start:'流程起点',full:'网页内全屏',exit:'退出',
    hand:'手型指针',laser:'光标指针',lens:'缩放工具',scale:'画面缩放',columns:'平铺列数',larger:'放大',smaller:'缩小',
    wheelCols:'滚轮调列数',wheelZoom:'滚轮缩放',expand:'展开',collapse:'收起',close:'关闭',
    device:'预览尺寸',language:'预览语言',source:'打开 PRD 固定链接',reloadPRD:'重新加载 PRD',
    get resetSize(){return this.reset+'缩放'}
  };
  // One binding for the key handler, button hints and shortcut list.
  const K={
    prev:['ArrowUp','ArrowLeft'],next:['ArrowDown','ArrowRight'],
    directory:'M',options:'P',reset:'R',larger:'+',smaller:'-',resetSize:'0',full:'F',
    hand:'1',temporary:'Space',laser:'2',keys:'?',exit:'Escape'
  };
  const keyCap=k=>({ArrowUp:'↑',ArrowLeft:'←',ArrowDown:'↓',ArrowRight:'→','-':'−',Space:'空格',Escape:'Esc'})[k]||k;
  const el=(tag,cls='',txt='')=>{let e=document.createElement(tag);e.className=cls;e.textContent=txt;return e};
  function glyph(name) {
    const box=el('span');box.innerHTML=glyphs[name];
    const svg=box.firstElementChild;
    if(!svg)throw new Error('图标不可用 '+name);
    svg.setAttribute('aria-hidden','true');return svg;
  }
  function label(node,name){
    node.title=name;node.setAttribute('aria-label',name);
  }
  function shortcut(b,binding){
    const keys=Array.isArray(binding)?binding:[binding];
    b.setAttribute('aria-keyshortcuts',binding===K.keys?'Shift+/':keys.join(' '));
    b.title+='  '+keys.map(keyCap).join(' / ');return b;
  }
  function btn(name,ic,fn,text='',cls='') {
    const b=el('button',cls); b.type='button'; label(b,name);
    if(ic)b.append(glyph(ic));
    if(text)b.append(el('span','',text));
    b.onclick=fn; return b;
  }

  // Share screen selection and scroll. Only a deliberate toggle records a preference.
  const directoryChoices=new Map();
  const directoryKey=()=>(source.storagePrefix||'')+location.pathname+':vista.directory.'+mode;
  let fullDirectory=false,treeY=0,settingsState={},settingsY=0;
  function opened(){
    if(focused)return fullDirectory;
    const key=directoryKey();
    if(!directoryChoices.has(key)){
      let choice=null;
      try{choice=sessionStorage.getItem(key)}catch{}
      directoryChoices.set(key,choice);
    }
    const choice=directoryChoices.get(key);
    return choice===null?(mode==='single'||mode==='review')&&cases.length>1:choice==='open';
  }
  function toggleSide(){
    const show=!opened();
    if(focused)fullDirectory=show;
    else{
      const key=directoryKey(),choice=show?'open':'closed';
      directoryChoices.set(key,choice);
      try{sessionStorage.setItem(key,choice)}catch{}
    }
    if(!show&&$('shelf').contains(document.activeElement))$('directory').focus({preventScroll:true});
    side();
    alignPanels();
  }
  $('magnify').addEventListener('toggle',e=>$('lensButton')?.setAttribute('aria-expanded',String(e.newState==='open')));
  function selectPage(k){
    const gridMode=mode==='tiles'&&!focused;
    if(gridMode)gridScroll=canvas.scrollTop;
    if(k!==current.view)pick(scene(k));
    if(gridMode)revealRow(true);
  }
  const pageOrder=cases.map(row=>row.view);
  const ids=()=>pageOrder;
  const index=()=>pageOrder.indexOf(current.view);
  const scene=view=>pages.get(view);
  const stateNames=W.views;
  const icons={flow:'Play',tiles:'LayoutGrid',single:'RectangleVertical',review:'BookOpenText'};
  const canvas=$('canvas'),mosaic=$('mosaic'),dialog=$('dialog'),gestures=$('gestures');
  let current=cases[0],mode='flow',tool='pointer',focused=false;
  let zoom=0,fit=1,mag=1,dx=0,dy=0,gridCols=0,gridScroll=0,gridAnchor=null;
  let messageTimer,moveState,points=[],trails=[],raf=0,object=null;
  let paper=null,readerSize=16,active=null;
  const tiles=new Map(),boxes=new Map();
  let boardColumns=0,boardVariant=null,headingH=0;
  const inGrid=()=>mode==='tiles'&&!focused;
  function tell(text){
    clearTimeout(messageTimer);
    $('tip').textContent=text;$('tip').hidden=!text;
    if(text)messageTimer=setTimeout(()=>$('tip').hidden=true,2400);
  }
  function modal(title,kind=''){
    $('modalLabel').textContent=title; dialog.className=kind;
    const body=$('body');body.replaceChildren();body.scrollTop=0;return body;
  }
  function show(){dialog.showModal()}
  $('close').append(glyph('X'));$('close').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()};
  if(hasPRD){
    $('origin').before(btn(W.reloadPRD,'RotateCcw',loadPrd,'','reload-prd'));
    $('origin').href=source.prd;
    $('origin').hidden=false;
    $('origin').append(glyph('ExternalLink'));
  }
  $('reset').append(glyph('RotateCcw'));$('reset').onclick=reset;
  $('fold').append(glyph('PanelLeftClose'));
  $('foldSettings').append(glyph('PanelLeftClose'));
  $('settingsToggle').prepend(glyph('SlidersHorizontal'));
  $('keys').append(glyph('Keyboard'));
  // Pointer controls belong to the workbench, not to an individual view.
  for(const [key,name,sym,hotkey] of [['hand',W.hand,'Hand',K.hand],['laser',W.laser,'Target',K.laser]]){
    const b=shortcut(btn(name,sym,()=>toggleTool(key)),hotkey);
    b.dataset.tool=key;b.setAttribute('aria-pressed','false');$('mouseTools').append(b);
  }
  label($('keys'),W.keys);shortcut($('keys'),K.keys);
  label($('fold'),W.collapse+W.directory);shortcut($('fold'),K.directory);
  label($('foldSettings'),W.collapse+W.options);shortcut($('foldSettings'),K.options);
  $('shelf').setAttribute('aria-label',W.directory);
  $('tree').setAttribute('aria-label',W.directory);
  $('canvas').setAttribute('aria-label',W.current);
  $('settingsTitle').textContent=W.options;
  $('settingsToggle').setAttribute('aria-label',W.options);
  $('inspector').setAttribute('aria-labelledby','settingsTitle');
  $('magnify').setAttribute('aria-label',W.lens);
  label($('origin'),W.source);label($('close'),W.close);
  $('fold').onclick=$('directory').onclick=toggleSide;
  function pick(next,{center=false}={}){
    if(!next)return;
    current=next;
    draw(center);
  }
  function changeMode(next){
    if(next===mode)return;
    if(inGrid())gridScroll=canvas.scrollTop;
    focused=false;
    mode=next;
    draw(next==='tiles');
  }
  function turn(delta){
    if(mode==='flow')return;
    const n=index()+delta;
    if(n<0||n>=ids().length)return;
    selectPage(ids()[n]);
  }
  function focus(){
    if(!focused&&mode==='tiles')gridScroll=canvas.scrollTop;
    focused=!focused;fullDirectory=false;draw(true);

  }
  function resetFit(){dx=0;dy=0;zoom=0}
  function reset(){
    if(inGrid()){
      gridScroll=canvas.scrollTop;
      releaseAll();
    } else {
      releaseActive();
      if(mode==='flow') current=cases[0];
    }
    draw();
  }
  function resizeDevice(label){
    if(inGrid())gridScroll=canvas.scrollTop;
    device=label;
    resetFit();
    gridCols=0;
    draw(true);
  }
  function changeLanguage(label){
    lang=Object.keys(languages).find(id=>languages[id]===label);
    if(inGrid())gridScroll=canvas.scrollTop;
    renderApp(active);
    for(const player of tiles.values())renderApp(player);
    draw();
  }
  function groupControl(key,name,choices,value,fn){
    const g=el('div','segment');g.dataset.field=key;g.setAttribute('role','group');g.setAttribute('aria-label',name);
    for(const entry of choices){
      const b=btn(entry,null,()=>{
        if(entry===value)return;
        fn(entry);
        const q=Array.from($('environment').querySelectorAll('.segment')).find(g=>g.dataset.field===key);
        q?.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      },entry);
      b.setAttribute('aria-pressed',String(entry===value));g.append(b);
    }
    return g;
  }
  function settings(){
    const toggle=$('settingsToggle'),open=settingsOpen();
    toggle.hidden=!hasSettings();
    // Keep the other tools still when the delivery has no options or we enter focus mode.
    toggle.classList.toggle('reserve',toggle.hidden);
    toggle.title=(open?W.collapse:W.expand)+W.options;
    shortcut(toggle,K.options);
    toggle.setAttribute('aria-expanded',String(open));
    $('inspector').hidden=!open;
    if(open)$('controlBody').scrollTop=settingsY;
  }
  function hasSettings(){return !focused&&(canResize||canTranslate)}
  function settingsOpen(){
    return hasSettings()&&!!settingsState[mode];
  }
  function toggleSettings(){
    if(!hasSettings())return;
    settingsState[mode]=!settingsOpen();
    if(!settingsState[mode]&&$('inspector').contains(document.activeElement))$('settingsToggle').focus({preventScroll:true});
    settings();
    alignPanels();
  }
  $('settingsToggle').onclick=toggleSettings;
  $('foldSettings').onclick=toggleSettings;
  $('controlBody').onscroll=()=>{if(!$('inspector').hidden)settingsY=$('controlBody').scrollTop};
  function envGroup(container,name,control){
    const group=el('div','opt');
    group.append(el('small','',name),control);container.append(group)
  }
  // Panel toggles do not rebuild the toolbar, the grid or any running screen.
  function alignPanels(){
    alignTree();
    if(!focused&&!inGrid())layout(true);
  }
  function alignTree(){
    if(!opened())return;
    const list=$('tree'),marker=list.querySelector('[aria-current=true]');
    list.scrollTop=treeY;
    if(marker){
      // Use the list's own coordinates. Its entrance animation scales screen-space rectangles.
      const top=marker.offsetTop,bottom=top+marker.offsetHeight;
      if(top<list.scrollTop)list.scrollTop=top;
      else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
    }
    treeY=list.scrollTop;
  }
  $('tree').onscroll=()=>{if(opened())treeY=$('tree').scrollTop};
  function side(){
    const tree=$('tree');
    $('headline').textContent=title;$('headline').title=title;
    const dir=$('directory');
    if(!dir.childElementCount)dir.append(glyph('PanelLeft'));
    const page=index()+1,count=ids().length,open=opened();
    label(dir,(open?W.collapse:W.expand)+W.directory);
    const hint=(count>1&&(!open||count>=10000)?page+' / '+count+' · ':'')+current.name;
    dir.title+=' · '+hint;dir.setAttribute('aria-description',hint);shortcut(dir,K.directory);
    dir.setAttribute('aria-expanded',String(open));
    $('shelf').hidden=!open;
    if(!open)return;
    tree.style.setProperty('--digits',Math.max(2,String(count).length));
    if(!tree.childElementCount){
      const entries=document.createDocumentFragment();
      ids().forEach((key,i)=>{
        const row=pages.get(key);
        if(row.group&&startsGroup(cases,i))entries.append(el('h3','',row.group));
        const b=btn('选择'+row.name,null,()=>selectPage(key));
        b.append(el('b','',String(i+1).padStart(2,'0')),el('span','',row.name));
        entries.append(b);
      });
      tree.append(entries);
    }
    const last=tree.querySelector('[aria-current=true]'),selected=tree.getElementsByTagName('button')[page-1];
    if(last!==selected){
      last?.removeAttribute('aria-current');last?.querySelector('svg')?.remove();
      selected.setAttribute('aria-current','true');selected.append(glyph('Check'));
      if(last&&document.activeElement===last)selected.focus({preventScroll:true});
    }
  }

  function toolbar(){
    const paging=$('paging'),display=$('displayTools'),lens=$('magnify');
    const grid=mode==='tiles'&&!focused;
    if(lens.matches(':popover-open'))lens.hidePopover();
    for(const x of [paging,$('environment'),display,lens])x.replaceChildren();
    if(!grid&&mode!=='flow'&&ids().length>1){
      const up=btn(W.prev,'ChevronUp',()=>turn(-1)),down=btn(W.next,'ChevronDown',()=>turn(1));
      const page=index()+1,count=ids().length;
      up.disabled=page===1;down.disabled=page===count;
      // Opening the directory never changes the pager. Reserve the same space across digit boundaries.
      const counter=el('span','page-index',count<10000?String(page):'');
      counter.setAttribute('aria-hidden','true');
      paging.append(shortcut(up,K.prev),counter,shortcut(down,K.next));
    }
    const restart=$('reset');
    restart.hidden=false;
    label(restart,W.reset);shortcut(restart,K.reset);
    restart.setAttribute('aria-description',grid?W.all:mode==='flow'?W.start:W.current);
    const env=$('environment');
    if(canResize)envGroup(env,W.device,groupControl('device',W.device,Object.keys(sizes),device,resizeDevice));
    if(canTranslate){
      const language=groupControl('language',W.language,Object.values(languages),languages[lang],changeLanguage);
      language.classList.add('language');
      envGroup(env,W.language,language);
    }
    const trigger=btn(W.lens,'ZoomIn',()=>{
      const pos=trigger.getBoundingClientRect();
      lens.style.left=(pos.right+12)+'px';lens.style.top=(pos.top+pos.height/2-19)+'px';
    });
    trigger.id='lensButton';trigger.popoverTargetElement=lens;
    trigger.setAttribute('aria-controls','magnify');trigger.setAttribute('aria-expanded','false');
    const full=shortcut(btn(focused?W.exit+W.full:W.full,focused?'Minimize':'Maximize',focus),K.full);
    full.id='focusButton';
    display.append(trigger,full);
    const dec=btn(W.smaller,'Minus',()=>adjust(-1));
    const inc=btn(W.larger,'Plus',()=>adjust(1));
    const fitButton=btn(W.resetSize,null,restoreSize,grid?columns()+' 列':'100%','ratio');
    dec.id='dec';inc.id='inc';fitButton.id='percent';lens.append(shortcut(dec,K.smaller),shortcut(fitButton,K.resetSize),shortcut(inc,K.larger));
    fitButton.setAttribute('aria-description',grid?W.columns:W.scale);
  }

  // Only the active host is interactive. Previews never replace it on a view switch.
  function createPlayer(row){
    const readOnly=row!==current;
    const slot=el('div','slot'),surface=el('div','surface'),host=el('div');
    slot.inert=readOnly;
    host.dataset.vistaMount='';
    host.lang=lang||'';
    surface.append(host);
    slot.append(surface);
    if(readOnly)canvas.append(slot);
    else{surface.id='object';mosaic.after(slot)}
    const app=source.mount(host,row.view,{readOnly});
    app.render(row.view,lang);
    return {row,slot,surface,host,app};
  }
  function renderApp({app,host,row}){
    host.lang=lang||'';
    app.render(row.view,lang);
  }
  function dispose(player){
    player.app.unmount();
    player.slot.remove();
  }
  function releaseActive(){
    if(!active)return;
    dispose(active);
    active=null;object=null;
  }
  function releaseAll(){
    releaseActive();
    for(const tile of tiles.values())dispose(tile);
    tiles.clear();
  }
  function mount(){
    if(active?.row!==current){
      releaseActive();
      active=createPlayer(current);
      object=active.surface;
    }
    if(!inGrid())active.slot.classList.remove('align-first');
    for(const tile of tiles.values())tile.slot.hidden=!inGrid()||tile.row===current;
  }
  // Refresh recency without remounting an existing UI.
  function warmTile(row){
    const tile=tiles.get(row.view)||createPlayer(row);
    tiles.delete(row.view);
    tile.slot.hidden=false;
    tiles.set(row.view,tile);
  }
  function placePlayers(){
    if(!inGrid())return;
    const bounds=canvas.getBoundingClientRect(),scroll=canvas.scrollTop;
    // Read the grid once before writing any transforms.
    const placements=[];
    for(const player of [active,...tiles.values()]){
      const box=boxes.get(player.row);
      if(box&&!player.slot.hidden)placements.push([player,box.getBoundingClientRect()]);
    }
    for(const [{slot,surface,row},tile] of placements){
      const [w,h]=row.size;
      const k=Math.min(tile.width/w,tile.height/h);
      Object.assign(slot.style,{left:(tile.left-bounds.left)+'px',top:(tile.top-bounds.top+scroll)+'px',
        width:tile.width+'px',height:tile.height+'px'});
      Object.assign(surface.style,{top:'0px',left:'0px',width:w+'px',height:h+'px',transform:'scale('+k+')'});
      finishEdges(surface,[w,h]);
    }
    updateHitArea();
  }
  // A click on a clipped row should align the row before it can trigger a real UI action.
  function updateHitArea(){
    if(!inGrid()||!object)return;
    const cell=boxes.get(current)?.parentElement;
    if(!cell)return;
    const r=cell.parentElement.getBoundingClientRect(),c=canvas.getBoundingClientRect();
    const shown=Math.min(r.bottom,c.bottom)-Math.max(r.top,c.top);
    // Oversized tiles cannot fit. Once aligned, let people operate any visible part.
    const clipped=r.height>c.height?shown<c.height/2:shown<r.height-1;
    object.parentNode.classList.toggle('align-first',clipped);
  }
  function limitCols(){return Math.max(1,Math.min(overview.length,Math.floor(canvas.clientWidth/154),9))}
  function fitColumns(){
    const avail=canvas.clientWidth||innerWidth-88;
    const portrait=current.size&&current.size[0]/current.size[1]<.8;
    const step=portrait?Math.max(292,Math.min(354,innerHeight*.38)):current.size?.[0]<=540?458:762;
    const auto=portrait?Math.round(avail/step):Math.max(2,Math.floor(avail/step));
    return Math.max(1,Math.min(auto,limitCols()));
  }
  function columns(){return gridCols?Math.min(limitCols(),gridCols):fitColumns()}
  function changeGrid(delta){
    const n=columns();
    gridCols=Math.max(1,Math.min(limitCols(),n+delta));
    grid(true);
  }
  // One strip of slack in either direction. Visible screens are never evicted.
  const nearby=new Set();
  const visibleTiles=new IntersectionObserver(entries=>{
    if(!inGrid())return;
    for(const {target,isIntersecting} of entries){
      if(!target.isConnected)continue;
      const id=target.parentElement.dataset.view;
      if(id===current.view)continue;
      if(isIntersecting){
        nearby.add(id);
        warmTile(scene(id));
      }else{
        nearby.delete(id);
      }
    }
    // Keep at most two nearby rows, capped at 16 running thumbnails on a normal grid.
    const limit=Math.max(nearby.size,Math.min(16,nearby.size+columns()*2));
    for(const [id,tile] of tiles){
      if(tiles.size<=limit)break;
      if(!nearby.has(id)){
        dispose(tile);
        tiles.delete(id);
      }
    }
    placePlayers();
  },{root:canvas,rootMargin:'16px 0px'});
  // Labels and buttons survive selection changes, reset and temporary full screen.
  function buildRows(count,variant){
    boardColumns=count;
    boardVariant=variant;
    boxes.clear();
    mosaic.replaceChildren();
    let strip;
    const shown=gridPages();
    shown.forEach((row,pos)=>{
      const first=pos%count===0;
      if(first){
        strip=el('div','tileRow');
        mosaic.append(strip);
      }
      const id=row.view, i=row.position;
      const b=el('div','tileItem');b.dataset.view=id;
      if(row.group&&(first||startsGroup(shown,pos))){
        const heading=el('h3','',row.group);
        heading.title=row.group;
        b.append(heading);
      }
      const box=btn('选中画面 · '+row.name,null,()=>selectPage(id),'','sheet');
      box.setAttribute('aria-pressed','false');
      if(row.group)box.setAttribute('aria-description',row.group);
      boxes.set(row,box);
      const label=btn('单页查看 · '+row.name,null,()=>{
        gridScroll=canvas.scrollTop;gridAnchor=row.view;
        mode='single';pick(row,{center:true});
      },'','tileText');
      label.title='在单页中查看「'+row.name+'」';
      label.append(el('b','',String(i+1).padStart(2,'0')),el('span','',row.name));
      b.append(label,box);strip.append(b);
    });
    mosaic.style.setProperty('--cols',String(count));
    headingH=shown.some(row=>row.group)?19:0;
    mosaic.style.setProperty('--headingH',headingH+'px');
  }
  function markTile(box,selected){
    const cell=box.parentElement,label=cell.querySelector('.tileText');
    if(cell.hasAttribute('aria-current')===selected)return;
    box.setAttribute('aria-pressed',String(selected));
    if(selected){
      cell.setAttribute('aria-current','true');
      label.append(glyph('Check'));
    }else{
      cell.removeAttribute('aria-current');
      label.querySelector('svg')?.remove();
    }
  }
  function grid(center){
    visibleTiles.disconnect();
    nearby.clear();
    const y=gridScroll,count=columns(),variant=current.gridId?current:null;
    gridAnchor=current.view;
    if(count!==boardColumns||variant!==boardVariant)buildRows(count,variant);
    for(const tile of tiles.values())tile.slot.hidden=tile.row===current||!boxes.has(tile.row);
    setScaleLabel(count+' 列');
    $('dec').disabled=count>=limitCols();$('inc').disabled=count<=1;
    const maxH=(canvas.clientHeight-53-headingH)*(gridCols?Math.max(1,fitColumns()/count):1);
    const [w,h]=current.size;
    mosaic.style.setProperty('--tileLimit',Math.min(w*2,maxH*w/h)+'px');
    mosaic.style.setProperty('--tileRatio',w+'/'+h);
    finishEdges(mosaic,[w,h]);
    for(const [row,box] of boxes){
      markTile(box,row===current);
      visibleTiles.observe(box);
    }
    canvas.scrollTop=y;
    placePlayers();
    if(center)revealRow(false);
  }
  // Align the selected row only if it is clipped. Do not trap free scrolling.
  function revealRow(animate){
    const list=canvas,selected=boxes.get(current)?.parentElement;
    if(!selected)return;
    const rect=selected.parentElement.getBoundingClientRect();
    const top=rect.top-list.getBoundingClientRect().top,bottom=top+rect.height;
    const height=list.clientHeight,rowHeight=bottom-top;
    if(top>=-1&&bottom<=height+1)return;
    const inset=rowHeight>height?7:Math.max(0,(height-rowHeight)/2);
    const target=Math.max(0,Math.min(list.scrollTop+top-inset,list.scrollHeight-height));
    if(Math.abs(list.scrollTop-target)<1)return;
    // A long animated jump would start all previews along the way.
    const smooth=animate&&Math.abs(list.scrollTop-target)<=height&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({top:target,behavior:smooth?'smooth':'instant'});
    if(!smooth)gridScroll=list.scrollTop;
  }
  canvas.addEventListener('scroll',()=>{
    if(inGrid()){gridScroll=canvas.scrollTop;updateHitArea()}
  },{passive:true});
  function draw(center=false){
    // The chosen mouse mode outlives the viewport. Only a drag or a trail belongs to one canvas.
    clearGesture();
    const gridMode=mode==='tiles'&&!focused;
    // Returning to the same tile restores the exact scroll offset, including a partial row.
    if(gridMode&&$('mosaic').hidden&&gridAnchor===current.view)center=false;
    updateAddress();
    const reading=mode==='review'&&!focused;
    $('reader').hidden=!reading;
    document.body.className=[focused?'focus':'',reading?'reading':'',gridMode?'tile':''].join(' ');
    const modes=$('modes');modes.replaceChildren();
    for(const [key,label] of Object.entries(stateNames)){

      if((key==='review'&&!hasPRD)||(key==='tiles'&&!canTile)||(key==='flow'&&!canFlow))continue;
      const b=btn(label,icons[key],()=>changeMode(key));
      b.setAttribute('aria-pressed',String(mode===key));modes.append(b);
    }
    if(modes.childElementCount===1)modes.replaceChildren();
    mosaic.hidden=!gridMode;
    if(!gridMode)canvas.scrollTop=0;
    canvas.classList.remove('clipped');
    toolbar();side();settings();alignTree();
    mount();
    if(reading&&!paper)loadPrd();
    if(gridMode)grid(center);else{visibleTiles.disconnect();layout()}
  }

  function finishEdges(node,[width,height]){
    const type=width>=700?'pad':'phone';
    const base=type==='phone'?Math.min(width*.135,57):25;
    const radius=base;
    if(node.dataset.shape===type&&node.dataset.dims===width+'x'+height)return;
    node.dataset.shape=type;node.dataset.dims=width+'x'+height;
    const curve=f=>(radius*f/width*100).toFixed(4)+'% / '+(radius*f/height*100).toFixed(4)+'%';
    node.style.setProperty('--round',curve(1));
    node.style.setProperty('--smooth',curve(1.34));
  }
  function layout(animateCentre=false){
    if(!current||!object)return;
    if(inGrid()){placePlayers();return}
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    gestures.style.setProperty('--handle-width',w+'px');
    // Opening the directory should not change the page scale.
    const left=canvas.getBoundingClientRect().left;
    const rail=$('rail').getBoundingClientRect(),clear=$('dock').getBoundingClientRect().right+12-left;
    const railInset=Math.max(0,rail.right+12-left);
    // Fit once against the narrower layout. Panel visibility affects the centre only.
    const inset=focused?railInset:clear;
    const panelOpen=!focused&&(!$('shelf').hidden||!$('inspector').hidden);
    const centre=(w+(panelOpen?clear:railInset))/2;
    object.classList.toggle('recentering',animateCentre);
    const available=Math.max(1,w-inset);
    const [width,height]=current.size;
    fit=Math.min(1,available/width,h/height);
    mag=zoom||fit;
    const x=width*mag,y=height*mag;
    object.style.left=centre+'px';object.style.top='50%';
    // Use stable drag bounds so opening either panel preserves a manual pan.
    const drift=Math.min(available,x)*.24;
    const limitX=Math.max(0,(x-available)/2)+drift;
    const limitY=Math.max(0,(y-h)/2)+Math.min(h,y)*.24;
    dx=Math.min(limitX,Math.max(-limitX,dx));dy=Math.min(limitY,Math.max(-limitY,dy));
    canvas.classList.toggle('clipped',x>w+.1||y>h+.1||Math.abs(dx)+Math.abs(dy)>5);
    object.style.width=width+'px';object.style.height=height+'px';
    finishEdges(object,[width,height]);
    object.style.transform='translate('+(dx-x/2)+'px,'+(dy-y/2)+'px) scale('+mag+')';
    if($('percent')){
      setScaleLabel(Math.round(mag*100)+'%');
      $('dec').disabled=mag<=.1;
      $('inc').disabled=mag>=zoomLimit();
    }

  }
  function setScaleLabel(value){
    $('percent').querySelector('span').textContent=value;
    const trigger=$('lensButton');
    trigger.setAttribute('aria-description',value);
    trigger.title=(inGrid()?W.columns:W.scale)+' · '+value+'  '+keyCap(K.smaller)+' / '+K.larger;
  }
  function zoomLimit(){return 2}
  function zoomTo(value,clientX,clientY){
    if(inGrid())return;
    const old=object.getBoundingClientRect();
    const next=Math.max(Math.min(fit,.1),Math.min(zoomLimit(),value));
    if(Math.abs(mag-next)<.00001)return;
    const atPoint=Number.isFinite(clientX)&&Number.isFinite(clientY);
    const oldMag=mag;
    zoom=next;
    if(!atPoint){dx*=next/oldMag;dy*=next/oldMag}
    layout();
    if(atPoint&&old.width>0&&old.height>0){
      const fresh=object.getBoundingClientRect();
      dx+=clientX-fresh.left-(clientX-old.left)*fresh.width/old.width;
      dy+=clientY-fresh.top-(clientY-old.top)*fresh.height/old.height;
      layout();
      if(moveState&&tool==='hand')moveState={...moveState,x:clientX,y:clientY,dx,dy};
    }
  }
  function adjust(direction){
    if(inGrid()){changeGrid(-direction);return}
    zoomTo((Math.round(mag*100)+direction*10)/100);
  }
  function restoreSize(){
    if(inGrid()){gridCols=0;grid(true);return}
    resetFit();layout();
  }
  function toggleTool(k){
    if(!k)return;
    setTool(tool===k&&heldFrom===null?'pointer':k);
    if(tool==='hand')tell((inGrid()?W.wheelCols:W.wheelZoom)+' · 双击'+W.reset+(inGrid()?W.columns:W.scale));
    if(tool==='laser')tell('移动指示，按住画线 · '+K.laser+' '+W.exit);
  }
  function help(){
    const body=modal(W.keys,'keyboard');
    const sections=[
      ['浏览',[
        [W.prev,...K.prev],[W.next,...K.next],[W.directory,K.directory],[W.options,K.options],
        [W.reset,K.reset],[W.larger+' / '+W.smaller,K.larger,K.smaller],[W.resetSize,K.resetSize],[W.full,K.full]
      ]],
      ['模式切换',[
        [W.hand,K.hand],['临时进入手型模式','按住'+keyCap(K.temporary)],
        ['手型模式缩放','滚轮'],['手型模式'+W.resetSize,'双击'],[W.laser,K.laser]
      ]],
      ['其他',[[W.keys,K.keys],[W.exit+W.full+'或当前工具',K.exit]]]
    ];
    for(const [section,entries] of sections){
      body.append(el('h3','',section));
      for(const [txt,...keys] of entries){
        const row=el('div','keyrow');
        row.append(el('span','',txt));
        keys.forEach(k=>row.append(el('kbd','',keyCap(k))));
        body.append(row);
      }
    }
    body.append(el('p','','点画布留白即可使用快捷键。交互流程由页面自身控制，平铺时缩放会改变列数。'));
    body.append(el('p','',document.querySelector('meta[name=generator]').content));
    show();
  }
  $('keys').onclick=help;
  let heldFrom=null,lastPoint=null,gridWheel=0,wheelStamp=0;
  function releaseTemporary(){
    if(heldFrom!==null)setTool(heldFrom,{focus:false});
  }
  function resetDrag(){
    releaseTemporary();
    if(moveState)moveState=null;
  }
  window.addEventListener('blur',resetDrag);
  window.addEventListener('keyup',e=>{if(e.code===K.temporary)releaseTemporary()});
  function clearGesture(){
    moveState=null;gridWheel=0;
    if(raf)cancelAnimationFrame(raf);
    raf=0;trails=[];points=[];$('ink').replaceChildren();
    if(tool!=='laser'||!gestures.matches(':hover'))$('dot').style.display='none';
  }
  function setTool(next,{temporary=false,focus=true}={}){
    heldFrom=temporary?tool:null;
    tool=next;gestures.hidden=tool==='pointer';gestures.classList.toggle('laser',tool==='laser');
    $('mouseTools').querySelectorAll('[data-tool]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.tool===tool)));
    clearGesture();tell('');
    if(next==='laser'&&lastPoint&&gestures.matches(':hover'))laserPoint(lastPoint);
    if(focus&&next!=='pointer')gestures.focus({preventScroll:true});
  }
  gestures.tabIndex=-1;
  function xy(e){const r=gestures.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  function laserPoint(e){
    const [x,y]=xy(e);const dot=$('dot');dot.style.display='block';
    // Keep the spot under the mouse even if entering full screen moves the canvas.
    dot.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';
    if(!moveState)return;
    const last=points.at(-1);
    if(!last||Math.hypot(last.x-x,last.y-y)>1.5)points.push({x,y,t:performance.now()});
    if(!trails.includes(points))trails.push(points);
    if(!raf)raf=requestAnimationFrame(trace);
  }
  function trace(){
    const now=performance.now(),svg=$('ink');
    svg.replaceChildren();
    trails=trails.filter(list=>list.length&&now-list.at(-1).t<900);
    for(const list of trails){
      while(list.length&&now-list[0].t>=900)list.shift();
      if(list.length<2)continue;
      let path='M'+list[0].x+' '+list[0].y;
      for(let i=1;i<list.length-1;i++){
        const a=list[i],b=list[i+1];
        path+=' Q'+a.x+' '+a.y+' '+(a.x+b.x)/2+' '+(a.y+b.y)/2;
      }
      const p=document.createElementNS('http://www.w3.org/2000/svg','path');
      p.setAttribute('d',path+' L'+list.at(-1).x+' '+list.at(-1).y);
      p.setAttribute('opacity',Math.max(0,.84*(1-(now-list.at(-1).t)/900)));svg.append(p);
    }
    raf=trails.length?requestAnimationFrame(trace):0;
  }
  gestures.onpointerdown=e=>{
    if(e.button!==0||tool==='pointer')return;
    tell('');
    e.preventDefault();gestures.setPointerCapture(e.pointerId);
    moveState={x:e.clientX,y:e.clientY,dx,dy,scroll:canvas.scrollTop};
    if(tool==='laser'){points=[];laserPoint(e)}
  };
  gestures.onpointerenter=e=>{lastPoint=e;if(tool==='laser'&&!moveState)laserPoint(e)};
  gestures.onpointermove=e=>{
    lastPoint=e;
    if(tool==='laser')laserPoint(e);
    if(tool==='hand'&&moveState){if(!$('mosaic').hidden){canvas.scrollTop=moveState.scroll-(e.clientY-moveState.y);return}dx=moveState.dx+e.clientX-moveState.x;dy=moveState.dy+e.clientY-moveState.y;layout()}
  };
  gestures.onpointerup=gestures.onpointercancel=gestures.onlostpointercapture=()=>{moveState=null};
  gestures.onpointerleave=()=>{lastPoint=null;$('dot').style.display='none'};
  gestures.ondblclick=()=>{if(tool==='hand')restoreSize()};
  document.addEventListener('keydown',e=>{
    if(dialog.open||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    if($('magnify').matches(':popover-open')&&e.key===K.exit)return;
    if(e.target.closest('input,textarea,select,iframe,[contenteditable=true],[role=textbox]'))return;
    if(e.key===K.exit){
      if(focused&&fullDirectory){toggleSide();e.preventDefault()}
      else if(focused){focus();e.preventDefault()}
      else if(tool!=='pointer'){setTool('pointer');e.preventDefault()}
      else if(opened()&&(e.target===$('directory')||$('shelf').contains(e.target))){toggleSide();e.preventDefault()}
      else if(settingsOpen()){toggleSettings();e.preventDefault()}
      else if(opened()){toggleSide();e.preventDefault()}
      return;
    }
    const key=e.key.length===1?e.key.toUpperCase():e.key;
    if(key===K.keys&&!e.repeat){e.preventDefault();releaseTemporary();help();return}
    if(e.code===K.temporary){
      if(e.target.closest('button,a,summary'))return;
      e.preventDefault();
      if(!e.repeat&&tool!=='hand')setTool('hand',{temporary:true});
      return;
    }
    if(e.shiftKey&&key!==K.larger)return;
    if(key===K.larger||key==='='||key===K.smaller){e.preventDefault();adjust(key===K.smaller?-1:1);return}
    if(key===K.resetSize){e.preventDefault();restoreSize();return}
    if(!e.repeat&&heldFrom===null){
      if(key===K.hand||key===K.laser){e.preventDefault();toggleTool(key===K.hand?'hand':'laser');return}
      if(key===K.full){e.preventDefault();focus();return}
      if(key===K.directory){e.preventDefault();toggleSide();return}
      if(key===K.options&&hasSettings()){e.preventDefault();toggleSettings();return}
      if(key===K.reset&&!$('reset').hidden){e.preventDefault();reset();return}
    }
    if(mode==='flow'||ids().length<2)return;
    if(K.prev.includes(key)||K.next.includes(key)){
      e.preventDefault();turn(K.prev.includes(key)?-1:1);
    }
  });

  // Keep the live PRD mounted when switching views. The UI itself stays in this document.
  function loadPrd(){
    if(!hasPRD)return;
    if(!paper){
      paper=el('iframe');
      paper.id='paper';
      paper.title='需求正文';
      paper.referrerPolicy='no-referrer';
      paper.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
      $('reader').querySelector('.paper-viewport').append(paper);
    }
    paper.src=source.prd+'&reader';
  }
  $('less').onclick=()=>font(-1);$('more').onclick=()=>font(1);
  function font(delta){
    readerSize=Math.max(13,Math.min(22,readerSize+delta));
    paper.style.setProperty('--paper-scale',readerSize/16);
    $('less').disabled=readerSize===13;
    $('more').disabled=readerSize===22;
  }
  function zoomGrid(delta,e){
    if(e.timeStamp-wheelStamp>180||gridWheel*delta<0)gridWheel=0;
    wheelStamp=e.timeStamp;gridWheel+=delta;
    if(Math.abs(gridWheel)<62)return;
    const aim=Math.max(1,Math.min(limitCols(),columns()+Math.sign(gridWheel)));
    gridWheel=0;
    if(aim===columns())return;
    const rank=n=>{
      const a=n.getBoundingClientRect();
      return Math.max(0,a.left-e.clientX,e.clientX-a.right)**2+Math.max(0,a.top-e.clientY,e.clientY-a.bottom)**2
    }
    const imgs=[...mosaic.querySelectorAll('.sheet')];
    let at=0;
    for(let i=1;i<imgs.length;i++)if(rank(imgs[i])<rank(imgs[at]))at=i;
    const rect=imgs[at].getBoundingClientRect(),ry=(e.clientY-rect.top)/Math.max(rect.height,1);
    gridCols=aim;grid(false);
    const box=mosaic.querySelectorAll('.sheet')[at].getBoundingClientRect();
    canvas.scrollTop+=box.top+ry*box.height-e.clientY;gridScroll=canvas.scrollTop;
    if(moveState)moveState={...moveState,x:e.clientX,y:e.clientY,scroll:canvas.scrollTop};
  }
  gestures.addEventListener('wheel',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||!e.deltaY)return;
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
    if(tool==='hand'){
      e.preventDefault();
      if(inGrid()){zoomGrid(delta,e);return}
      const value=mag*Math.exp(-Math.max(-180,Math.min(180,delta))*.0015);
      zoomTo(Math.round(value*10000)/10000,e.clientX,e.clientY);
    }else if(inGrid()){
      e.preventDefault();canvas.scrollTop+=delta;
    }else if(tool==='laser'){
      // The presentation layer captures the mouse. Route the wheel to the pane under it.
      if(paper&&!$('reader').hidden&&e.clientX>=paper.getBoundingClientRect().left){
        e.preventDefault();
        paper.contentWindow.postMessage({type:'prd:scroll',deltaY:delta*16/readerSize},new URL(source.prd).origin);
        return;
      }
      const scrollable=document.elementsFromPoint(e.clientX,e.clientY).find(n=>
        canvas.contains(n)&&n.scrollHeight>n.clientHeight&&['auto','scroll'].includes(getComputedStyle(n).overflowY));
      if(scrollable){e.preventDefault();scrollable.scrollBy(0,delta)}
    }
  },{passive:false});
  const resize=new ResizeObserver(()=>layout());resize.observe(canvas);
  window.addEventListener('resize',()=>{
    if(!$('mosaic').hidden)draw(true);
    else{gridAnchor=null;layout();alignTree()}
  });
  function updateAddress(){
    const url=new URL(location.href);
    url.searchParams.set('view',mode);
    if(device===defaultSize)url.searchParams.delete('size');else url.searchParams.set('size',device);
    if(lang===defaultLanguage)url.searchParams.delete('lang');else url.searchParams.set('lang',lang);
    url.hash=encodeURIComponent(current.view);
    if(url.href!==location.href)history.replaceState(null,'',url);
  }
  function openAddress(){
    const search=new URLSearchParams(location.search);
    const requested=search.get('view');
    let id=location.hash.slice(1);
    try{id=decodeURIComponent(id)}catch{id=''}
    const target=scene(id)||cases[0];
    const board=requested==='tiles';
    mode=requested==='review'&&hasPRD?'review':requested==='flow'&&canFlow?'flow':
      board&&canTile?'tiles':'single';
    device=Object.hasOwn(sizes,search.get('size'))?search.get('size'):defaultSize;
    lang=Object.hasOwn(languages,search.get('lang'))?search.get('lang'):defaultLanguage;
    focused=false;
    fullDirectory=false;
    gridCols=0;gridScroll=0;gridAnchor=null;
    releaseAll();resetFit();
    current=target;
    const dock=$('dock').getBoundingClientRect();
    const [w,h]=current.size;
    settingsState.single??=(innerWidth-w*Math.min(1,dock.height/h))/2>=dock.right+12;
    draw(true);
  }
  window.addEventListener('hashchange',openAddress);
  openAddress();
}
