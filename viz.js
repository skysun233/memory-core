'use strict';

const byId = (id) => document.getElementById(id);
const canvas = byId('sky');
const ctx = canvas.getContext('2d');
const search = byId('search');
const chatFilter = byId('chat');
const kindFilter = byId('filter');
const personFilter = byId('person');
const layers = globalThis.MemoryLayers;
let lens = '';
const hints = {
  '':'同一颗星可属于多层 · 灰色为其他记录',
  work:'近 30 分钟与今天的群内任务', recent:'过去 7 天的消息',
  episode:'共同片段与有来源的对话', semantic:'事实与偏好 · 保留历史版本',
  feeling:'当时表达的情绪', self:'带发送标记的 Bot 原话',
  relation:'称呼、互动与回复对象', future:'约定与提醒 · 拖尾表示结果未知'
};
const buttons=new Map();
function chooseLayer(key) {
  lens=key;
  applyFilters(true);
}
for (const [key,name] of [['','全部'],...Object.entries(layers.labels)]) {
  const button=element('button','lens');
  button.setAttribute('data-layer',key);
  button.title=hints[key];
  const count=element('small');
  button.append(element('i','orb'),element('span','',name),count);
  button.addEventListener('click',()=>chooseLayer(key));
  buttons.set(key,{button,count});
  byId('layers').append(button);
}
const results = byId('results');
const source = byId('source');
const notice = byId('notice');
const number = new Intl.NumberFormat('zh-CN');
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' });
const month = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit' });
const kindNames = { statement: '陈述', question: '提问', agreement: '约定', preference: '偏好', fact: '事实', emotion: '情绪', correction: '纠错', self: '助手回复' };
const weightNames = ['琐碎', '普通', '重要', '永久'];
const colors = { scar: '#ffd187', high: '#ac9cff', regular: '#9ec8f4', archived: '#747991' };
const tau = Math.PI * 2;
const pageSize = 28;
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionKey = 'memory-core.galaxy.motion';
const frameInterval = 1000 / 30;

let groups = [];
let nodes = [];
let edges = [];
let visible = new Set();
let matches = [];
let selected = null;
let hovered = null;
let hoverPoint = null;
let returnTo = null;
let limit = pageSize;
let loadingId = 0;
let frame = 0;
let drag = null;
let width = 0;
let height = 0;
let dpr = 1;
let baseScale = 1;
let zoom = 1;
let offsetX = 0;
let offsetY = 0;
let centerX = 0;
let centerY = 0;
let sideView = false;
let camera = Galaxy.camera(false);
let depthSorted = [];
let motionChoice = readMotionChoice();
let motionEnabled = motionChoice ?? !motionPreference.matches;
let spin = 0;
let motionTime = 0;
let lastAnimationTime = null;
let lastPaintTime = -Infinity;
let dirty = true;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const strings = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
const validTime = (value) => Number.isFinite(value) && Math.abs(value) <= 8.64e15;
const formatNumber = (value) => number.format(value);

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}

function groupName(key, index, demo) {
  if (demo) return key;
  const group = key.startsWith('group:');
  const privateChat = key.startsWith('private:');
  return ((group && '群聊') || (privateChat && '私聊') || '会话') + ' ' + String(index + 1).padStart(2, '0');
}

function buildGraph(data, demo) {
  if (data?.version !== 2 || !data.chats || typeof data.chats !== 'object' || Array.isArray(data.chats)) {
    throw new Error('请选择 memory-core v2 的记忆 JSON 文件。');
  }

  const entries = Object.entries(data.chats);
  if (entries.some(([, chat]) => !Array.isArray(chat?.events))) {
    throw new Error('文件中的会话缺少事件列表。');
  }

  const nextGroups = entries.map(([key, chat], index) => {
    const group = { key, name: groupName(key, index, demo), nodes: [], versions: chat.facts };
    const view=layers.project(chat,{group:key.startsWith('group:'),viewer:true});
    const people=new Map();
    const byLayer=new Map();
    for (const layer of view.rows) {
      const event=layer.e;
      if (!event || event.removed || event.revoked || event.recalled || event.revokedAt || typeof event.text !== 'string' || !event.text.trim()) continue;
      const who = typeof event.who === 'string' ? event.who : '';
      const weight = clamp(Math.trunc(Number(event.weight) || 0), 0, 3);
      const tone = event.archived ? 'archived' : weight === 3 ? 'scar' : weight === 2 ? 'high' : 'regular';
      const at = validTime(event.at) ? event.at : null;
      const tokens = strings(event.tokens);
      const tags = strings(event.tags);
      const actor=layer.ok && (key.startsWith('private:')?'private':layer.actor);
      if(actor && !people.has(actor))people.set(actor,{group,number:people.size+1});
      const person=people.get(actor);
      if(person && !layer.self && (!person.name || event.at>person.at)) {
        person.name=who && !/^\d+$/.test(who)?who:'成员';
        person.at=event.at;
      }
      group.nodes.push({
        layer,person,
        group, event, who, weight, tone, at, tokens, tags, edges: [],
        searchable: [event.text, who, ...tokens, ...tags,layer.status,...layer.layers.map(k=>layers.labels[k])].join(' ').normalize('NFKC').toLowerCase(),
        x: 0, y: 0,
      });
      byLayer.set(layer,group.nodes.at(-1));
    }
    for(const node of group.nodes)node.parent=byLayer.get(node.layer.parent);
    group.people=[...people.values()];
    group.nodes.sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity));
    return group;
  }).filter((group) => group.nodes.length);

  const nextEdges = [];
  for (const group of nextGroups) {
    const terms = new Map();
    for (const node of group.nodes) {
      if(node.parent){
        const edge={a:node.parent,b:node,reply:true,terms:['直接回复']};
        node.edges.push(edge);
        node.parent.edges.push(edge);
        nextEdges.push(edge);
      }
      for (const term of new Set(node.tokens)) {
        if (term.length < 2 || /^\d+$/.test(term)) continue;
        if (!terms.has(term)) terms.set(term, []);
        terms.get(term).push(node);
      }
    }
    const orderedTerms = [...terms].sort((a, b) => a[1].length - b[1].length);
    for (const [term, members] of orderedTerms) {
      if (members.length < 2 || members.length > Math.max(6, Math.min(18, group.nodes.length / 6))) continue;
      for (let i = 1; i < members.length; i++) {
        const a = members[i - 1];
        const b = members[i];
        const existing = a.edges.find((edge) => edge.a === b || edge.b === b);
        if (existing) {
          existing.terms.push(term);
        } else if (a.edges.length < 6 && b.edges.length < 6) {
          const edge = { a, b, terms: [term] };
          a.edges.push(edge);
          b.edges.push(edge);
          nextEdges.push(edge);
        }
      }
    }
  }
  return { groups: nextGroups, edges: nextEdges };
}

function makeDemo() {
  const topics = [
    ['旅途与日常', ['海边', '胶片', '老街', '车站', '夜市', '公园', '灯塔', '日落', '地图'], [
      '把上次旅行的胶片洗出来了。海边那张日落最喜欢，想裱起来。',
      '答应下次去老街时，带一台相机给那家书店拍照。',
      '周末沿着海边走到灯塔，回程在夜市吃了一碗热面。'
    ], 93],
    ['阅读笔记', ['小说', '书架', '书店', '书单', '散文', '月亮', '作者'], [
      '整理了今年的书单，小说和散文放在不同的书架上。',
      '那家旧书店还在，窗边的位置适合读散文。'
    ], 42],
    ['创作手记', ['速写', '画材', '颜料', '草稿', '配色', '作品', '相机'], [
      '换成偏紫的配色后，草稿看起来安静了许多。',
      '今天试了新的颜料，准备把速写扫描存档。'
    ], 54],
    ['家与朋友', ['猫咪', '蛋糕', '生日', '咖啡', '露营', '火锅', '花店'], [
      '咪咪只肯睡在窗台。天晴的时候，窗台是它的专属位置。',
      '这次生日想简单一点，在家跟朋友一起吃火锅。'
    ], 38],
    ['项目对话', ['复盘', '测试', '检索', '原型', '设计', '交互', '发布'], [
      '把原型的交互流程画出来，下一次复盘逐个核对。',
      '导入和检索已经可以联调，明天继续补测试。'
    ], 47],
  ];
  const anchor = Date.now()-60000;
  const notes = ['留一条记录，方便之后找回来。', '先把这件事放进这周的清单。', '下次有空的时候再接着聊。'];
  const chats = Object.fromEntries(topics.map(([name, words, texts, count], group) => [name, {
    events: Array.from({ length: count }, (_, index) => ({
      at: anchor - (index===0?group*120000:(index * 1.7 + group * .23) * 86400000),
      id:'demo-'+index, speakerId:index%2?'east':'west',
      who: index%2?'陆遥':'林栀',
      kind: ['fact', 'preference', 'self', 'agreement', 'statement'][index % 5],
      text: index < texts.length ? texts[index] : words[index % words.length] + ' · ' + notes[index % notes.length],
      tokens: [words[index % words.length], words[(index * 3 + 1) % words.length]],
      tags: [name],
      weight: index % 9 === 0 ? 3 : index % 3 === 0 ? 2 : 1,
      freshness: clamp(1 - index / (count + 8), .15, 1),
      archived: index > count * .68 && index % 3 === 1,
      dueAt: index % 13 === 3 ? anchor + 86400000 * (1 + index % 3) : 0,
    })),
  }]));
  for(const [g,chat] of Object.values(chats).entries()){
    for(let i=2;i<chat.events.length;i+=5){
      const reply=chat.events[i],parent=chat.events[i-1];
      Object.assign(reply,{at:parent.at+42000,replyTo:parent.id,recipientId:parent.speakerId,who:'助手',
        tags:['来源:已发送'],verified:'sha256:'+'0'.repeat(64),speakerId:undefined});
      if(i===2)reply.text=['我明天帮你整理老街的照片。','我也喜欢窗边那一排座位。','这次一起试试深紫色吧。','我明天给你发蛋糕的配方。','我会帮你整理测试清单。'][g];
      if(i>2)parent.sharedMoment=true;
      if(i%10===7)Object.assign(chat.events[i-2],{kind:'emotion',text:'我很开心，'+chat.events[i-2].text});
    }
  }
  return { version: 2, chats };
}

function activeGroups() {
  return chatFilter.value === '' ? groups : groups.filter((group, index) => String(index) === chatFilter.value);
}

function projectGalaxy() {
  camera = Galaxy.camera(sideView, spin);
  for (const group of groups) {
    group.label = Galaxy.project(group.labelPoint, camera, group.label);
  }
  for (const node of depthSorted) Galaxy.project(node.point, camera, node);
  if (sideView) depthSorted.sort((a, b) => a.depth - b.depth);
}

function fitView() {
  if (!width || !height) return;
  const overview = Galaxy.bounds(camera);
  const group = chatFilter.value === '' ? null : groups[Number(chatFilter.value)];
  const box = group ? group.nodes.reduce((bounds, star) => ({
    left: Math.min(bounds.left, star.x - 36),
    right: Math.max(bounds.right, star.x + 36),
    top: Math.min(bounds.top, star.y - 32),
    bottom: Math.max(bounds.bottom, star.y + 32),
  }), {
    left: group.label.x - 50, right: group.label.x + 50,
    top: group.label.y - 40, bottom: group.label.y + 45,
  }) : overview;
  const side = width < 450 ? 18 : 42;
  baseScale = Math.min((width - side * 2) / (box.right - box.left), (height - 124) / (box.bottom - box.top));
  baseScale = clamp(baseScale, .05, 2.25);
  centerX = (box.left + box.right) / 2;
  centerY = (box.top + box.bottom) / 2;
  zoom = 1;
  offsetX = 0;
  offsetY = 0;
  updateZoom();
}
function queueFrame() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
}

function requestDraw() {
  dirty = true;
  queueFrame();
}

function canAnimate() {
  return motionEnabled && !document.hidden && width > 0 && height > 0 && nodes.length > 0
    && !drag && !selected && !lens && !personFilter.value && !chatFilter.value && !kindFilter.value && !search.value.trim();
}

function tick(time) {
  frame = 0;
  const moving = canAnimate();
  if (!moving) lastAnimationTime = null;
  if (dirty || (moving && time - lastPaintTime >= frameInterval)) {
    if (moving && lastAnimationTime != null) {
      const seconds = Math.min(.1, (time - lastAnimationTime) / 1000);
      motionTime += seconds;
      spin = (spin + seconds * .11) % tau;
      projectGalaxy();
      updateHovered();
    }
    if (moving) lastAnimationTime = time;
    lastPaintTime = time;
    dirty = false;
    updateMotionNotice();
    draw();
  }
  if (moving) queueFrame();
}

function readMotionChoice() {
  try {
    const choice = window.localStorage.getItem(motionKey);
    if (choice === 'play') return true;
    if (choice === 'pause') return false;
  } catch { /* Some local-file previews deny access to browser storage. */ }
  return null;
}

function setMotion(enabled, remember = false) {
  if (remember) {
    motionChoice = enabled;
    try {
      window.localStorage.setItem(motionKey, enabled ? 'play' : 'pause');
    } catch { /* The current page can still play if storage is unavailable. */ }
  }
  motionEnabled = enabled;
  lastAnimationTime = null;
  const button = byId('motion');
  button.textContent = enabled ? '暂停' : '播放';
  button.setAttribute('aria-label', enabled ? '暂停银河转动' : '播放银河转动');
  requestDraw();
}

function updateMotionNotice() {
  const notice = byId('motionNotice');
  const followingSystem = motionChoice == null && !motionEnabled && motionPreference.matches;
  const inspecting = motionEnabled && (selected || lens || personFilter.value || chatFilter.value || kindFilter.value || search.value.trim());
  const message = followingSystem ? '系统已关闭界面动画，点「播放」即可转动。'
    : inspecting ? '查看或筛选期间暂时停转。' : '';
  if (notice.textContent !== message) notice.textContent = message;
  if (notice.hidden !== !message) notice.hidden = !message;
}

function updateZoom() {
  byId('zoomLevel').value = Math.round(zoom * 100) + '%';
  byId('zoomOut').disabled = zoom <= .5;
  byId('zoomIn').disabled = zoom >= 6;
  requestDraw();
}

function view() {
  const scale = baseScale * zoom;
  return {
    scale,
    x: width / 2 + offsetX - centerX * scale,
    y: height / 2 + offsetY - centerY * scale,
  };
}

function scaleAt(value, x = width / 2, y = height / 2) {
  const next = clamp(value, .5, 6);
  offsetX = x - width / 2 - (x - width / 2 - offsetX) * next / zoom;
  offsetY = y - height / 2 - (y - height / 2 - offsetY) * next / zoom;
  zoom = next;
  updateZoom();
}

const glowSprites = new Map();
function glowSprite(color) {
  if (glowSprites.has(color)) return glowSprites.get(color);
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const paint = sprite.getContext('2d');
  const gradient = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, color);
  gradient.addColorStop(.25, color + '55');
  gradient.addColorStop(1, color + '00');
  paint.fillStyle = gradient;
  paint.fillRect(0, 0, 64, 64);
  glowSprites.set(color, sprite);
  return sprite;
}

function guideStars() {
  ctx.fillStyle = '#e3d9ff';
  for (let i = 0; i < 185; i++) {
    const x = ((i * 137.513 + 4) % 197) / 197 * width;
    const y = ((i * 86.418 + 7) % 193) / 193 * height;
    ctx.globalAlpha = .09 + (i % 8) * .026;
    const size = i % 13 === 0 ? 1.5 : .85;
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
}

function starSize(node, scale) {
  const size = node.tone === 'scar' ? 2.85 : node.tone === 'high' ? 1.97 : node.tone === 'archived' ? .94 : 1.29;
  return size * clamp(Math.sqrt(scale), .69, 1.60);
}

function drawLabels(current, x, y, scale) {
  const occupied = [];
  ctx.font = '600 11px Inter, "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (const group of current) {
    if (!group.visibleCount) continue;
    const sx = x + group.label.x * scale;
    const sy = y + group.label.y * scale;
    if (sx < -20 || sx > width + 20 || sy < 56 || sy > height - 45) continue;
    const labelWidth = ctx.measureText(group.name).width + 26;
    const right = sx < width - labelWidth - 26;
    const left = clamp(right ? sx + 14 : sx - labelWidth - 14, 10, width - labelWidth - 10);
    const top = [sy - 22, sy + 11, sy - 45].find((candidate) =>
      candidate > 62 && candidate < height - 57 && !occupied.some((area) =>
        left < area.x + area.w + 4 && left + labelWidth + 4 > area.x
        && candidate < area.y + 24 && candidate + 24 > area.y
      )
    );
    if (top == null) continue;
    occupied.push({ x: left, y: top, w: labelWidth });

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(right ? left : left + labelWidth, top + 10);
    ctx.strokeStyle = group.accent + '8b';
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(left, top, labelWidth, 20, 6);
    ctx.fillStyle = '#0e1226e8';
    ctx.fill();
    ctx.strokeStyle = group.accent + '63';
    ctx.stroke();
    ctx.fillStyle = group.accent;
    ctx.fillRect(left + 7, top + 9, 3, 3);
    ctx.fillStyle = '#ebe9ff';
    ctx.fillText(group.name, left + 15, top + 10.5);
  }
}

function draw() {
  if (!width || !height) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  guideStars();

  const current = activeGroups();
  const displayed = new Set(current);
  const { x, y, scale } = view();
  const focus = hovered || selected;
  const muted = matches.length < nodes.length;
  Galaxy.drawBackground(ctx, camera, x, y, scale, muted);

  if (byId('lines').getAttribute('aria-pressed') === 'true') {
    for (const style of ['term','reply','focus']) {
      ctx.beginPath();
      for (const { a, b, reply } of edges) {
        if (!visible.has(a) || !visible.has(b)) continue;
        if ((a===focus || b===focus?'focus':reply?'reply':'term')!==style) continue;
        const ax = x + a.x * scale, ay = y + a.y * scale;
        const bx = x + b.x * scale, by = y + b.y * scale;
        if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > width || Math.max(ay, by) < 0 || Math.min(ay, by) > height) continue;
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.strokeStyle = style==='focus' ? '#ffd58ce0' : style==='reply'?'#70ffdab0':'#98a5e92d';
      ctx.lineWidth = style==='focus'?1.4:style==='reply'?1:.58;
      ctx.stroke();
    }
  }

  for (const node of depthSorted) {
    if (!displayed.has(node.group)) continue;
    const sx = x + node.x * scale, sy = y + node.y * scale;
    if (sx < -16 || sx > width + 16 || sy < -16 || sy > height + 16) continue;
    const matched = visible.has(node);
    const color = layers.colors[lens || node.layer.primary] || '#858fad';
    const r = starSize(node, scale);
    const freshness = Number.isFinite(node.event.freshness) ? clamp(node.event.freshness, 0, 1) : .6;
    const nearSide = sideView ? clamp(1 + node.depth / 1600, .82, 1.14) : 1;
    const twinkle = .93 + Math.sin(motionTime * node.twinkleRate + node.twinklePhase) * .07;
    const alpha = (node.tone === 'archived' ? .78 : (.70 + .30 * freshness) * twinkle) * nearSide;
    ctx.globalAlpha = matched ? Math.min(1, alpha) : .13;
    if(matched && node.layer.status?.includes('未知')){
      const angle=Math.atan2(node.y,node.x)+.7;
      const length=4*r+4*Math.sin(motionTime*1.7+node.twinklePhase);
      ctx.beginPath();
      ctx.moveTo(sx,sy);
      ctx.lineTo(sx+Math.cos(angle)*length,sy+Math.sin(angle)*length);
      ctx.strokeStyle=layers.colors.future+'ae';
      ctx.lineWidth=1.5;ctx.stroke();
    }
    if(matched && node.layer.layers.includes('feeling')){
      const halo=r*8;
      ctx.drawImage(glowSprite(layers.colors.feeling),sx-halo,sy-halo,halo*2,halo*2);
    }
    if (matched && node.tone !== 'archived') {
      const glow = r * (node.tone === 'scar' ? 5.2 : 4.0);
      ctx.drawImage(glowSprite(color), sx - glow, sy - glow, glow * 2, glow * 2);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, tau);
    ctx.fill();
    if (node.tone === 'scar' && matched) {
      ctx.fillStyle = '#fff4dc';
      ctx.fillRect(sx - r * 2.08, sy - .35, r * 4.16, .7);
      ctx.fillRect(sx - .35, sy - r * 2.08, .7, r * 4.16);
    }
  }

  ctx.globalAlpha = 1;
  if (byId('labels').getAttribute('aria-pressed') === 'true') drawLabels(current, x, y, scale);
  for (const node of new Set([selected, hovered])) {
    if (!node || !visible.has(node)) continue;
    const sx = x + node.x * scale, sy = y + node.y * scale;
    const radius = starSize(node, scale) + 6;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, tau);
    ctx.strokeStyle = node === selected ? '#ffe4ba' : '#dfd7ffdb';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (node === selected) {
      ctx.beginPath();
      ctx.arc(sx, sy, radius + 5, 0, tau);
      ctx.strokeStyle = '#ffe4ba66';
      ctx.stroke();
    }
  }
}
function makeRecord(node, relatedTerm) {
  const button = element('button', 'record');
  button.type = 'button';
  const body = element('span', 'record-body', node.event.text);
  const meta = element('span', 'record-meta');
  const dot = element('span', 'orb');
  dot.setAttribute('data-layer',lens||node.layer.primary||'other');
  dot.setAttribute('aria-hidden', 'true');
  meta.append(dot, element('span', '', relatedTerm || [node.who || '未知发言人', node.group.name].join(' · ')));
  if (node.at != null) meta.append(element('time', '', shortDate.format(node.at)));
  button.append(body, meta);
  button.addEventListener('click', () => openRecord(node, relatedTerm ? returnTo : button, true));
  return button;
}

function renderList() {
  const fragment = document.createDocumentFragment();
  for (const node of matches.slice(0, limit)) fragment.append(makeRecord(node));
  if (!matches.length) fragment.append(element('p', 'empty', nodes.length ? '没有符合条件的记忆。' : '这个文件没有可展示的记忆。'));
  if (matches.length > limit) {
    const more = element('button', 'more', '加载更多');
    more.type = 'button';
    more.addEventListener('click', () => {
      const firstNew = limit;
      limit += pageSize;
      renderList();
      results.children[firstNew]?.focus();
    });
    fragment.append(more);
  }
  results.replaceChildren(fragment);
}

function renderMetrics() {
  let min = Infinity;
  let max = -Infinity;
  let archived = 0;
  let chats = 0;
  for (const group of groups) if (group.visibleCount) chats++;
  for (const node of matches) {
    if (node.at != null) {
      min = Math.min(min, node.at);
      max = Math.max(max, node.at);
    }
    if (node.tone === 'archived') archived++;
  }
  byId('total').textContent = formatNumber(matches.length);
  byId('chatCount').textContent = formatNumber(chats);
  byId('activity').textContent = formatNumber(matches.length - archived) + ' / ' + formatNumber(archived);
  byId('range').textContent = min === Infinity ? '—' : month.formatRange(min, max);
  byId('mapEmpty').hidden = Boolean(matches.length);
}

function updatePeople() {
  const people=activeGroups().flatMap(g=>g.people);
  personFilter.replaceChildren(new Option('全部成员',''),...people.map(p=>new Option(
    (p.name||'成员')+' · '+p.group.name+' #'+p.number,p.key)));
  personFilter.value='';
}
function applyFilters(refit = false) {
  const words = search.value.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const active = new Set(activeGroups());
  const counts=new Map([...buttons.keys()].map(k=>[k,0]));
  for (const group of groups) group.visibleCount = 0;
  matches = nodes.filter((node) => {
    if(personFilter.value && node.person?.key!==personFilter.value)return false;
    if (!active.has(node.group) || !words.every((word) => node.searchable.includes(word))) return false;
    if (kindFilter.value === 'active' && node.event.archived) return false;
    if (kindFilter.value === 'archived' && !node.event.archived) return false;
    if (kindFilter.value === 'important' && node.weight < 2) return false;
    if (kindFilter.value === 'due' && !(node.event.dueAt > 0 && validTime(node.event.dueAt))) return false;
    counts.set('',counts.get('')+1);
    for(const k of node.layer.layers)counts.set(k,counts.get(k)+1);
    if(lens && !node.layer.layers.includes(lens))return false;
    node.group.visibleCount++;
    return true;
  });
  visible = new Set(matches);
  if (selected) closeRecord(false);
  hoverPoint = null;
  updateHovered();
  for(const [key,{button,count}] of buttons){
    count.textContent=formatNumber(counts.get(key));
    button.setAttribute('aria-pressed',String(lens===key));
  }
  byId('mapTitle').textContent=lens?layers.labels[lens]+'记忆':'银河视图';
  byId('graphHint').textContent=hints[lens];
  byId('listTitle').textContent = personFilter.value?'成员时间线':lens?layers.labels[lens]+'记忆':
    words.length || chatFilter.value || kindFilter.value ? '筛选结果' : '最近记忆';
  byId('matchCount').textContent = formatNumber(matches.length) + ' 条';
  limit = pageSize;
  renderList();
  results.scrollTop = 0;
  renderMetrics();
  if (refit) fitView();
  requestDraw();
}

function findStar(x, y) {
  const current = view();
  let nearest = null;
  let distance = 13;
  for (const node of matches) {
    const d = Math.hypot(x - (current.x + node.x * current.scale), y - (current.y + node.y * current.scale));
    if (d < distance) {
      nearest = node;
      distance = d;
    }
  }
  return nearest;
}

function updateHovered() {
  const next = hoverPoint ? findStar(hoverPoint.x, hoverPoint.y) : null;
  if (next === hovered) return false;
  hovered = next;
  canvas.classList.toggle('over-node', Boolean(next));
  return true;
}

function locate(node) {
  const scale = baseScale * zoom;
  offsetX = (centerX - node.x) * scale;
  offsetY = (centerY - node.y) * scale;
  requestDraw();
}

function openRecord(node, trigger, locateStar) {
  if (!visible.has(node)) return;
  selected = node;
  returnTo = trigger;
  byId('browse').hidden = true;
  byId('detail').hidden = false;
  const event = node.event;
  byId('detailMeta').textContent = [node.group.name, node.at == null ? '时间未知' : dateTime.format(node.at)].join(' · ');
  byId('detailTitle').textContent = node.who || '未知发言人';
  byId('badges').replaceChildren(...node.layer.layers.map(k=>{
    const badge=element('button','badge',layers.labels[k]);
    badge.setAttribute('data-layer',k);
    badge.addEventListener('click',()=>chooseLayer(k));
    return badge;
  }));
  byId('timeline').hidden=!node.person;
  if(node.person)byId('timeline').textContent='查看 '+(node.person.name||'成员')+' #'+node.person.number+' 的时间线 →';
  byId('detailText').textContent = event.text;
  const items = [
    ['来源',healthSource.demo?'演示数据':node.layer.origin],
    ['类型', Object.hasOwn(kindNames, event.kind) ? kindNames[event.kind] : '其他'],
    ['权重', weightNames[node.weight]],
    ['鲜活度', Number.isFinite(event.freshness) ? Math.round(clamp(event.freshness, 0, 1) * 100) + '%' : '—'],
    ['状态', event.archived ? '已归档' : '活跃'],
  ];
  if(node.layer.status)items.push(['约定状态',node.layer.status]);
  if(node.layer.expired)items.push(['有效性','历史版本']);
  if(node.parent)items.push(['回复对象',node.parent.who||'已关联成员']);
  if(event.repeatCount>1)items.push(['合并复读',formatNumber(event.repeatCount)+' 次']);
  if (event.hits > 0) items.push(['回忆次数', formatNumber(event.hits)]);
  if (event.dueAt > 0 && validTime(event.dueAt)) items.push(['到期时间', dateTime.format(event.dueAt)]);
  if (event.version > 1) items.push(['事实版本', '第 ' + event.version + ' 版']);
  if (node.tags.length) items.push(['标签', node.tags.join('、')]);
  byId('detailStats').replaceChildren(...items.map(([key, value]) => {
    const cell = element('div');
    cell.append(element('dt', '', key), element('dd', '', value));
    return cell;
  }));
  const facts = node.group.versions;
  const versions = event.factId && facts && Object.hasOwn(facts, event.factId) && Array.isArray(facts[event.factId])
    ? facts[event.factId].filter((version) => typeof version?.text === 'string' && !version.removed &&
        (!version.eventId || node.group.nodes.some(n=>n.event.id===version.eventId && n.person===node.person))).slice(-6).reverse()
    : [];
  byId('versions').replaceChildren(...versions.map((version) => {
    const item = element('li');
    if (validTime(version.at)) item.append(element('time', '', dateTime.format(version.at)));
    item.append(element('span', '', version.text));
    return item;
  }));
  byId('versionsSection').hidden = versions.length < 2;
  const neighbors = node.edges.map((edge) => [edge.a === node ? edge.b : edge.a, edge.terms.join('、')])
    .filter(([neighbor]) => visible.has(neighbor)).slice(0, 6);
  byId('related').replaceChildren(...neighbors.map(([neighbor, terms]) => makeRecord(neighbor, terms)));
  byId('relatedSection').hidden = !neighbors.length;
  byId('detail').querySelector('.detail-scroll').scrollTop = 0;
  if (locateStar) locate(node);
  byId('detailTitle').focus({ preventScroll: true });
  if (width <= 716 && byId('detailTitle').getBoundingClientRect().bottom > window.innerHeight) {
    byId('detailTitle').scrollIntoView({ block: 'nearest' });
  }
  requestDraw();
}

function closeRecord(restoreFocus = true) {
  selected = null;
  byId('detail').hidden = true;
  byId('browse').hidden = false;
  if (restoreFocus) (returnTo?.isConnected ? returnTo : search).focus({ preventScroll: true });
  returnTo = null;
  requestDraw();
}

let healthSource;
byId('health-open').addEventListener('click',()=>{
  if (!healthSource || !globalThis.memoryHealth) return;
  const {total,linked,media,counts}=globalThis.memoryHealth(healthSource.data);
  byId('health-summary').textContent=(healthSource.demo?'演示数据':'已加载文件')+' · '+formatNumber(total)+' 条记录 · '+formatNumber(linked)+' 条完整回复关联 · '+formatNumber(media)+' 条媒体索引';
  const labels={member:'群消息缺少成员',source:'来源或发送编号不全',recipient:'自忆缺少接收人',unlinked:'群内自忆未关联原消息',
    broken:'原消息缺失或撤回',conflict:'回复双方信息不符',duplicate:'消息编号重复',outdated:'同一事实有多个有效版本',revoked:'撤回标记与有效记录冲突',scope:'引用指向其他会话'};
  const list=byId('health-counts');
  list.replaceChildren();
  for(const [key,label] of Object.entries(labels)){
    const title=document.createElement('dt'), value=document.createElement('dd');
    title.textContent=label;
    value.textContent=formatNumber(counts[key]);
    if(counts[key])value.setAttribute('data-review','');
    list.append(title,value);
  }
  byId('health').showModal();
});
function setData(data, demo) {
  const graph = buildGraph(data, demo);
  healthSource={data,demo};
  groups = graph.groups;
  edges = graph.edges;
  nodes = groups.flatMap((group) => group.nodes).sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity));
  depthSorted = [...nodes];
  Galaxy.layout(groups);
  projectGalaxy();
  const all = new Option('全部会话', '');
  chatFilter.replaceChildren(all, ...groups.map((group, index) => new Option(group.name + ' · ' + formatNumber(group.nodes.length), index)));
  chatFilter.value = '';
  lens='';
  groups.forEach((g,i)=>g.people.forEach(p=>{p.key=i+'-'+p.number}));
  updatePeople();
  search.value = '';
  kindFilter.value = '';
  source.textContent = demo ? '演示数据' : '本地记忆';
  source.toggleAttribute('data-local', !demo);
  applyFilters(true);
}

function coordinates(event) {
  const box = canvas.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || drag) return;
  const [x, y] = coordinates(event);
  drag = { id: event.pointerId, x, y, ox: offsetX, oy: offsetY, moved: false };
  canvas.setPointerCapture(event.pointerId);
  lastAnimationTime = null;
});

canvas.addEventListener('pointermove', (event) => {
  const [x, y] = coordinates(event);
  if (drag) {
    if (drag.id !== event.pointerId) return;
    if (Math.hypot(x - drag.x, y - drag.y) > 4) drag.moved = true;
    if (drag.moved) {
      canvas.classList.add('dragging');
      hoverPoint = null;
      updateHovered();
      offsetX = drag.ox + x - drag.x;
      offsetY = drag.oy + y - drag.y;
      requestDraw();
    }
    return;
  }
  hoverPoint = event.pointerType === 'touch' ? null : { x, y };
  if (updateHovered()) requestDraw();
});

canvas.addEventListener('pointerup', (event) => {
  if (drag?.id !== event.pointerId) return;
  if (!drag.moved) {
    const next = findStar(...coordinates(event));
    if (next) openRecord(next, canvas, false);
  }
  drag = null;
  canvas.classList.remove('dragging');
  requestDraw();
});

canvas.addEventListener('lostpointercapture', () => {
  drag = null;
  canvas.classList.remove('dragging');
  requestDraw();
});
canvas.addEventListener('pointerleave', () => {
  hoverPoint = null;
  if (updateHovered()) requestDraw();
});
canvas.addEventListener('wheel', (event) => {
  if (event.ctrlKey) return;
  event.preventDefault();
  scaleAt(zoom * (event.deltaY < 0 ? 1.13 : 1 / 1.13), ...coordinates(event));
}, { passive: false });

canvas.addEventListener('keydown', (event) => {
  if (event.key === 'Home') fitView();
  else if (event.key === '+' || event.key === '=') scaleAt(zoom * 1.25);
  else if (event.key === '-') scaleAt(zoom / 1.25);
  else if (event.key === 'ArrowLeft') offsetX += 38;
  else if (event.key === 'ArrowRight') offsetX -= 38;
  else if (event.key === 'ArrowUp') offsetY += 38;
  else if (event.key === 'ArrowDown') offsetY -= 38;
  else return;
  event.preventDefault();
  requestDraw();
});

for (const id of ['lines', 'labels']) {
  const button = byId(id);
  button.addEventListener('click', () => {
    button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
    requestDraw();
  });
}
byId('zoomOut').addEventListener('click', () => scaleAt(zoom / 1.25));
byId('zoomIn').addEventListener('click', () => scaleAt(zoom * 1.25));
byId('fit').addEventListener('click', fitView);
byId('motion').addEventListener('click', () => {
  setMotion(!motionEnabled, true);
});
byId('sideView').addEventListener('click', () => {
  sideView = !sideView;
  byId('sideView').setAttribute('aria-pressed', sideView);
  hoverPoint = null;
  updateHovered();
  projectGalaxy();
  fitView();
  if (selected) locate(selected);
});
byId('back').addEventListener('click', () => closeRecord());
byId('locate').addEventListener('click', () => { if (selected) locate(selected); });
search.addEventListener('input', () => applyFilters());
chatFilter.addEventListener('change', () => {updatePeople();applyFilters(true)});
personFilter.addEventListener('change',()=>applyFilters(true));
byId('timeline').addEventListener('click',()=>{
  if(!selected?.person)return;
  personFilter.value=selected.person.key;
  lens='';search.value='';kindFilter.value='';
  applyFilters(true);
});
kindFilter.addEventListener('change', () => applyFilters());
byId('exploreTitle').closest('aside').addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && selected && event.target !== search) closeRecord();
});

motionPreference.addEventListener('change', (event) => {
  if (motionChoice == null) setMotion(!event.matches);
});
document.addEventListener('visibilitychange', () => {
  lastAnimationTime = null;
  if (document.hidden) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  } else {
    requestDraw();
  }
});

const fileInput = byId('file');
byId('import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  const id = ++loadingId;
  notice.hidden = true;
  try {
    const raw = await file.text();
    if (id !== loadingId) return;
    setData(JSON.parse(raw.replace(/^\uFEFF/, '')), false);
  } catch (error) {
    if (id !== loadingId) return;
    notice.textContent = error instanceof SyntaxError ? '导入失败，所选文件不是有效的 JSON。' : '导入失败。' + error.message;
    notice.hidden = false;
  }
});

new ResizeObserver(() => {
  const rect = canvas.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  dpr = Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  fitView();
}).observe(canvas);

setMotion(motionEnabled);
setData(makeDemo(), true);
// A localhost server can open the adjacent store automatically. File URLs use the picker.
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  const id = loadingId;
  fetch('data/memory-core.json', { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Store unavailable');
      return response.json();
    })
    .then((data) => { if (id === loadingId) setData(data, false); })
    .catch(() => {});
}

