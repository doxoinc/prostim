/* dotop: a bug with a recording. One line in the game's page, before its other scripts:
     <script src="https://dotop.app/replay.js"></script>
   While the game runs in the player of dotop, the script remembers what the player did, frame by frame. Nothing
   leaves the page until the player presses «Сломалось»; then the author gets a recording that plays the same
   game again: the same random numbers, the same time, the same taps. The game opened by itself, outside dotop, is
   left alone.

   How the same game is played twice. Everything that makes a run different goes through here: Math.random (seeded),
   the clock (it stands still inside one step and moves only between steps), frames, timers, input, and what loads
   from the network. Each step is written down in order; the replay runs the same steps in the same order.

   The page can be opened with ?dotop-replay=<ticket> to play a recording: in the player of dotop, in a browser
   driven by a program (replay-run.mjs), or on this computer (localhost). Nowhere else: a link must not be able to
   press buttons in somebody's page. A replay never sends anything to a server (only GET goes out). */
(function () {
  'use strict';
  var w = window;
  var d = document;
  if (w.__dotopRecorder) return;
  var tag = d.currentScript;
  var home = '';
  // replay-run.mjs puts the script into a page that does not have the line yet, and names the site itself.
  try { home = new URL(tag && tag.src || w.__dotopHome).origin; } catch (error) { return; }

  var ticket = '';
  var fast = false;
  try {
    var query = new URLSearchParams(location.search);
    ticket = (query.get('dotop-replay') || '').replace(/[^\w.-]/g, '');
    fast = query.get('dotop-speed') === 'fast';
  } catch (error) { return; }
  var framed = w.parent !== w;
  var above = framed && location.ancestorOrigins && location.ancestorOrigins.length ? location.ancestorOrigins[0] : '';
  var inDotop = framed && (above ? above === home : !ticket || String(d.referrer).indexOf(home) === 0);
  var byProgram = navigator.webdriver === true || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  if (ticket ? !(inDotop || byProgram) : !inDotop) return;

  var VERSION = 1;
  var MAX_MS = 10 * 60 * 1000;
  var MAX_BYTES = 850000;
  var SPIN = 5000;
  var CHECK_EVERY = 120;
  var OWN_IDS = 1000000;

  var real = {
    raf: w.requestAnimationFrame.bind(w), caf: w.cancelAnimationFrame.bind(w),
    st: w.setTimeout.bind(w), ct: w.clearTimeout.bind(w), si: w.setInterval.bind(w),
    now: performance.now.bind(performance), Date: w.Date, date: w.Date.now.bind(w.Date), random: Math.random,
    fetch: w.fetch ? w.fetch.bind(w) : null
  };

  /* The recording to play */

  var tape = null;
  if (ticket) {
    try {
      var ask = new XMLHttpRequest();
      ask.open('GET', home + '/api/replays/' + ticket, false);
      ask.send();
      tape = ask.status === 200 ? JSON.parse(ask.responseText) : null;
    } catch (error) { tape = null; }
    if (!tape || tape.v !== VERSION) {
      w.__dotopReplay = { done: true, failed: 'no-recording', matched: false, errors: [] };
      if (inDotop) w.parent.postMessage({ type: 'dotop:replay-end', failed: 'no-recording' }, home);
      return;
    }
  }

  // 'record': steps are written down. 'replay': steps come from the tape. 'live': after a replay, the player goes on.
  var mode = tape ? 'replay' : 'record';
  var base = tape ? tape.base : Math.round(real.now() * 10) / 10;
  var epoch = tape ? tape.epoch : real.date();
  var seed = tape ? tape.seed : Math.floor(real.random() * 4294967296);
  var clock = 0;
  var shift = 0;
  var calls = 0;
  var draws = 0;
  var state = seed | 0;
  var ready = d.readyState !== 'loading';
  var log = [];
  var bytes = 0;
  var cut = false;
  var targets = [];
  var errors = [];
  var trail = [];
  var frameCount = 0;
  var slow = { frames: 0, over: 0, worst: 0, ms: 0 };
  var firstSize = tape ? tape.size : [w.innerWidth, w.innerHeight, w.devicePixelRatio || 1];
  var held = [];

  /* Time and chance */

  function spin() { return calls > SPIN ? calls - SPIN : 0; }
  // The same moment for the whole step. A loop that waits for the clock to move is let go after a while, and at the
  // same call in the replay.
  function now() { calls += 1; return base + (clock + spin()) / 10; }
  function still() { return base + clock / 10; }
  function random() {
    draws += 1;
    state = state + 0x6D2B79F5 | 0;
    var t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  // Moves the clock to a real moment, in tenths of a millisecond, and never back.
  function advance(at, least) {
    var from = clock;
    var target = Math.round((at - base - shift) * 10);
    clock = Math.max(clock + spin() + (least || 0), target);
    calls = 0;
    return clock - from;
  }

  function quiet(work) { try { return work(); } catch (error) { return undefined; } }
  function define(object, name, getter) {
    quiet(function () { Object.defineProperty(object, name, { configurable: true, enumerable: true, get: getter }); });
  }

  Math.random = random;
  quiet(function () { performance.now = now; });
  w.Date = new Proxy(real.Date, {
    construct: function (Base, args, target) {
      return Reflect.construct(Base, args.length ? args : [Math.floor(epoch + now() - base)], target === w.Date ? Base : target);
    },
    apply: function () { return new real.Date(Math.floor(epoch + now() - base)).toString(); },
    get: function (Base, name) { return name === 'now' ? dateNow : Reflect.get(Base, name); }
  });
  function dateNow() { return Math.floor(epoch + now() - base); }
  define(Event.prototype, 'timeStamp', still);

  /* Steps written down. A number is a frame (tenths of a millisecond since the last step); the rest are arrays. */

  function write(step) {
    if (mode !== 'record' || cut) return;
    log.push(step);
    bytes += typeof step === 'number' ? 4 : JSON.stringify(step).length + 1;
    if (bytes > MAX_BYTES || clock > MAX_MS * 10) { cut = true; log = []; bytes = 0; }
  }

  function fail(error) {
    if (w.reportError) w.reportError(error);
    else real.st(function () { throw error; }, 0);
  }
  function run(work, value, args) {
    try { args ? work.apply(w, args) : work(value); } catch (error) { fail(error); }
  }

  /* Frames */

  var ids = OWN_IDS;
  var frames = new Map();
  var running = null;
  var armed = false;
  var shotWanted = null;

  w.requestAnimationFrame = function (work) {
    if (typeof work !== 'function') return real.raf(work);
    ids += 1;
    frames.set(ids, work);
    arm();
    return ids;
  };
  w.cancelAnimationFrame = function (id) {
    if (!frames.delete(id) && !(running && running.delete(id)) && id < OWN_IDS) real.caf(id);
  };
  function arm() {
    if (armed || !ready || mode === 'replay' || !frames.size) return;
    armed = true;
    real.raf(onFrame);
  }
  function onFrame(at) {
    armed = false;
    if (mode === 'replay' || !frames.size) return;
    var step = advance(at, 1);
    write(step);
    if (frameCount && step < 20000) {
      slow.frames += 1;
      slow.ms += step / 10;
      if (step > 1000) slow.over += 1;
      slow.worst = Math.max(slow.worst, Math.round(step / 10));
    }
    runFrames();
  }
  function runFrames() {
    var list = running = frames;
    frames = new Map();
    var at = still();
    list.forEach(function (work) { run(work, at); });
    running = null;
    frameCount += 1;
    if (mode === 'record' && frameCount % CHECK_EVERY === 0) write(['k', draws, ids - OWN_IDS]);
    if (shotWanted) { var take = shotWanted; shotWanted = null; take(picture()); }
    arm();
  }

  /* Timers */

  var timers = new Map();
  function timer(every) {
    return function (work, wait) {
      if (typeof work !== 'function') return every ? real.si(work, wait) : real.st(work, wait);
      ids += 1;
      var ms = Math.max(0, Number(wait) || 0);
      var entry = { work: work, ms: ms, every: every, due: clock + ms * 10, args: Array.prototype.slice.call(arguments, 2) };
      timers.set(ids, entry);
      if (mode !== 'replay') wind(ids, entry, ms);
      return ids;
    };
  }
  function wind(id, entry, ms) {
    entry.real = entry.every ? real.si(function () { ring(id); }, entry.ms) : real.st(function () { ring(id); }, ms);
  }
  function unwind(id) {
    var entry = timers.get(id);
    if (!entry) { if (!(id >= OWN_IDS)) real.ct(id); return; }
    timers.delete(id);
    if (entry.real !== undefined) real.ct(entry.real);
  }
  function ring(id) {
    if (mode === 'replay' || !timers.has(id)) return;
    if (!ready) { held.push(function () { ring(id); }); return; }
    write(['t', advance(real.now()), id - OWN_IDS]);
    runTimer(id);
  }
  function runTimer(id) {
    var entry = timers.get(id);
    if (!entry) return false;
    if (entry.every) entry.due = clock + entry.ms * 10; else timers.delete(id);
    run(entry.work, null, entry.args);
    return true;
  }
  w.setTimeout = timer(false);
  w.setInterval = timer(true);
  w.clearTimeout = w.clearInterval = unwind;

  /* What comes from outside at its own pace: files, sounds, WebAssembly. The answer is a step too. */

  var asked = 0;
  var landed = new Map();
  var wake = null;
  function land(id, deliver) {
    if (mode === 'replay') { landed.set(id, deliver); if (wake) wake(); return; }
    if (!ready) { held.push(function () { land(id, deliver); }); return; }
    write(['r', advance(real.now()), id]);
    deliver();
  }
  function gate(promise) {
    asked += 1;
    var id = asked;
    return new Promise(function (resolve, reject) {
      promise.then(function (value) { land(id, function () { resolve(value); }); }, function (error) { land(id, function () { reject(error); }); });
    });
  }
  function gated(object, name) {
    if (!object || typeof object[name] !== 'function') return;
    var before = object[name];
    quiet(function () {
      object[name] = function () {
        var result = before.apply(this, arguments);
        return result && typeof result.then === 'function' ? gate(result) : result;
      };
    });
  }
  if (real.fetch) {
    w.fetch = function (input, options) {
      var method = String((options && options.method) || (input && input.method) || 'GET').toUpperCase();
      if (mode === 'replay' && method !== 'GET' && method !== 'HEAD') return gate(Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })));
      return gate(real.fetch(input, options).then(function (answer) {
        if (!answer.ok) note('network', method + ' ' + clip(answer.url, 160) + ' → ' + answer.status);
        return answer;
      }, function (error) { note('network', method + ' ' + clip(input && input.url || input, 160) + ' → ' + clip(error && error.message, 120)); throw error; }));
    };
  }
  if (w.Response) ['json', 'text', 'arrayBuffer', 'blob'].forEach(function (name) { gated(Response.prototype, name); });
  if (w.WebAssembly) ['instantiate', 'instantiateStreaming', 'compile', 'compileStreaming'].forEach(function (name) { gated(WebAssembly, name); });
  gated(w, 'createImageBitmap');
  if (w.HTMLImageElement) gated(HTMLImageElement.prototype, 'decode');
  if (w.FontFace) gated(FontFace.prototype, 'load');
  if (d.fonts) gated(d.fonts, 'load');
  // An old way to decode a sound takes two functions, the new one gives a promise.
  var Audio3 = w.BaseAudioContext || w.webkitAudioContext;
  if (Audio3 && Audio3.prototype.decodeAudioData) {
    var decode = Audio3.prototype.decodeAudioData;
    Audio3.prototype.decodeAudioData = function (data, ok, no) {
      var context = this;
      var wait = gate(new Promise(function (resolve, reject) {
        var result = decode.call(context, data, resolve, reject);
        if (result && result.catch) result.catch(reject);
      }));
      if (ok || no) wait.then(ok || function () {}, no || function () {});
      return wait;
    };
  }

  // A picture or an XMLHttpRequest cannot be held once it is under way: in the replay it starts at its step, and the
  // replay waits there until it has come.
  var starts = new Map();
  function whenDone(object, names, id) {
    names.forEach(function (name) {
      object.addEventListener(name, function () {
        if (object.__dotopAsk === undefined) return;
        var mine = object.__dotopAsk;
        object.__dotopAsk = undefined;
        if (mode === 'replay') { landed.set(mine, function () {}); if (wake) wake(); }
        else if (ready) write(['r', advance(real.now()), mine]);
      });
    });
    return id;
  }
  var source = w.HTMLImageElement && Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (source && source.set) {
    var hook = function (image) { if (!image.__dotopHook) { image.__dotopHook = true; whenDone(image, ['load', 'error']); } return image; };
    var waiting = new WeakMap();
    quiet(function () {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true, enumerable: true,
        get: function () { return waiting.has(this) ? new URL(waiting.get(this), d.baseURI).href : source.get.call(this); },
        set: function (value) {
          hook(this);
          var image = this;
          asked += 1;
          image.__dotopAsk = asked;
          if (mode !== 'replay') { source.set.call(image, value); return; }
          waiting.set(image, String(value));
          starts.set(asked, function () { waiting.delete(image); source.set.call(image, value); });
        }
      });
      var NativeImage = w.Image;
      w.Image = function (width, height) { return hook(width === undefined ? new NativeImage() : new NativeImage(width, height)); };
      w.Image.prototype = NativeImage.prototype;
      var create = Document.prototype.createElement;
      Document.prototype.createElement = function (name) {
        var node = create.apply(this, arguments);
        return String(name).toLowerCase() === 'img' ? hook(node) : node;
      };
    });
  }
  if (w.XMLHttpRequest) {
    var open = XMLHttpRequest.prototype.open;
    var send = XMLHttpRequest.prototype.send;
    var NativeXhr = w.XMLHttpRequest;
    var askers = new WeakMap();
    XMLHttpRequest.prototype.open = function (method, url, later) {
      askers.set(this, { method: String(method).toUpperCase(), later: arguments.length < 3 || later !== false });
      if (!this.__dotopHook) { this.__dotopHook = true; whenDone(this, ['load', 'error', 'abort', 'timeout']); }
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
      var request = this;
      var about = askers.get(request);
      if (!about || !about.later) return send.apply(request, arguments);
      asked += 1;
      request.__dotopAsk = asked;
      if (mode !== 'replay') return send.call(request, body);
      starts.set(asked, function () { if (about.method === 'GET' || about.method === 'HEAD') send.call(request, body); else request.abort(); });
      return undefined;
    };
    // The listener that writes the step down goes first, before the game's own.
    w.XMLHttpRequest = new Proxy(NativeXhr, { construct: function (Base, args, target) {
      var request = Reflect.construct(Base, args, target === w.XMLHttpRequest ? Base : target);
      request.__dotopHook = true;
      whenDone(request, ['load', 'error', 'abort', 'timeout']);
      return request;
    } });
  }

  /* Input */

  var mouseLike = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel'];
  var touchLike = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];
  var keyLike = ['keydown', 'keyup'];
  var valueLike = ['input', 'change'];
  var names = mouseLike.concat(touchLike, keyLike, valueLike, ['scroll', 'focusin', 'blur', 'focus', 'resize', 'visibilitychange', 'message', 'gamepad']);
  var known = new WeakMap();

  function pathOf(node) {
    if (node === w) return 'w';
    if (node === d || !node || node.nodeType !== 1) return 'd';
    if (known.has(node)) return known.get(node);
    var parts = [];
    for (var at = node; at && at !== d.documentElement; at = at.parentElement) {
      if (at.id && !/[\s"'\\]/.test(at.id)) { parts.unshift('[id="' + at.id + '"]'); break; }
      var index = 1;
      for (var before = at.previousElementSibling; before; before = before.previousElementSibling) index += 1;
      parts.unshift(at === d.body ? 'body' : at.localName + ':nth-child(' + index + ')');
      if (at === d.body) break;
    }
    var path = parts.join('>') || 'html';
    known.set(node, path);
    return path;
  }
  function targetId(node) {
    var path = pathOf(node);
    var index = targets.indexOf(path);
    if (index < 0 && targets.length < 400) { targets.push(path); index = targets.length - 1; }
    return Math.max(0, index);
  }
  function nodeOf(index, x, y) {
    var path = targets[index];
    if (path === 'w') return w;
    if (path === 'd') return d;
    return quiet(function () { return d.querySelector(path); }) || (x !== undefined && d.elementFromPoint(x, y)) || d.body || d;
  }
  function clip(value, max) { var text = String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim(); return text.length > max ? text.slice(0, max - 1) + '…' : text; }
  function mods(event) { return (event.shiftKey ? 1 : 0) + (event.ctrlKey ? 2 : 0) + (event.altKey ? 4 : 0) + (event.metaKey ? 8 : 0); }
  function round(value) { return Math.round((Number(value) || 0) * 10) / 10; }
  function typing(node) { return node && (node.isContentEditable || node.localName === 'textarea' || (node.localName === 'input' && !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(node.type))); }
  function secret(node) { return node && (node.type === 'password' || node.type === 'email' || node.type === 'tel' || /cc-|password|one-time|email|tel/.test(node.autocomplete || '')); }

  function remember(kind, event, extra) {
    var node = event.target;
    var words = node && node.nodeType === 1 && node.localName !== 'canvas' && !typing(node) ? clip(node.getAttribute('aria-label') || (node.children.length < 4 ? node.textContent : ''), 40) : '';
    trail.push(Object.assign({ at: Math.round(clock / 10), kind: kind }, extra, words ? { on: words } : {}));
    if (trail.length > 60) trail.shift();
  }

  function onInput(event) {
    if (!event.isTrusted) return;
    var type = event.type;
    if (mode === 'replay') {
      // The person looks on: their own touches do not reach the game while it is being replayed.
      if (type !== 'focusin' && type !== 'message' && type !== 'scroll' && (mouseLike.indexOf(type) >= 0 || touchLike.indexOf(type) >= 0 || keyLike.indexOf(type) >= 0 || event.target === w || type === 'visibilitychange')) {
        event.stopImmediatePropagation();
        if (event.cancelable) quiet(function () { event.preventDefault(); });
      }
      return;
    }
    if (mode !== 'record' || !ready) return;
    var data = null;
    var node = event.target;
    if (mouseLike.indexOf(type) >= 0) {
      data = { x: round(event.clientX), y: round(event.clientY) };
      if (event.button) data.b = event.button;
      if (event.buttons) data.s = event.buttons;
      if (event.pointerId !== undefined && type.indexOf('pointer') === 0) { data.p = event.pointerId; data.pt = event.pointerType; if (event.isPrimary) data.pp = 1; if (event.pressure) data.pr = round(event.pressure); }
      if (event.movementX || event.movementY) { data.mx = round(event.movementX); data.my = round(event.movementY); }
      if (type === 'wheel') { data.dx = round(event.deltaX); data.dy = round(event.deltaY); data.dm = event.deltaMode; }
      if (event.detail) data.d = event.detail;
      if (type === 'pointerdown') remember(event.pointerType === 'mouse' ? 'click' : 'tap', event, { x: Math.round(event.clientX), y: Math.round(event.clientY) });
    } else if (touchLike.indexOf(type) >= 0) {
      var points = function (list) { return Array.prototype.map.call(list, function (point) { return [point.identifier, round(point.clientX), round(point.clientY)]; }); };
      data = { t: points(event.touches), c: points(event.changedTouches) };
    } else if (keyLike.indexOf(type) >= 0) {
      if (typing(node) && String(event.key).length === 1) return;
      data = { k: event.key, c: event.code, n: event.keyCode };
      if (event.repeat) data.r = 1;
      if (type === 'keydown' && !event.repeat) remember('key', event, { key: clip(event.code || event.key, 24) });
    } else if (valueLike.indexOf(type) >= 0) {
      if (!node || node.value === undefined || /^(checkbox|radio|file)$/.test(node.type)) return;
      data = { v: secret(node) ? '' : String(node.value).slice(0, 400) };
      if (type === 'change') remember('type', event, {});
    } else if (type === 'scroll') {
      var box = node === d ? d.scrollingElement : node;
      if (!box) return;
      data = { l: Math.round(box.scrollLeft), t: Math.round(box.scrollTop) };
    } else if (type === 'focusin') {
      if (!typing(node)) return;
      data = {};
    } else if (type === 'resize') data = { w: w.innerWidth, h: w.innerHeight };
    else if (type === 'visibilitychange') data = { h: d.hidden ? 1 : 0 };
    else if (type === 'message') {
      if (event.source !== w.parent || !event.data || event.data.type === 'dotop:report') return;
      var size = quiet(function () { return JSON.stringify(event.data).length; });
      if (!size || size > 500) return;
      data = { m: event.data };
      if (event.data.type === 'dotop:key' && event.data.event === 'keydown' && !event.data.repeat) trail.push({ at: Math.round(clock / 10), kind: 'key', key: clip(event.data.code || event.data.key, 24) });
    } else if ((type === 'blur' || type === 'focus') && node === w) data = {};
    else return;
    var pressed = mods(event);
    if (pressed) data.o = pressed;
    var on = targetId(node);
    write(['e', advance(real.now()), names.indexOf(type), on, data]);
  }
  names.forEach(function (name) { if (name !== 'gamepad') w.addEventListener(name, onInput, { capture: true, passive: mode !== 'replay' }); });

  function fire(step) {
    var type = names[step[2]];
    var data = step[4];
    var node = nodeOf(step[3], data.x, data.y);
    var init = { bubbles: true, cancelable: true, composed: true, view: w, shiftKey: Boolean(data.o & 1), ctrlKey: Boolean(data.o & 2), altKey: Boolean(data.o & 4), metaKey: Boolean(data.o & 8) };
    var event;
    if (mouseLike.indexOf(type) >= 0) {
      Object.assign(init, { clientX: data.x, clientY: data.y, screenX: data.x, screenY: data.y, button: data.b || 0, buttons: data.s || 0, movementX: data.mx || 0, movementY: data.my || 0, detail: data.d || 0 });
      if (type.indexOf('pointer') === 0 && w.PointerEvent) event = new PointerEvent(type, Object.assign(init, { pointerId: data.p, pointerType: data.pt, isPrimary: Boolean(data.pp), pressure: data.pr || 0, width: 1, height: 1 }));
      else if (type === 'wheel') event = new WheelEvent(type, Object.assign(init, { deltaX: data.dx, deltaY: data.dy, deltaMode: data.dm }));
      else event = new MouseEvent(type, init);
      if (type === 'pointerdown' && mode === 'replay') tell({ type: 'dotop:replay-tap', x: data.x, y: data.y });
    } else if (touchLike.indexOf(type) >= 0) {
      var make = function (list) { return list.map(function (point) {
        var fields = { identifier: point[0], target: node, clientX: point[1], clientY: point[2], pageX: point[1], pageY: point[2], screenX: point[1], screenY: point[2] };
        return quiet(function () { return new Touch(fields); }) || fields;
      }); };
      var all = make(data.t);
      var changed = make(data.c);
      event = quiet(function () { return new TouchEvent(type, Object.assign(init, { touches: all, targetTouches: all, changedTouches: changed })); });
      if (!event) {
        event = new Event(type, init);
        [['touches', all], ['targetTouches', all], ['changedTouches', changed]].forEach(function (pair) { define(event, pair[0], function () { return pair[1]; }); });
      }
    } else if (keyLike.indexOf(type) >= 0) {
      event = new KeyboardEvent(type, Object.assign(init, { key: data.k, code: data.c, repeat: Boolean(data.r) }));
      ['keyCode', 'which'].forEach(function (name) { define(event, name, function () { return data.n; }); });
    } else if (valueLike.indexOf(type) >= 0) {
      var kind = Object.getPrototypeOf(node);
      var setter = kind && Object.getOwnPropertyDescriptor(kind, 'value');
      if (setter && setter.set) setter.set.call(node, data.v); else node.value = data.v;
      event = new Event(type, init);
    } else if (type === 'scroll') {
      var box = node === d ? d.scrollingElement : node;
      if (box) { box.scrollLeft = data.l; box.scrollTop = data.t; }
      return;
    } else if (type === 'focusin') { if (node.focus) node.focus({ preventScroll: true }); return; }
    else if (type === 'resize') { seen.size = [data.w, data.h]; tell({ type: 'dotop:replay-size', width: data.w, height: data.h }); event = new Event('resize'); }
    else if (type === 'visibilitychange') { seen.hidden = Boolean(data.h); event = new Event(type, { bubbles: true }); }
    else if (type === 'message') event = new MessageEvent('message', { data: data.m, origin: home, source: w.parent });
    else event = new FocusEvent(type);
    node.dispatchEvent(event);
  }

  /* Errors */

  function note(kind, text, where) {
    if (errors.length >= 40) return;
    var last = errors[errors.length - 1];
    if (last && last.text === text) { last.times = (last.times || 1) + 1; return; }
    errors.push(Object.assign({ at: Math.round(clock / 10), kind: kind, text: clip(text, 300) }, where ? { where: clip(where, 700) } : {}));
  }
  var shorten = function (text) { return String(text || '').split('\n').filter(function (line) { return line.indexOf(home + '/replay.js') < 0; }).slice(0, 6).join(' | ').replace(new RegExp(location.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ''); };
  w.addEventListener('error', function (event) {
    if (event.target && event.target !== w) { note('file', 'File did not load: ' + clip(event.target.src || event.target.href, 160)); return; }
    note('error', event.message || (event.error && event.error.message), event.error && event.error.stack ? shorten(event.error.stack) : (event.filename || '') + ':' + event.lineno);
  }, true);
  w.addEventListener('unhandledrejection', function (event) { note('error', event.reason && event.reason.message || event.reason, event.reason && event.reason.stack ? shorten(event.reason.stack) : ''); });
  ['error', 'warn'].forEach(function (name) {
    var print = console[name];
    console[name] = function () {
      note(name === 'error' ? 'console' : 'warning', Array.prototype.map.call(arguments, function (item) { return item && item.message || (typeof item === 'object' ? quiet(function () { return JSON.stringify(item); }) : item); }).join(' '));
      return print.apply(console, arguments);
    };
  });

  /* What the game had saved. Sign-ins and keys stay where they are. */

  var SECRET_NAME = /token|auth|session|secret|passw|credential|api.?key|jwt|refresh/i;
  function storeCopy(store) {
    var out = [];
    var size = 0;
    for (var index = 0; index < store.length; index += 1) {
      var name = store.key(index);
      var value = store.getItem(name) || '';
      if (SECRET_NAME.test(name) || /eyJ[\w-]{10,}\./.test(value) || size + value.length > 60000) continue;
      size += value.length + name.length;
      out.push([name, value]);
    }
    return out;
  }
  function fakeStore(pairs) {
    var map = new Map(pairs || []);
    var store = {
      getItem: function (name) { return map.has(String(name)) ? map.get(String(name)) : null; },
      setItem: function (name, value) { map.set(String(name), String(value)); },
      removeItem: function (name) { map.delete(String(name)); },
      clear: function () { map.clear(); },
      key: function (index) { return Array.from(map.keys())[index] || null; }
    };
    return new Proxy(store, {
      get: function (object, name) { return name === 'length' ? map.size : name in object ? object[name] : typeof name === 'string' && map.has(name) ? map.get(name) : undefined; },
      set: function (object, name, value) { map.set(String(name), String(value)); return true; },
      deleteProperty: function (object, name) { map.delete(String(name)); return true; },
      has: function (object, name) { return name in object || map.has(String(name)); },
      ownKeys: function () { return Array.from(map.keys()); },
      getOwnPropertyDescriptor: function (object, name) { return map.has(String(name)) ? { configurable: true, enumerable: true, writable: true, value: map.get(String(name)) } : undefined; }
    });
  }
  var stored = tape ? null : { local: quiet(function () { return storeCopy(w.localStorage); }) || [], session: quiet(function () { return storeCopy(w.sessionStorage); }) || [] };

  /* The page is ready: from here on the order of the steps is the same in the recording and in the replay */

  function open1() {
    if (ready && log.length) return;
    ready = true;
    if (mode === 'record') write(['d', advance(real.now())]);
    var queue = held;
    held = [];
    // After the page's own handlers of the same event.
    real.st(function () { queue.forEach(function (work) { work(); }); arm(); }, 0);
  }
  if (mode === 'record') {
    if (ready) open1();
    else w.addEventListener('DOMContentLoaded', open1, true);
    w.addEventListener('load', function (event) { if (event.target === d || event.target === w) write(['w', advance(real.now())]); }, true);
  }

  // Games pause when they lose the focus, and «Сломалось» takes it: the picture from just before that is the one to see.
  var before = null;
  if (mode === 'record') w.addEventListener('blur', function (event) {
    if (event.target === w && event.isTrusted && ready) before = { at: clock, shot: picture() };
  }, true);

  /* A picture of the game: its largest canvas, taken right after a frame, while a WebGL one still holds it */

  function picture() {
    var best = null;
    Array.prototype.forEach.call(d.querySelectorAll('canvas'), function (canvas) { if (canvas.width * canvas.height > (best ? best.width * best.height : 4000)) best = canvas; });
    if (!best) return '';
    return quiet(function () {
      var scale = Math.min(1, 1100 / Math.max(best.width, best.height));
      var copy = d.createElement('canvas');
      copy.width = Math.round(best.width * scale);
      copy.height = Math.round(best.height * scale);
      var pen = copy.getContext('2d');
      pen.drawImage(best, 0, 0, copy.width, copy.height);
      // A WebGL canvas asked at the wrong moment is empty.
      var dots = pen.getImageData(0, copy.height >> 1, copy.width, 1).data;
      for (var index = 3; index < dots.length; index += 4) if (dots[index]) return copy.toDataURL('image/jpeg', 0.78);
      return '';
    }) || '';
  }

  function tell(message) { if (inDotop) quiet(function () { w.parent.postMessage(message, home); }); }

  function report(shot) {
    var page = new URL(location.href);
    page.searchParams.delete('dotop-replay');
    page.searchParams.delete('dotop-speed');
    return {
      v: VERSION, url: page.href, title: clip(d.title, 120), version: clip(tag && tag.getAttribute('data-version'), 40), modified: d.lastModified,
      base: base, epoch: epoch, seed: seed, ms: Math.round(clock / 10), size: firstSize, now: [w.innerWidth, w.innerHeight],
      ua: navigator.userAgent, platform: navigator.platform || '', languages: (navigator.languages || [navigator.language]).slice(0, 4), touch: navigator.maxTouchPoints || 0, zone: new real.Date().getTimezoneOffset(),
      store: stored.local, session: stored.session, targets: targets, log: cut ? [] : log.slice(), cut: cut, asked: asked,
      errors: errors.slice(), trail: trail.slice(), slow: { fps: slow.ms ? Math.round(slow.frames / slow.ms * 1000) : 0, over: slow.over, worst: slow.worst }, shot: shot || ''
    };
  }

  if (mode === 'record') {
    w.addEventListener('message', function (event) {
      if (event.origin !== home || event.source !== w.parent || !event.data || event.data.type !== 'dotop:report') return;
      event.stopImmediatePropagation();
      var sent = false;
      var answer = function (shot) {
        if (sent) return;
        sent = true;
        if (before && before.shot && clock - before.at < 60000) shot = before.shot;
        tell({ type: 'dotop:record', record: report(shot) });
      };
      if (frames.size && !d.hidden) shotWanted = answer;
      real.st(function () { answer(quiet(picture) || ''); }, 350);
    }, true);
    tell({ type: 'dotop:ready', v: VERSION });
    w.__dotopRecorder = { version: VERSION };
    return;
  }

  /* The replay */

  var seen = { size: [tape.size[0], tape.size[1]], hidden: false };
  targets = tape.targets || [];
  define(d, 'hidden', function () { return seen.hidden; });
  define(d, 'visibilityState', function () { return seen.hidden ? 'hidden' : 'visible'; });
  define(w, 'innerWidth', function () { return seen.size[0]; });
  define(w, 'innerHeight', function () { return seen.size[1]; });
  define(w, 'devicePixelRatio', function () { return tape.size[2] || 1; });
  define(navigator, 'userAgent', function () { return tape.ua; });
  define(navigator, 'platform', function () { return tape.platform; });
  define(navigator, 'languages', function () { return tape.languages; });
  define(navigator, 'language', function () { return tape.languages[0]; });
  define(navigator, 'maxTouchPoints', function () { return tape.touch; });
  quiet(function () { navigator.sendBeacon = function () { return true; }; });
  // A recording comes from somebody else: it plays the game, but it opens no windows, leaves no page, sends no form
  // and talks to no server.
  quiet(function () { w.open = function () { return null; }; });
  quiet(function () { HTMLFormElement.prototype.submit = function () {}; });
  w.addEventListener('submit', function (event) { if (mode === 'replay') event.preventDefault(); });
  w.addEventListener('click', function (event) {
    var link = mode === 'replay' && event.target && event.target.closest && event.target.closest('a[href]');
    if (link && String(link.getAttribute('href')).charAt(0) !== '#') event.preventDefault();
  });
  if (w.WebSocket) quiet(function () {
    var Silent = function (url) { var line = new EventTarget(); line.url = String(url); line.readyState = 0; line.send = line.close = function () {}; return line; };
    Silent.CONNECTING = 0; Silent.OPEN = 1; Silent.CLOSING = 2; Silent.CLOSED = 3;
    w.WebSocket = Silent;
  });
  if (tape.touch && !('ontouchstart' in w)) quiet(function () { w.ontouchstart = null; });
  if (w.matchMedia) {
    var match = w.matchMedia.bind(w);
    w.matchMedia = function (text) {
      var answer = match(text);
      var says = /\((any-)?pointer:\s*(coarse|fine)\)/.exec(text) || /\((any-)?hover:\s*(hover|none)\)/.exec(text);
      if (says) define(answer, 'matches', function () { return (says[2] === 'coarse' || says[2] === 'none') === Boolean(tape.touch); });
      return answer;
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    var fake = fakeStore(name === 'localStorage' ? tape.store : tape.session);
    define(w, name, function () { return fake; });
  });
  // A finger made by a program has no capture to give.
  if (w.Element) ['setPointerCapture', 'releasePointerCapture'].forEach(function (name) { Element.prototype[name] = function () {}; });

  var loaded = d.readyState === 'complete';
  var passLoad = false;
  w.addEventListener('load', function (event) {
    if (passLoad || (event.target !== d && event.target !== w)) return;
    loaded = true;
    if (mode === 'replay') event.stopImmediatePropagation();
    if (wake) wake();
  }, true);

  var result = w.__dotopReplay = { done: false, matched: true, at: 0, ms: tape.ms, progress: 0, checks: 0, errors: errors };
  var loose = false;
  var channel = new MessageChannel();
  var turns = [];
  channel.port1.onmessage = function () { var next = turns.shift(); if (next) next(); };
  function turn() { return new Promise(function (resolve) { turns.push(resolve); channel.port2.postMessage(0); }); }
  function pause() { return new Promise(function (resolve) { var over = false; var go = function () { if (!over) { over = true; resolve(); } }; real.raf(go); real.st(go, 60); }); }
  function astray(what) {
    if (loose) return;
    loose = true;
    result.matched = false;
    result.at = Math.round(clock / 10);
    result.why = what;
  }
  async function until(test, ms) {
    var end = real.now() + ms;
    while (!test()) {
      if (real.now() > end) return false;
      await new Promise(function (resolve) { wake = resolve; real.st(resolve, 50); });
      wake = null;
    }
    return true;
  }
  // A changed game keeps other timers: once the runs differ, the ones long due are let go on their own.
  function overdue() {
    var list = [];
    timers.forEach(function (entry, id) { if (clock - entry.due > 1000) list.push(id); });
    list.sort(function (a, b) { return timers.get(a).due - timers.get(b).due; }).slice(0, 20).forEach(runTimer);
  }

  async function play() {
    var began = real.now();
    var spoke = 0;
    for (var index = 0; index < tape.log.length && mode === 'replay'; index += 1) {
      var step = tape.log[index];
      if (step[0] === 'k') {
        result.checks += 1;
        if (step[1] !== draws || step[2] !== ids - OWN_IDS) astray('state');
        continue;
      }
      var wait = typeof step === 'number' ? step : step[1];
      var at = clock + wait;
      // Fast up to the last three seconds: a program looks at the end.
      var hurry = fast && at < tape.ms * 10 - 30000;
      if (hurry) { if (index % 200 === 0) await pause(); began = real.now() - at / 10; }
      else while (real.now() - began < at / 10) await pause();
      clock = at;
      calls = 0;
      result.progress = Math.round(clock / 10);
      if (typeof step === 'number') { if (loose) overdue(); runFrames(); }
      else if (step[0] === 't') { if (!runTimer(step[2] + OWN_IDS)) { astray('timer'); overdue(); } }
      else if (step[0] === 'e') { try { fire(step); } catch (error) { astray('input'); } }
      else if (step[0] === 'r') {
        var start = starts.get(step[2]);
        if (start) { starts.delete(step[2]); quiet(start); }
        if (await until(function () { return landed.has(step[2]); }, step[2] > asked ? 300 : 8000)) { landed.get(step[2])(); landed.delete(step[2]); }
        else astray('file');
        began = Math.max(began, real.now() - clock / 10);
      } else if (step[0] === 'w') {
        await until(function () { return loaded; }, 15000);
        passLoad = true;
        w.dispatchEvent(new Event('load'));
        began = Math.max(began, real.now() - clock / 10);
      }
      await turn();
      if (real.now() - spoke > 200) { spoke = real.now(); tell({ type: 'dotop:replay-progress', ms: result.progress, total: tape.ms }); }
    }
    result.done = true;
    result.progress = tape.ms;
    tell({ type: 'dotop:replay-end', matched: result.matched, at: result.at, ms: tape.ms, errors: errors.slice(0, 10) });
    if (byProgram) quiet(function () { console.info('[dotop] ' + JSON.stringify(result)); });
  }

  // «Играть отсюда»: the recording is over, the game goes on in the hands of the one who looks.
  function goOn() {
    if (mode !== 'replay') return;
    mode = 'live';
    shift = real.now() - base - clock / 10;
    timers.forEach(function (entry, id) { wind(id, entry, Math.max(0, (entry.due - clock) / 10)); });
    starts.forEach(function (start) { quiet(start); });
    landed.forEach(function (deliver) { deliver(); });
    arm();
  }
  w.addEventListener('message', function (event) {
    if (event.origin !== home || event.source !== w.parent || !event.data) return;
    if (event.data.type === 'dotop:replay-live') { event.stopImmediatePropagation(); goOn(); }
  }, true);

  var begin = function () { ready = true; real.st(play, 0); };
  if (ready) begin(); else w.addEventListener('DOMContentLoaded', begin, true);
  tell({ type: 'dotop:replay-ready', size: tape.size, ms: tape.ms });
  w.__dotopRecorder = { version: VERSION, replay: true };
})();
