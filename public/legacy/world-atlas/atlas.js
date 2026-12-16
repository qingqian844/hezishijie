import {validateCatalog} from './catalogue.js?v=video-139';
const directions={boxSchool:'从盒子广场的绿箭头进入',illusionSwamp:'从干巴巴湿地的绿箭头进入',gravelDesert:'从火焰山的绿箭头进入',deepSea:'戴上鲨鱼帽，从土鱼沟左下角进入',jurassicForest:'乘哒哒号抵达海滩，点击绿箭头进入'};

const get = id => document.getElementById(id);
const el = Object.fromEntries(['sceneTab','characterTab','atlasSearch','catalogPanel','catalogHint','catalogGrid','catalogCount','loadingStatus','reloadCatalog','emptyStatus','atlasDetail','detailTitle','detailPicture','pictureStatus','retryPicture','detailDescription','previousEntry','nextEntry','appearanceLabel','appearanceChoice','closeDetail','returnGame'].map(id => [id,get(id)]));
let catalogue = null, tab = 'scenes', filtered = [], selected = -1, variant = 0;
let opener = null, catalogEpoch = 0, pictureEpoch = 0, request = null, pageClosed = false;

function make(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}
function currentRows() { return catalogue ? catalogue[tab] : []; }
function pictureFor(row, appearance = 0) { return tab === 'scenes' ? row : row.variants[appearance]; }
function addThumbnail(holder, picture, name) {
  if (picture.crop === 'left-half') {
    const crop = make('span','sprite-portrait'); crop.setAttribute('role','img'); crop.setAttribute('aria-label',name);
    crop.style.backgroundImage = 'url("' + picture.src + '")'; holder.append(crop); return;
  }
  const image = make('img'); image.alt = name; image.loading = 'lazy'; image.decoding = 'async'; image.draggable = false;
  image.addEventListener('error', () => { if (!image.isConnected) return; image.hidden = true; holder.append(make('span','thumb-error','画面暂未加载')); }, {once:true});
  if (picture.reflected) image.classList.add('atlas-reflected');
  image.src = picture.src; holder.append(image);
}
function filterRows() {
  if (!catalogue) return;
  const query = el.atlasSearch.value.trim().toLocaleLowerCase();
  filtered = currentRows().filter(row => row.name.toLocaleLowerCase().includes(query));
  el.catalogGrid.replaceChildren(); el.catalogGrid.dataset.kind = tab;
  filtered.forEach((row,index) => {
    const button = make('button','catalog-card'); button.type = 'button'; button.setAttribute('aria-label','查看' + row.name + (tab === 'scenes' ? '画面' : '造型'));
    const media = make('span','card-media'); addThumbnail(media,pictureFor(row),row.name);
    button.append(media,make('span','card-name',row.name),make('span','card-note',tab === 'scenes' ? row.status === 'mirror' ? '从'+row.mirrorFromName+'的镜子进入' : '隐卫探险 · 绿站点' : row.variants.length > 1 ? row.variants.length + '种造型' : '经典角色'));
    button.addEventListener('click', () => openDetail(index,button)); el.catalogGrid.append(button);
  });
  el.emptyStatus.hidden = filtered.length !== 0;
  el.catalogCount.textContent = tab === 'scenes' ? catalogue.scenes.length+'处风景' : catalogue.characters.length+'位角色 · '+catalogue.sourceRecordCount+'种造型';
}
function changeTab(next, focus = false) {
  if (!['scenes','characters'].includes(next)) return;
  closeDetail(false); tab = next; el.atlasSearch.value = '';
  const scene = tab === 'scenes';
  el.sceneTab.setAttribute('aria-selected',String(scene)); el.characterTab.setAttribute('aria-selected',String(!scene));
  el.sceneTab.tabIndex = scene ? 0 : -1; el.characterTab.tabIndex = scene ? -1 : 0;
  el.catalogPanel.setAttribute('aria-labelledby',scene ? 'sceneTab' : 'characterTab');
  el.catalogHint.textContent = scene ? '六处反转场景从镜子进入，五处探险场景可在地图上找到绿色站点。' : '收录老朋友的经典造型，场景中的角色保持原样。';
  filterRows(); el.catalogPanel.scrollTop = 0;
  if (focus) (scene ? el.sceneTab : el.characterTab).focus();
}
function renderPicture() {
  const row = filtered[selected]; if (!row || el.atlasDetail.hidden) return;
  const token = ++pictureEpoch, picture = pictureFor(row,variant);
  el.detailPicture.replaceChildren(); el.detailPicture.dataset.kind = tab; el.retryPicture.hidden = true; el.retryPicture.disabled = true;
  el.pictureStatus.textContent = '画面载入中…';
  const image = make('img'); image.alt = row.name; image.draggable = false;
  const current = () => !pageClosed && !el.atlasDetail.hidden && token === pictureEpoch && image.isConnected;
  image.addEventListener('load', () => { if (!current()) return; el.pictureStatus.textContent = ''; }, {once:true});
  image.addEventListener('error', () => { if (!current()) return; image.hidden = true; el.pictureStatus.textContent = '画面暂未加载，请重试。'; el.retryPicture.hidden = false; el.retryPicture.disabled = false; }, {once:true});
  if (picture.crop === 'left-half') {
    const crop = make('div','sprite-detail'); crop.append(image); el.detailPicture.append(crop); image.className = 'atlas-sprite-sheet';
  } else el.detailPicture.append(image);
  if (picture.reflected) image.classList.add('atlas-reflected');
  image.src = picture.src;
}
function renderDetail() {
  const row = filtered[selected]; if (!row) return;
  el.detailTitle.textContent = row.name;
  el.detailDescription.textContent = tab === 'scenes' ? row.status === 'mirror' ? '前往'+row.mirrorFromName+'，点击镜子进入这个反转场景。'+(row.reflected?'（使用现有场景的镜像底图）':'') : directions[row.id]+'。点击路牌选择关卡，点击守卫可单独切磋。' : '收录经典角色造型，暂未追加新的任务或交互。';
  el.appearanceChoice.replaceChildren();
  if (tab === 'characters') row.variants.forEach((picture,index) => {
    const option = make('option','',picture.label); option.value = String(index); el.appearanceChoice.append(option);
  });
  el.appearanceLabel.hidden = tab !== 'characters' || row.variants.length < 2;
  el.appearanceChoice.value = String(variant);
  el.previousEntry.disabled = filtered.length < 2; el.nextEntry.disabled = filtered.length < 2;
  renderPicture();
}
function openDetail(index, from) {
  if (!filtered[index] || pageClosed) return;
  opener = from; selected = index; variant = 0; el.atlasDetail.hidden = false;
  get('atlasApp').inert = true;
  renderDetail(); el.closeDetail.focus();
}
function closeDetail(restore = true) {
  ++pictureEpoch; const previous = opener; opener = null; selected = -1; variant = 0;
  el.atlasDetail.hidden = true; el.detailPicture.replaceChildren();
  get('atlasApp').inert = false;
  if (restore && previous?.isConnected) previous.focus();
}
function moveEntry(offset) {
  if (el.atlasDetail.hidden || filtered.length < 2) return;
  selected = (selected + offset + filtered.length) % filtered.length; variant = 0;
  opener = el.catalogGrid.children[selected]; renderDetail();
}
function returnGame() {
  if (window.parent !== window) window.parent.postMessage({type:'box-world-close-game'},location.origin);
}
async function loadCatalog() {
  if (pageClosed) return;
  request?.abort(); request = new AbortController(); const token = ++catalogEpoch;
  el.loadingStatus.hidden = false; el.loadingStatus.textContent = '正在打开图鉴…'; el.reloadCatalog.hidden = true; el.reloadCatalog.disabled = true; el.catalogPanel.setAttribute('aria-busy','true');
  try {
    const response = await fetch('catalog.json?v=video-139',{credentials:'omit',cache:'no-cache',signal:request.signal});
    if (!response.ok) throw new Error('Catalogue unavailable');
    const data = validateCatalog(await response.json());
    if (pageClosed || token !== catalogEpoch) return;
    catalogue = data; el.loadingStatus.hidden = true; changeTab(tab);
  } catch (error) {
    if (pageClosed || token !== catalogEpoch) return;
    el.loadingStatus.textContent = '图鉴暂时无法打开，请重试。'; el.reloadCatalog.hidden = false; el.reloadCatalog.disabled = false;
  } finally {
    if (!pageClosed && token === catalogEpoch) el.catalogPanel.setAttribute('aria-busy','false');
  }
}
el.sceneTab.addEventListener('click',() => changeTab('scenes'));
el.characterTab.addEventListener('click',() => changeTab('characters'));
[el.sceneTab,el.characterTab].forEach(button => button.addEventListener('keydown',event => {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault(); changeTab(event.key === 'Home' ? 'scenes' : event.key === 'End' ? 'characters' : tab === 'scenes' ? 'characters' : 'scenes',true);
}));
el.atlasSearch.addEventListener('input',filterRows);
el.reloadCatalog.addEventListener('click',loadCatalog);
el.closeDetail.addEventListener('click',() => closeDetail());
el.previousEntry.addEventListener('click',() => moveEntry(-1));
el.nextEntry.addEventListener('click',() => moveEntry(1));
el.retryPicture.addEventListener('click',renderPicture);
el.appearanceChoice.addEventListener('change',() => {
  const choice = Number(el.appearanceChoice.value);
  if (tab === 'characters' && Number.isSafeInteger(choice) && choice >= 0 && choice < filtered[selected]?.variants.length) { variant = choice; renderPicture(); }
});
el.returnGame.addEventListener('click',returnGame); el.returnGame.hidden = window.parent === window;
document.addEventListener('keydown',event => {
  if (el.atlasDetail.hidden) { if (event.key === 'Escape') returnGame(); return; }
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeDetail(); return; }
  if (event.target.tagName !== 'SELECT' && ['ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); moveEntry(event.key === 'ArrowLeft' ? -1 : 1); return; }
  if (event.key !== 'Tab') return;
  const focusable = Array.from(el.atlasDetail.querySelectorAll('button,select')).filter(node => !node.disabled && !node.hidden && !node.closest('[hidden]'));
  const first = focusable[0], last = focusable[focusable.length-1]; if (!first) return;
  if (event.shiftKey && (document.activeElement === first || !el.atlasDetail.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || !el.atlasDetail.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
});
window.addEventListener('pagehide',() => { pageClosed = true; ++catalogEpoch; ++pictureEpoch; request?.abort(); closeDetail(false); });
window.addEventListener('pageshow',event => {
  if (!event.persisted) return;
  pageClosed = false;
  if (!catalogue) { loadCatalog(); return; }
  el.loadingStatus.hidden = true; el.reloadCatalog.hidden = true; el.reloadCatalog.disabled = true;
  el.catalogPanel.setAttribute('aria-busy','false'); filterRows();
  if (el.atlasDetail.contains(document.activeElement)) (el.catalogGrid.children[0] || (tab === 'scenes' ? el.sceneTab : el.characterTab)).focus();
});
loadCatalog();
