import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const css = fs.readFileSync(new URL('./viz.css', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('./viz.html', import.meta.url), 'utf8');
const galaxy = fs.readFileSync(new URL('./galaxy.js', import.meta.url), 'utf8');
const script = fs.readFileSync(new URL('./viz.js', import.meta.url), 'utf8');

function createViewer({ reduceMotion = true, storage = new Map() } = {}) {
  let focused;
  let resize;
  let frame;
  let arcs = 0;
  const size = { width: 1020, height: 620, top: 0, left: 0, bottom: 620 };
  const context = new Proxy({
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: (label) => ({ width: label.length * 10 }),
    arc(...args) {
      assert.ok(args.every(Number.isFinite));
      arcs++;
    },
  }, { get(target, property) { return target[property] || (() => {}); } });

  class Node {
    constructor(tagName = '') {
      this.tagName = tagName;
      this.children = [];
      this.listeners = new Map();
      this.attributes = new Map();
      this.classList = { toggle() {}, add() {}, remove() {} };
      this.hidden = false;
      this.isConnected = true;
      this.value = '';
      this.textContent = '';
    }
    append(...items) {
      this.children.push(...items.flatMap((item) => item.tagName === '#fragment' ? item.children : [item]));
    }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    toggleAttribute(key, active) {
      if (active) this.attributes.set(key, '');
      else this.attributes.delete(key);
    }
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    dispatch(type, event = {}) { return this.listeners.get(type)?.(event); }
    getContext() { return context; }
    getBoundingClientRect() { return { ...size }; }
    setPointerCapture() {}
    querySelector() { return new Node(); }
    closest() { return new Node(); }
    focus() { focused = this; }
    scrollIntoView() {}
    set innerHTML(value) { throw new Error('Unexpected HTML insertion: ' + value); }
  }

  const elements = new Map([...html.matchAll(/\bid="(.*?)"/g)].map(([, id]) => [id, new Node()]));
  const get = (id) => {
    assert.ok(elements.has(id), 'Missing required markup: ' + id);
    return elements.get(id);
  };
  get('lines').setAttribute('aria-pressed', 'true');
  get('labels').setAttribute('aria-pressed', 'true');
  const preference = Object.assign(new Node(), { matches: reduceMotion });
  const document = Object.assign(new Node(), {
    getElementById: get,
    createElement: (tag) => new Node(tag),
    createDocumentFragment: () => new Node('#fragment'),
  });
  const sandbox = vm.createContext({
    document,
    window: {
      innerHeight: 900,
      matchMedia: () => preference,
      localStorage: {
        getItem(key) { if (!storage) throw new Error('Storage denied'); return storage.get(key); },
        setItem(key, value) { if (!storage) throw new Error('Storage denied'); storage.set(key, value); },
      },
    },
    location: { hostname: '' },
    devicePixelRatio: 2,
    fetch: () => { throw new Error('File mode unexpectedly fetched a resource'); },
    Option: class extends Node {
      constructor(text, value) { super('option'); this.textContent = text; this.value = String(value); }
    },
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe() {}
    },
    requestAnimationFrame(callback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = null; },
  });
  vm.runInContext(galaxy, sandbox);
  vm.runInContext(fs.readFileSync(new URL('./src/layers.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(fs.readFileSync(new URL('./src/health.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(script, sandbox);
  resize();
  const draw = (time = 0) => {
    const next = frame;
    frame = null;
    next?.(time);
  };
  const load = (raw) => {
    get('file').files = [{ text: () => Promise.resolve(raw) }];
    return get('file').dispatch('change');
  };
  return {
    get, draw, load, resize, sandbox, size, document, preference, focused: () => focused,
    countArcs: () => arcs, pendingDraw: () => Boolean(frame),
  };
}

test('演示星图完成初始化、适配画布像素，并在空闲时停止刷新', () => {
  const ui = createViewer();
  ui.draw();
  assert.equal(ui.get('source').textContent, '演示数据');
  assert.equal(ui.get('chatCount').textContent, '5');
  assert.equal(ui.get('sky').width, 2040);
  assert.ok(ui.countArcs() >= 270);
  assert.equal(ui.pendingDraw(), false);
  assert.match(css, /@media\s*\(max-width:\s*740px\)/);
  ui.size.width = 366;
  ui.size.height = 460;
  ui.resize();
  ui.draw();
  assert.equal(ui.get('sky').width, 732);
});

test('银河布局固定，侧视后的星点仍能点击和定位', () => {
  const ui = createViewer();
  const read = (code) => vm.runInContext(code, ui.sandbox);
  const searchTarget = '灯塔';
  ui.get('search').value = searchTarget;
  ui.get('search').dispatch('input');
  const world = read('JSON.stringify(matches[0].point)');
  const overview = read('matches[0].y');
  ui.get('sideView').dispatch('click');
  ui.draw();
  assert.equal(ui.get('sideView').getAttribute('aria-pressed'), 'true');
  assert.notEqual(read('matches[0].y'), overview);
  assert.equal(read('JSON.stringify(matches[0].point)'), world);
  const { x, y, text } = read(`(() => {
    const star = matches[0];
    const current = view();
    return { x: current.x + star.x * current.scale, y: current.y + star.y * current.scale, text: star.event.text };
  })()`);
  const pointer = { button: 0, pointerType: 'mouse', pointerId: 7, clientX: x, clientY: y };
  ui.get('sky').dispatch('pointerdown', pointer);
  ui.get('sky').dispatch('pointerup', pointer);
  assert.equal(ui.get('detailText').textContent, text);
  ui.get('locate').dispatch('click');
  assert.equal(read('Math.round(view().x + selected.x * view().scale)'), ui.size.width / 2);
  assert.equal(read('Math.round(view().y + selected.y * view().scale)'), ui.size.height / 2);
  ui.get('sideView').dispatch('click');
  assert.equal(read('matches[0].y'), overview);
  assert.equal(ui.get('detailText').textContent, text);

  ui.get('chat').value = '0';
  ui.get('chat').dispatch('change');
  assert.equal(read('JSON.stringify(matches[0].point)'), world);
  ui.get('chat').value = '';
  ui.get('chat').dispatch('change');
  assert.equal(read('JSON.stringify(matches[0].point)'), world);
});

test('银河自动移动，暂停、查看详情和筛选时星点固定', () => {
  const ui = createViewer({ reduceMotion: false });
  const position = () => vm.runInContext('nodes[0].x', ui.sandbox);
  ui.draw();
  assert.equal(ui.get('motion').textContent, '暂停');
  assert.equal(ui.pendingDraw(), true);
  const initial = position();
  ui.draw(50);
  assert.notEqual(position(), initial);

  ui.get('motion').dispatch('click');
  ui.draw(100);
  assert.equal(ui.get('motion').textContent, '播放');
  assert.equal(ui.pendingDraw(), false);
  const paused = position();
  ui.draw(1000);
  assert.equal(position(), paused);

  ui.get('motion').dispatch('click');
  ui.draw(1100);
  ui.draw(1150);
  assert.notEqual(position(), paused);
  ui.get('results').children[0].dispatch('click');
  const selected = position();
  ui.draw(1200);
  assert.equal(position(), selected);
  assert.equal(ui.pendingDraw(), false);
  ui.get('back').dispatch('click');
  ui.draw(1300);
  assert.equal(ui.pendingDraw(), true);

  ui.get('chat').value = '0';
  ui.get('chat').dispatch('change');
  ui.draw(1400);
  assert.equal(ui.pendingDraw(), false);
  ui.get('chat').value = '';
  ui.get('chat').dispatch('change');
  ui.draw(1500);
  assert.equal(ui.pendingDraw(), true);

  const beforeDrag = position();
  ui.get('sky').dispatch('pointerdown', { button: 0, pointerId: 8, clientX: 5, clientY: 55 });
  ui.draw(1600);
  assert.equal(position(), beforeDrag);
  assert.equal(ui.pendingDraw(), false);
  ui.get('sky').dispatch('lostpointercapture');
  ui.draw(1700);
  ui.draw(1750);
  assert.notEqual(position(), beforeDrag);
});

test('减少动态效果和后台标签页都停止自动重绘', () => {
  const ui = createViewer();
  ui.draw();
  assert.equal(ui.get('motion').textContent, '播放');
  assert.equal(ui.pendingDraw(), false);
  ui.preference.dispatch('change', { matches: false });
  ui.draw(50);
  assert.equal(ui.pendingDraw(), true);
  ui.draw(100);
  const previousSpin = vm.runInContext('spin', ui.sandbox);
  ui.document.hidden = true;
  ui.document.dispatch('visibilitychange');
  assert.equal(ui.pendingDraw(), false);
  ui.document.hidden = false;
  ui.document.dispatch('visibilitychange');
  ui.draw(12000);
  assert.equal(vm.runInContext('spin', ui.sandbox), previousSpin);
});

test('提示系统设置，手动播放可保留到下次打开', () => {
  const storage = new Map();
  const first = createViewer({ storage });
  first.draw(0);
  assert.match(first.get('motionNotice').textContent, /系统已关闭界面动画.*播放/);
  first.get('motion').dispatch('click');
  first.draw(50);
  assert.equal(first.get('motionNotice').hidden, true);
  assert.equal(first.pendingDraw(), true);

  const reopened = createViewer({ storage });
  reopened.draw(0);
  assert.equal(reopened.get('motion').textContent, '暂停');
  assert.equal(reopened.get('motionNotice').hidden, true);
  assert.equal(reopened.pendingDraw(), true);

  const denied = createViewer({ storage: null });
  denied.draw(0);
  denied.get('motion').dispatch('click');
  denied.draw(50);
  assert.equal(denied.pendingDraw(), true);
});

test('鼠标悬停在星点上时也会转动', () => {
  const ui = createViewer({ reduceMotion: false });
  ui.draw(0);
  const start = vm.runInContext(`(() => {
    const current = view();
    const star = nodes[0];
    return { x: current.x + star.x * current.scale, y: current.y + star.y * current.scale };
  })()`, ui.sandbox);
  ui.get('sky').dispatch('pointermove', { pointerType: 'mouse', clientX: start.x, clientY: start.y });
  assert.equal(vm.runInContext('hovered === nodes[0]', ui.sandbox), true);
  ui.draw(50);
  assert.ok(vm.runInContext('spin', ui.sandbox) > 0);
  assert.equal(ui.pendingDraw(), true);
});

test('关键词、会话与状态筛选同步到星图和可键盘操作的列表', () => {
  const ui = createViewer();
  ui.get('search').value = '灯塔';
  ui.get('search').dispatch('input');
  assert.notEqual(ui.get('total').textContent, '0');
  assert.equal(ui.get('chatCount').textContent, '1');
  const row = ui.get('results').children[0];
  row.dispatch('click');
  assert.equal(ui.get('detail').hidden, false);
  assert.equal(ui.focused(), ui.get('detailTitle'));
  ui.get('back').dispatch('click');
  assert.equal(ui.focused(), row);
  ui.get('chat').value = '1';
  ui.get('chat').dispatch('change');
  assert.equal(ui.get('total').textContent, '0');
  assert.equal(ui.get('mapEmpty').hidden, false);
  ui.get('zoomIn').dispatch('click');
  assert.equal(ui.get('zoomLevel').value, '125%');
  ui.get('fit').dispatch('click');
  assert.equal(ui.get('zoomLevel').value, '100%');
});

test('文件导入保留原始文本，同时无效数据不会覆盖已打开的星图', async () => {
  const ui = createViewer();
  const text = '<img src="literal.png"> 原话';
  await ui.load('\uFEFF' + JSON.stringify({
    version: 2,
    chats: { 'private:12345': { events: [
      { text, who: '发言者', weight: 2, at: 1790000000000, tokens: ['原话'] },
    ] } },
  }));
  assert.equal(ui.get('source').textContent, '本地记忆');
  assert.equal(ui.get('total').textContent, '1');
  ui.get('results').children[0].dispatch('click');
  assert.equal(ui.get('detailText').textContent, text);
  await ui.load('{"broken":');
  assert.equal(ui.get('notice').hidden, false);
  assert.equal(ui.get('total').textContent, '1');
  await ui.load(JSON.stringify({ version: 2, chats: { invalid: { items: [] } } }));
  assert.match(ui.get('notice').textContent, /缺少事件列表/);
});

test('健康扫描显示当前导入文件的计数，隐藏已撤回内容',async()=>{
  const ui=createViewer();
  await ui.load(JSON.stringify({version:2,chats:{'group:1':{events:[
    {id:'1',text:'仍在',at:Date.now(),who:'甲',speakerId:'a',sourceId:'in:a:1'},
    {id:'2',text:'撤回了',removed:true,who:'乙'}]}}}));
  let shown=false;
  ui.get('health').showModal=()=>{shown=true};
  ui.get('health-open').dispatch('click');
  assert(shown);
  assert.equal(ui.get('total').textContent,'1');
  assert.match(ui.get('health-summary').textContent,/1 条记录/);
  assert.equal(ui.get('health-counts').children.length,20);
});

test('八层筛选联动同名时间线，清空筛选并重新导入时不残留人物',async()=>{
  const ui=createViewer(),at=Date.now()-100;
  const data=JSON.stringify({version:2,chats:{'group:1':{events:[
    {id:'1',text:'我很开心',at,who:'小雨',speakerId:'a',sourceId:'in:a:1'},
    {id:'2',text:'我喜欢听歌',at,kind:'preference',who:'小雨',speakerId:'b',sourceId:'in:b:2'},
    {id:'3',text:'我明天帮你整理照片。',at:at+1,kind:'self',replyTo:'1',recipientId:'a',
      tags:['来源:已发送'],verified:'sha256:'+'f'.repeat(64)}
  ]}}});
  await ui.load(data);
  const lens=k=>ui.get('layers').children.find(x=>x.getAttribute('data-layer')===k).dispatch('click');
  assert.equal(ui.get('layers').children.length,9);
  lens('future');
  assert.equal(ui.get('total').textContent,'1');
  ui.get('results').children[0].dispatch('click');
  assert(ui.get('badges').children.length>=4);
  ui.get('timeline').dispatch('click');
  assert.equal(ui.get('total').textContent,'2');
  assert.equal(ui.get('listTitle').textContent,'成员时间线');
  lens('semantic');
  assert.equal(ui.get('total').textContent,'0');
  await ui.load(data);
  assert.equal(ui.get('total').textContent,'3');
  assert.equal(ui.get('person').value,'');
});

test('真实旧版存储可加载，星点数与备份一致', async (t) => {
  const database = process.env.MEMORY_VIEWER_FIXTURE || new URL('./data/memory-core.json', import.meta.url);
  if (!fs.existsSync(database)) { t.skip('本地未放置记忆 JSON'); return; }
  const source = fs.readFileSync(database, 'utf8');
  const data = JSON.parse(source.replace(/^\uFEFF/, ''));
  const expected = Object.values(data.chats).flatMap((chat) => chat.events).filter((event) => event?.text?.trim()&&!event.removed&&!event.recalled&&!event.revoked&&!event.revokedAt).length;
  const ui = createViewer();
  await ui.load(source);
  ui.draw();
  assert.equal(Number(ui.get('total').textContent.replaceAll(',', '')), expected);
  assert.equal(ui.get('notice').hidden, true);
});
