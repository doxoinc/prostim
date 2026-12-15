// Scenes 4–11 in the interface layer: the dot becomes the dotop mark, the mark becomes a phone with the real feed,
// the development loop (a review → a prompt for the AI agent; all comments sorted into bugs and ideas), the fix and
// the update, sparks and the contributions showcase, profile looks and promotion, a fork, Linux in a browser tab
// with Claude Code and Codex, and the closing lockup. Real dotop screens sit inside the phone (assets/shots).
import { icon, logoMark, engineMarks } from '../../site/src/icons.js';
import { clamp, lerp, seg, ease, spring, noise1, rng, keys } from './engine.js';
import { w, wEnd, SCENES, DURATION } from './timeline.js';
import { node, words, reveal, place, visible, fmt } from './kit.js';

const SW = 432, SH = 883; // the phone's screen: a 390×797-point screenshot at this width

const CSS = `
  .b-scene { position: absolute; inset: 0; }
  .b-dot { position: absolute; left: 0; top: 0; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #ffd9c8, #ff6a4a 45%, #ff3a6b); box-shadow: 0 0 30px 8px rgba(255, 90, 80, .55), 0 0 90px 30px rgba(255, 70, 90, .25); }
  .b-lock { position: absolute; left: 0; top: 0; display: flex; align-items: center; }
  .b-tile { position: absolute; left: 0; top: 0; background: var(--pearl); box-shadow: 0 30px 90px rgba(0,0,0,.55), inset 0 -6px 18px rgba(0,0,0,.08); }
  .b-mark { position: absolute; left: 0; top: 0; }
  .b-mark svg { width: 100%; height: 100%; overflow: visible; }
  .b-word { position: absolute; left: 0; top: 0; font-weight: 900; letter-spacing: -0.055em; line-height: 1; white-space: nowrap; }
  .b-word.grad { background-image: linear-gradient(100deg, transparent 42%, rgba(255,255,255,.9) 50%, transparent 58%), var(--brand); background-size: 250% 100%, 100% 100%; background-repeat: no-repeat; }
  .b-sub { position: absolute; left: 0; top: 0; font-size: 40px; font-weight: 650; letter-spacing: .02em; color: rgba(255,255,255,.62); white-space: nowrap; }

  .b-phone-wrap { position: absolute; left: 0; top: 0; width: 460px; height: 911px; perspective: 2200px; }
  .b-phone { position: absolute; inset: 0; border-radius: 70px; background: linear-gradient(145deg, #2b2c31, #0c0c0e 40%, #1b1c20); padding: 14px; box-shadow: 0 60px 160px rgba(0,0,0,.7), 0 0 0 2px rgba(255,255,255,.08), inset 0 0 0 2px rgba(255,255,255,.06); transform-style: preserve-3d; }
  .b-screen { position: relative; width: ${SW}px; height: ${SH}px; border-radius: 56px; overflow: hidden; background: #0c0e0d; }
  .b-screen img, .b-screen .lay { position: absolute; left: 0; top: 0; width: ${SW}px; height: ${SH}px; }
  .b-island { position: absolute; left: 50%; top: 26px; width: 118px; height: 34px; margin-left: -59px; border-radius: 20px; background: #000; }
  .b-glare { position: absolute; inset: 0; border-radius: 56px; background: linear-gradient(115deg, rgba(255,255,255,.14), transparent 35%, transparent 70%, rgba(255,255,255,.05)); pointer-events: none; }
  .b-strip { position: absolute; left: 0; top: 0; width: ${SW}px; }
  .b-strip img { position: relative; display: block; }
  .b-pill { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 12px; padding: 14px 26px 14px 18px; border-radius: 999px; background: rgba(28, 29, 34, .86); border: 1.5px solid rgba(255,255,255,.14); font-size: 30px; font-weight: 750; white-space: nowrap; box-shadow: 0 14px 40px rgba(0,0,0,.45); }
  .b-pill svg.i { font-size: 32px; }
  .b-head { position: absolute; left: 0; top: 0; }
  .b-head .kt { position: relative; }
  .b-eyebrow { font-size: 76px; font-weight: 850; color: rgba(255,255,255,.72); letter-spacing: -0.04em; margin-bottom: 10px; }

  .b-ribbon { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .b-node { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 16px; padding: 20px 34px 20px 22px; border-radius: 999px; background: rgba(16, 16, 20, .9); border: 2px solid rgba(255,255,255,.16); font-size: 38px; font-weight: 800; letter-spacing: -0.02em; white-space: nowrap; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
  .b-node i { display: grid; place-items: center; width: 62px; height: 62px; border-radius: 50%; font-size: 34px; }
  .b-node.n1 i { background: rgba(255,255,255,.1); }
  .b-node.n2 i { background: linear-gradient(135deg, #7b5cff, #c9b6ff); color: #140d2c; }
  .b-node.n3 i { background: var(--brand); color: #1a0b06; }

  .b-card { position: absolute; left: 0; top: 0; width: 760px; padding: 30px 34px; border-radius: 36px; background: linear-gradient(180deg, #1a1c1f, #141618); border: 1.5px solid rgba(255,255,255,.1); box-shadow: 0 40px 120px rgba(0,0,0,.6); }
  .b-card .who { display: flex; align-items: center; gap: 18px; font-size: 30px; font-weight: 800; }
  .b-ava { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: linear-gradient(135deg, #ff7aa8, #ff3a6b); color: #fff; font-size: 26px; font-weight: 850; flex: none; }
  .b-card .who small { font-size: 24px; font-weight: 600; color: rgba(255,255,255,.45); }
  .b-kind { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 12px; font-size: 22px; font-weight: 800; }
  .b-kind.bug { background: rgba(255, 92, 92, .16); color: #ff8a8a; }
  .b-kind.idea { background: rgba(255, 200, 70, .16); color: #ffd36a; }
  .b-card p { margin-top: 18px; font-size: 38px; font-weight: 600; line-height: 1.28; letter-spacing: -0.015em; color: rgba(255,255,255,.92); }
  .b-card .acts { display: flex; gap: 30px; margin-top: 18px; font-size: 24px; font-weight: 700; color: rgba(255,255,255,.45); }
  .b-menu { position: absolute; left: 0; top: 0; width: 520px; padding: 12px; border-radius: 30px; background: rgba(32, 33, 38, .96); border: 1.5px solid rgba(255,255,255,.1); box-shadow: 0 30px 90px rgba(0,0,0,.6); }
  .b-menu div { display: flex; align-items: center; gap: 18px; padding: 18px 20px; border-radius: 20px; font-size: 30px; font-weight: 700; color: rgba(255,255,255,.85); }
  .b-menu div svg.i { font-size: 32px; }
  .b-menu .hot { background: linear-gradient(90deg, rgba(123, 92, 255, .35), rgba(201, 182, 255, .18)); color: #fff; }
  .b-tap { position: absolute; left: 0; top: 0; width: 90px; height: 90px; border-radius: 50%; background: rgba(255,255,255,.35); border: 3px solid rgba(255,255,255,.7); }
  .b-prompt { position: absolute; left: 0; top: 0; width: 760px; padding: 30px 34px; border-radius: 36px; background: linear-gradient(180deg, #1b1530, #120e21); border: 1.5px solid rgba(201, 182, 255, .35); box-shadow: 0 40px 120px rgba(40, 20, 90, .5); font-family: var(--mono); }
  .b-prompt .ph { display: flex; align-items: center; gap: 14px; font-family: Inter, sans-serif; font-size: 28px; font-weight: 800; color: #d9ccff; margin-bottom: 18px; }
  .b-prompt .ln { display: flex; gap: 22px; font-size: 25px; line-height: 1.55; white-space: nowrap; }
  .b-prompt .ln b { width: 130px; flex: none; color: rgba(201, 182, 255, .65); font-weight: 700; }
  .b-prompt .ln span { color: #f1edff; font-weight: 500; }
  .b-agent { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 22px; }
  .b-agent .orb { display: grid; place-items: center; width: 190px; height: 190px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #e6dcff, #9a7bff 45%, #4a2fb8); color: #fff; font-size: 92px; box-shadow: 0 0 80px 20px rgba(140, 105, 255, .45); }
  .b-agent b { font-size: 36px; font-weight: 800; color: #d9ccff; }

  .b-mini { position: absolute; left: 0; top: 0; width: 420px; padding: 18px 20px; border-radius: 24px; background: #17191c; border: 1.5px solid rgba(255,255,255,.1); font-size: 23px; font-weight: 600; color: rgba(255,255,255,.85); box-shadow: 0 16px 40px rgba(0,0,0,.45); }
  .b-mini .top { display: flex; align-items: center; gap: 10px; font-size: 20px; font-weight: 800; color: rgba(255,255,255,.55); margin-bottom: 8px; }
  .b-mini .top i { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-style: normal; color: #fff; }
  .b-col { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 14px; font-size: 44px; font-weight: 850; letter-spacing: -0.03em; white-space: nowrap; }
  .b-col em { font-style: normal; display: grid; place-items: center; min-width: 64px; height: 56px; padding: 0 14px; border-radius: 18px; font-size: 32px; }
  .b-col.bug { color: #ff8a8a; } .b-col.bug em { background: rgba(255, 92, 92, .18); }
  .b-col.idea { color: #ffd36a; } .b-col.idea em { background: rgba(255, 200, 70, .18); }

  .b-code { position: absolute; left: 0; top: 0; width: 900px; border-radius: 34px; background: #0e1012; border: 1.5px solid rgba(255,255,255,.1); box-shadow: 0 40px 120px rgba(0,0,0,.6); font-family: var(--mono); overflow: hidden; }
  .b-code .hd { display: flex; align-items: center; gap: 14px; padding: 22px 30px; border-bottom: 1.5px solid rgba(255,255,255,.08); font-size: 26px; font-weight: 700; color: rgba(255,255,255,.8); }
  .b-code .hd .plus { color: #6fe0a0; } .b-code .hd .minus { color: #ff8a8a; }
  .b-code .rows { padding: 18px 0; }
  .b-code .r { position: relative; height: 50px; display: flex; align-items: center; padding: 0 30px; font-size: 26px; white-space: pre; color: rgba(255,255,255,.6); }
  .b-code .r.del { background: rgba(255, 80, 80, .12); color: #ff9a9a; }
  .b-code .r.add { background: rgba(80, 220, 140, .12); color: #8ff0b8; }
  .b-code .r .s { position: absolute; left: 30px; right: 30px; top: 50%; height: 3px; background: #ff8a8a; transform-origin: 0 50%; }
  .b-done { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 14px; padding: 16px 28px 16px 18px; border-radius: 999px; background: rgba(60, 200, 120, .16); border: 2px solid rgba(111, 224, 160, .5); color: #8ff0b8; font-size: 32px; font-weight: 800; white-space: nowrap; }
  .b-done i { display: grid; place-items: center; width: 50px; height: 50px; border-radius: 50%; background: #3fcf85; color: #062012; font-size: 28px; }
  .b-btn { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 16px; padding: 30px 54px; border-radius: 999px; background: var(--brand); color: #1a0806; font-size: 40px; font-weight: 850; letter-spacing: -0.02em; white-space: nowrap; box-shadow: 0 24px 80px rgba(255, 80, 80, .35); }
  .b-btn svg.i { font-size: 40px; stroke-width: 2.4; }
  .b-ver { position: absolute; left: 0; top: 0; padding: 14px 30px; border-radius: 999px; background: var(--brand); color: #1a0806; font-size: 44px; font-weight: 900; letter-spacing: -0.02em; box-shadow: 0 0 60px rgba(255, 110, 80, .6); white-space: nowrap; }
  .b-wave { position: absolute; left: 0; top: 0; width: 200px; height: 200px; border-radius: 50%; border: 6px solid rgba(255, 150, 110, .8); }

  .b-person { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 36px; }
  .b-person .big { width: 220px; height: 220px; font-size: 84px; box-shadow: 0 0 0 8px rgba(255,255,255,.06); }
  .b-person .meta { display: flex; flex-direction: column; gap: 16px; }
  .b-person .meta b { font-size: 64px; font-weight: 850; letter-spacing: -0.04em; }
  .b-person .bar { position: relative; width: 520px; height: 18px; border-radius: 10px; background: rgba(255,255,255,.1); overflow: hidden; }
  .b-person .bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 10px; background: linear-gradient(90deg, #ffb43a, #ffe08a); }
  .b-person .lvl { display: flex; align-items: center; gap: 14px; font-size: 28px; font-weight: 700; color: rgba(255,255,255,.65); }
  .b-person .lvl em { font-style: normal; padding: 4px 14px; border-radius: 12px; background: rgba(255, 201, 74, .18); color: #ffd36a; font-weight: 850; }
  .b-gain { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 12px; font-size: 92px; font-weight: 900; letter-spacing: -0.04em; white-space: nowrap; }
  .b-gain svg.i { font-size: 80px; color: #ffc94a; stroke-width: 2.2; }
  .b-spark { position: absolute; left: 0; top: 0; width: 34px; height: 34px; color: #ffd36a; filter: drop-shadow(0 0 10px rgba(255, 200, 80, .9)); }
  .b-spark svg.i { width: 100%; height: 100%; stroke-width: 2.4; }

  .b-shelf { position: absolute; left: 0; top: 0; transform-style: preserve-3d; }
  .b-vit { position: absolute; left: 0; top: 0; width: 470px; padding: 26px; border-radius: 34px; background: linear-gradient(180deg, rgba(255,255,255,.09), rgba(255,255,255,.035)); border: 1.5px solid rgba(255,255,255,.14); box-shadow: 0 40px 100px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.12); backdrop-filter: blur(20px); }
  .b-vit .row { display: flex; align-items: center; gap: 18px; padding: 12px; border-radius: 20px; transition: none; }
  .b-vit .row + .row { margin-top: 10px; }
  .b-vit .cov { width: 88px; height: 88px; border-radius: 22px; background-size: cover; background-position: center 30%; flex: none; }
  .b-vit .row b { font-size: 34px; font-weight: 850; letter-spacing: -0.03em; }
  .b-vit .row small { display: block; font-size: 22px; font-weight: 650; color: rgba(255,255,255,.5); margin-top: 4px; }
  .b-vit .what { font-size: 27px; font-weight: 650; color: rgba(255,255,255,.88); line-height: 1.3; }
  .b-vit .what .b-kind { margin-right: 10px; }
  .b-vit .rew { display: flex; flex-wrap: wrap; gap: 10px; }
  .b-vit .rew span { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 14px; font-size: 24px; font-weight: 800; background: rgba(255, 201, 74, .14); color: #ffd36a; }
  .b-vit .rew span.ok { background: rgba(80, 220, 140, .14); color: #8ff0b8; }
  .b-vit .rew span.ai { background: rgba(166, 139, 255, .16); color: #c9b6ff; }
  .b-vit .rew svg.i { font-size: 24px; }
  .b-vit .hl { box-shadow: 0 0 0 3px rgba(255, 211, 106, .0); }
  .b-vtitle { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 26px; white-space: nowrap; }
  .b-vtitle .b-ava { width: 96px; height: 96px; font-size: 38px; }
  .b-vtitle b { display: block; font-size: 52px; font-weight: 850; letter-spacing: -0.04em; }
  .b-vtitle small { display: block; font-size: 28px; font-weight: 650; color: rgba(255,255,255,.6); margin-top: 6px; }

  .b-prof { position: absolute; left: 0; top: 0; width: 980px; height: 430px; border-radius: 44px; overflow: hidden; background: #141518; border: 1.5px solid rgba(255,255,255,.1); box-shadow: 0 40px 120px rgba(0,0,0,.6); }
  .b-prof .ban { position: absolute; left: 0; right: 0; top: 0; height: 230px; }
  .b-prof .b-ava { position: absolute; left: 50px; top: 160px; width: 160px; height: 160px; font-size: 60px; border: 8px solid #141518; }
  .b-prof .nm { position: absolute; left: 240px; top: 250px; font-size: 56px; font-weight: 900; letter-spacing: -0.04em; }
  .b-prof .hd { position: absolute; left: 240px; top: 322px; font-size: 28px; font-weight: 650; color: rgba(255,255,255,.55); }
  .b-prof .badge { position: absolute; right: 44px; top: 262px; display: flex; align-items: center; gap: 10px; padding: 12px 22px; border-radius: 999px; font-size: 26px; font-weight: 850; }
  .b-prof .wipe { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgba(255,255,255,.6) 50%, transparent 70%); mix-blend-mode: overlay; }
  .b-bal { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 12px; padding: 14px 26px 14px 20px; border-radius: 999px; background: rgba(255, 201, 74, .14); border: 1.5px solid rgba(255, 211, 106, .4); color: #ffd36a; font-size: 34px; font-weight: 850; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .b-bal svg.i { font-size: 34px; }
  .b-rank { position: absolute; left: 0; top: 0; width: 820px; height: 112px; display: flex; align-items: center; gap: 22px; padding: 0 26px; border-radius: 30px; background: #17191c; border: 1.5px solid rgba(255,255,255,.08); }
  .b-rank .n { width: 54px; font-size: 34px; font-weight: 850; color: rgba(255,255,255,.4); text-align: center; }
  .b-rank .cov { width: 76px; height: 76px; border-radius: 20px; background-size: cover; background-position: center 30%; }
  .b-rank b { font-size: 34px; font-weight: 800; letter-spacing: -0.02em; flex: 1; }
  .b-rank .up { display: flex; align-items: center; gap: 10px; padding: 12px 22px; border-radius: 999px; background: var(--brand); color: #1a0806; font-size: 26px; font-weight: 850; }
  .b-rank.mine { border-color: rgba(255, 140, 100, .6); background: linear-gradient(90deg, rgba(255, 70, 100, .16), rgba(255, 160, 60, .1)); }
  .b-crown { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 10px; padding: 10px 20px; border-radius: 999px; background: linear-gradient(90deg, #ffb43a, #ffe08a); color: #2a1a00; font-size: 26px; font-weight: 900; white-space: nowrap; }

  .b-proj { position: absolute; left: 0; top: 0; width: 380px; border-radius: 36px; overflow: hidden; background: #141518; border: 1.5px solid rgba(255,255,255,.12); box-shadow: 0 40px 110px rgba(0,0,0,.6); }
  .b-proj .cv { height: 420px; background-size: cover; background-position: center top; }
  .b-proj .ft { padding: 22px 26px 26px; }
  .b-proj .ft b { display: flex; align-items: center; gap: 12px; font-size: 38px; font-weight: 850; letter-spacing: -0.03em; white-space: nowrap; }
  .b-proj .ft b .b-ava { width: 44px; height: 44px; font-size: 18px; }
  .b-proj .chips { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
  .b-proj .chips span { display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 12px; background: rgba(255,255,255,.08); font-size: 22px; font-weight: 750; color: rgba(255,255,255,.75); white-space: nowrap; }
  .b-proj .chips span.new { background: rgba(255, 140, 100, .18); color: #ffb08a; }
  .b-fbtn { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 14px; padding: 22px 40px 22px 32px; border-radius: 999px; background: var(--pearl); color: #0b0b0c; font-size: 36px; font-weight: 850; white-space: nowrap; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
  .b-fbtn svg.i { font-size: 38px; stroke-width: 2.4; }

  .b-term { position: absolute; inset: 0; background: #07090a; font-family: var(--mono); color: #c8d2cf; }
  .b-term .bar { display: flex; align-items: center; gap: 10px; height: 118px; padding: 52px 22px 0; background: #16181a; font-family: Inter, sans-serif; }
  .b-term .addr { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 46px; border-radius: 14px; background: rgba(255,255,255,.08); font-size: 19px; font-weight: 650; color: rgba(255,255,255,.75); }
  .b-term .tabs { display: flex; gap: 6px; padding: 10px 14px 0; background: #16181a; font-family: Inter, sans-serif; }
  .b-term .tabs span { padding: 10px 16px; border-radius: 12px 12px 0 0; font-size: 17px; font-weight: 700; color: rgba(255,255,255,.5); }
  .b-term .tabs span.on { background: #07090a; color: #fff; }
  .b-term .log { position: absolute; left: 0; right: 0; top: 170px; bottom: 0; padding: 14px 18px; overflow: hidden; font-size: 15.5px; line-height: 1.5; white-space: pre; }
  .b-term .log .g { color: #7ee2a8; } .b-term .log .d { color: rgba(200, 210, 207, .5); } .b-term .log .p { color: #fff; font-weight: 700; } .b-term .log .c { color: #ffb08a; }
  .b-laptop { position: absolute; left: 0; top: 0; width: 560px; height: 380px; }
  .b-laptop svg { width: 100%; height: 100%; overflow: visible; }
  .b-eng { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 18px; padding: 16px 34px 16px 16px; border-radius: 999px; background: rgba(24, 25, 29, .92); border: 1.5px solid rgba(255,255,255,.14); font-size: 38px; font-weight: 850; letter-spacing: -0.02em; white-space: nowrap; box-shadow: 0 24px 70px rgba(0,0,0,.55); }
  .b-eng .mk { width: 66px; height: 66px; border-radius: 18px; overflow: hidden; display: grid; place-items: center; background: #fff; }
  .b-eng .mk svg { width: 100%; height: 100%; }
  .b-url { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 14px; padding: 18px 40px; border-radius: 999px; background: rgba(255,255,255,.08); border: 1.5px solid rgba(255,255,255,.16); font-size: 40px; font-weight: 800; letter-spacing: -0.01em; white-space: nowrap; }
`;

export async function createActB({ W, H, TALL, world, covers, ui, type, image }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = node(ui, 'layer');
  const top = node(type, 'layer');
  const shot = name => `assets/shots/${name}.png`;
  const coverOf = name => covers.find(img => img.src.includes(`cover-${name}.`)).src;
  await Promise.all(['card-whale', 'card-termy', 'card-pulse', 'card-kadr', 'card-kadr-updated', 'chrome-feed', 'grid3', 'linux-done'].map(name => image(shot(name))));
  const S = name => node(root, 'b-scene', '', 'div') && root.lastChild;
  const CX = W / 2, CY = H / 2;
  const R = rng(99);

  /* ============ 4 · dot → mark → dotop → phone ============ */
  const s4 = S('dotop');
  const dotEl = node(s4, 'b-dot');
  const tile = node(s4, 'b-tile');
  const mark = node(s4, 'b-mark', logoMark.replace('<svg', '<svg class="arch"'));
  const archPath = mark.querySelector('path');
  const markDot = mark.querySelector('circle');
  archPath.setAttribute('pathLength', '1');
  const word = node(s4, 'b-word grad', 'dotop'); // a light sweeps across the letters: a second background layer, clipped to the text
  const sub = node(s4, 'b-sub', 'do · top · app');
  // The phone, reused through scene 6.
  const phoneWrap = node(root, 'b-phone-wrap');
  const phone = node(phoneWrap, 'b-phone');
  const screen = node(phone, 'b-screen');
  const strip = node(screen, 'b-strip', ['card-whale', 'card-termy', 'card-pulse', 'card-kadr'].map(n => `<img src="${shot(n)}">`).join(''));
  const gridImg = node(screen, 'lay', `<img src="${shot('grid3')}">`);
  const chrome = node(screen, 'lay', `<img src="${shot('chrome-feed')}">`);
  const updated = node(screen, 'lay', `<img src="${shot('card-kadr-updated')}">`);
  const linuxShot = node(screen, 'lay', `<img src="${shot('linux-done')}">`);
  const term = node(screen, 'b-term', `<div class="bar"><span class="addr">${icon('lock')}dotop.app/#/ai</span></div><div class="tabs"><span>Лента</span><span class="on">Linux · терминал</span><span>ИИ-мир</span></div><div class="log"></div>`);
  const termLog = term.querySelector('.log');
  node(phone, 'b-island');
  node(phone, 'b-glare');
  const morph = node(root, 'b-tile');
  root.insertBefore(morph, s4); // under the mark, so the mark rides on the growing tile instead of vanishing behind it
  const head4 = node(top, 'b-head');
  const h4a = node(head4, 'b-eyebrow', 'Как ТикТок —');
  const h4b = words(head4, [['только', w('только')], ['для', w('для', 24)], ['\n'], ['проектов', w('проектов', 24)]], { size: TALL ? 100 : 112, weight: 900, align: TALL ? 'center' : 'left' });
  const head4c = node(top, 'b-head');
  const h4c = words(head4c, [['Лента', w('Лента', 25)], ['—', w('подстраивается')], ['\n'], ['лично', w('лично')], ['<span class="grad">под&nbsp;тебя</span>', w('под', 26.8)]], { size: TALL ? 100 : 112, weight: 900, align: TALL ? 'center' : 'left' });
  const interests = [['gamepad', 'Игры'], ['code', 'Инструменты'], ['sparkle', 'ИИ'], ['palette', 'Дизайн'], ['image', 'Пиксель-арт'], ['terminal', 'Терминалы']]
    .map(([ic, label], index) => ({ el: node(root, 'b-pill', `${icon(ic)}${label}`), at: w('подстраивается') - 0.1 + index * 0.12, from: index }));

  /* ============ 5 · the loop, a review becomes a prompt, all comments sorted ============ */
  const s5 = S('loop');
  const ribbon = node(s5, 'b-scene', `<svg class="b-ribbon" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="rg" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ff3a6b"/><stop offset=".5" stop-color="#a68bff"/><stop offset="1" stop-color="#ffa63a"/></linearGradient><filter id="rglow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="18"/></filter></defs><path class="glow" fill="none" stroke="url(#rg)" stroke-width="70" stroke-linecap="round" opacity=".55" filter="url(#rglow)"/><path class="core" fill="none" stroke="url(#rg)" stroke-width="30" stroke-linecap="round"/></svg>`);
  const ribbonPaths = [...ribbon.querySelectorAll('path')];
  const ribbonD = TALL
    ? `M ${W * 0.25} -120 C ${W * 0.1} ${H * 0.2}, ${W * 0.9} ${H * 0.3}, ${W * 0.6} ${H * 0.5} S ${W * 0.1} ${H * 0.8}, ${W * 0.7} ${H + 140}`
    : `M -160 ${H * 0.72} C ${W * 0.18} ${H * 0.78}, ${W * 0.28} ${H * 0.42}, ${W * 0.5} ${H * 0.5} S ${W * 0.82} ${H * 0.66}, ${W + 160} ${H * 0.3}`;
  ribbonPaths.forEach(p => { p.setAttribute('d', ribbonD); p.setAttribute('pathLength', '1'); p.style.strokeDasharray = '1 1'; });
  const nodes5 = [['n1', 'comment', 'Отзыв', w('быстрый')], ['n2', 'sparkle', 'ИИ-агент', w('цикл')], ['n3', 'up', 'Обновление', w('разработки')]]
    .map(([cls, ic, label, at]) => ({ el: node(s5, `b-node ${cls}`, `<i>${icon(ic)}</i>${label}`), at }));
  const nodePos = TALL ? [[0.36, 0.2], [0.6, 0.5], [0.44, 0.8]] : [[0.2, 0.66], [0.5, 0.5], [0.8, 0.43]];
  const head5 = node(top, 'b-head');
  const h5 = words(head5, [['Быстрый', w('быстрый')], ['цикл', w('цикл')], ...(TALL ? [['\n']] : []), ['разработки', w('разработки')]], { size: TALL ? 108 : 140, weight: 900 });
  const comment = node(s5, 'b-card', `<div class="who"><span class="b-ava">МК</span><span>Мира Котова <small>· сейчас</small></span><span class="b-kind bug">${icon('bug')}Баг</span></div><p>Нашла баг: экспорт обрезает тень, если она снизу</p><div class="acts"><span>Ответить</span><span>··· Ещё</span></div>`);
  const menu = node(s5, 'b-menu', `<div>${icon('tag')}Тип отзыва: баг</div><div class="hot">${icon('sparkle')}В задачу ИИ как есть</div><div>${icon('check')}Помогло</div>`);
  const tap = node(s5, 'b-tap');
  const prompt = node(s5, 'b-prompt', `<div class="ph">${icon('sparkle')}Задача для ИИ-агента</div>${[['Проект', 'Кадр · ~/kadr'], ['Файлы', 'src/export.ts · src/canvas.ts'], ['Отзыв', '«Экспорт обрезает тень» — Мира'], ['Сделай', 'воспроизведи → исправь → тест']].map(([k, v]) => `<div class="ln"><b>${k}</b><span>${v}</span></div>`).join('')}`);
  const promptLines = [...prompt.querySelectorAll('.ln')];
  const agent = node(s5, 'b-agent', `<div class="orb">${icon('sparkle')}</div><b>ИИ-агент</b>`);
  const agentOrb = agent.querySelector('.orb');
  const head5b = node(top, 'b-head');
  const h5b = words(head5b, [['Отзыв', w('отзыв', 30)], ['—', w('одной')], ['одной', w('одной')], ['кнопкой', w('кнопкой')]], { size: TALL ? 76 : 96, weight: 900, align: TALL ? 'center' : 'left' });
  const head5c = node(top, 'b-head');
  const h5c = words(head5c, [['Промпт', w('промпт')], ['с', w('с', 33.6)], ['контекстом', w('контекстом')], ...(TALL ? [['\n']] : []), ['проекта', w('проекта', 34)]], { size: TALL ? 84 : 96, weight: 900, align: TALL ? 'center' : 'left' });
  const minis = [
    ['МК', '#ff5b8a', 'Экспорт обрезает тень снизу', 'bug'], ['ВЛ', '#ff9a5b', 'Добавьте экспорт сразу в GIF', 'idea'], ['ГС', '#7c8bff', 'Подпишись на мой канал', 'noise'],
    ['ТА', '#3fcf85', 'На ретине скрины размытые', 'bug'], ['СП', '#c96bff', 'огонь!!!', 'noise'], ['НР', '#ffcc4a', 'Нужна тёмная рамка', 'idea'],
    ['ВЛ', '#ff9a5b', 'Вставка из буфера на Windows', 'bug'], ['КЛ', '#5bc8ff', 'Шаблоны для сторис!', 'idea'], ['АМ', '#ff6b6b', 'Скругление уголков бы', 'idea'],
    ['ДР', '#8bd45b', 'Подпись пропадает после темы', 'bug'], ['ЕК', '#ff8ad8', 'го ещё', 'noise'], ['ИП', '#ffa63a', 'Экспорт в WebP', 'idea'],
    ['ОС', '#6fa8ff', 'Своя палитра для фона', 'idea'], ['РБ', '#ffd36a', 'топ', 'noise']
  ].map(([ini, color, text, kind], index) => ({ el: node(s5, 'b-mini', `<div class="top"><i style="background:${color}">${ini}</i>${kind === 'bug' ? 'Баг' : kind === 'idea' ? 'Предложение' : 'Комментарий'}</div>${text}`), kind, index, rx: R() * 2 - 1, ry: R() * 2 - 1, rz: R() * 2 - 1, rr: R() }));
  const head5d = node(top, 'b-head');
  const h5d = words(head5d, [['Все', w('все')], ['комменты', w('комменты')], ['—', w('разобранные')], ...(TALL ? [['\n']] : []), ['на', w('на', 37)], ['<span style="color:#ff8a8a">баги</span>', w('баги')], ['и', w('и', 37.5)], ['<span style="color:#ffd36a">предложения</span>', w('предложения')]], { size: TALL ? 84 : 88, weight: 900 });
  const colBug = node(s5, 'b-col bug', `${icon('bug')}Баги<em>4</em>`);
  const colIdea = node(s5, 'b-col idea', `${icon('bulb')}Предложения<em>6</em>`);

  /* ============ 6 · the fix, the update ============ */
  const s6 = S('ship');
  const code = node(s6, 'b-code', `<div class="hd">${icon('file')}src/export.ts<span style="flex:1"></span><span class="plus">+3</span><span class="minus">−2</span></div><div class="rows">${[
    ['', 'export function exportPng(shot) {'], ['', '  const { blur, y } = shot.shadow'], ['del', '  const pad = shot.padding'], ['del', '  return render(box.grow(pad))'],
    ['add', '  const pad = shot.padding + blur * 2'], ['add', '  const low = Math.max(0, y) + blur'], ['add', '  return render(box.grow(pad, pad + low))'], ['', '}']
  ].map(([kind, text]) => `<div class="r ${kind}">${text.replace(/</g, '&lt;')}${kind === 'del' ? '<i class="s"></i>' : ''}</div>`).join('')}</div>`);
  const codeRows = [...code.querySelectorAll('.r')];
  const done = node(s6, 'b-done', `<i>${icon('check')}</i>Исправлено · 4 бага`);
  const ship = node(s6, 'b-btn', `${icon('send')}Опубликовать обновление`);
  const tap6 = node(s6, 'b-tap');
  const ver = node(s6, 'b-ver', '2.0.1');
  const wave = node(s6, 'b-wave');
  const head6 = node(top, 'b-head');
  const h6 = words(head6, [['Починил', w('починил')], ['—', w('и', 39.4)], ...(TALL ? [['\n']] : []), ['<span class="grad">обновил</span>', w('выпускаешь')]], { size: TALL ? 100 : 112, weight: 900, align: TALL ? 'center' : 'left' });

  /* ============ 7 · sparks, rating, the showcase ============ */
  const s7 = S('sparks');
  const person = node(s7, 'b-person', `<span class="b-ava big">МК</span><span class="meta"><b>Мира Котова</b><span class="lvl">Рейтинг помощи <em>ур. 4</em></span><span class="bar"><i></i></span></span>`);
  const personBar = person.querySelector('.bar i'), personLvl = person.querySelector('.lvl em');
  const gain = node(s7, 'b-gain', `${icon('sparkle')}<span class="grad-g">+50 искр</span>`);
  const sparks = Array.from({ length: 34 }, (_, index) => ({ el: node(s7, 'b-spark', icon('sparkle')), at: w('получает') - 0.35 + index * 0.035, a: R(), b: R(), s: 0.6 + R() * 0.9 }));
  const head7a = node(top, 'b-head');
  const h7a = words(head7a, [['Кто', w('кто', 41.8)], ['помог', w('помог', 41.9)], ['—', w('получает')], ...(TALL ? [['\n']] : []), ['получает', w('получает')], ['<span class="grad-g">искры</span>', w('искры', 42)]], { size: TALL ? 92 : 104, weight: 900 });
  const vtitle = node(s7, 'b-vtitle', `<span class="b-ava">МК</span><span><b>Витрина вкладов</b><small>Помогла 5 проектам · пригодилось 9 отзывов</small></span>`);
  const shelf = node(s7, 'b-shelf');
  const vits = [
    ['kadr', 'Кадр', 'Инструменты', 'bug', 'Баг', '«Экспорт обрезает тень»', [['ok', 'check', 'Учтено в 2.0.1'], ['', 'sparkle', '+50 искр']]],
    ['whale', 'Небесный кит', 'Игры', 'idea', 'Идея', '«Уровень над облаками»', [['ok', 'check', 'Помогло'], ['', 'sparkle', '+20 искр']]],
    ['termy', 'Termy', 'Инструменты', 'bug', 'Тест', '«Сборка на Windows»', [['', 'gift', 'Ранний доступ']]],
    ['pulse', 'Пульс', 'Сайты', 'bug', 'Баг', '«График скачет»', [['ai', 'sparkle', 'У ИИ']]],
    ['palette', 'Палитра', 'Дизайн', 'idea', 'Отзыв', '«Демо ★★★★★»', [['', 'sparkle', '+10 искр']]]
  ].map(([cov, name, cat, kind, kindLabel, what, rew]) => node(shelf, 'b-vit', `<div class="row who"><span class="cov" style="background-image:url(${coverOf(cov)})"></span><span><b>${name}</b><small>${cat}</small></span></div><div class="row what"><span><span class="b-kind ${kind}">${icon(kind === 'bug' ? 'bug' : 'bulb')}${kindLabel}</span>${what}</span></div><div class="row rew">${rew.map(([cls, ic, label]) => `<span class="${cls}">${icon(ic)}${label}</span>`).join('')}</div>`));
  const head7 = node(top, 'b-head');
  const h7 = words(head7, [['Кому', w('кому')], ['помог,', w('помог', 47.9)], ['чем', w('чем')], ...(TALL ? [['\n']] : []), ['и', w('и', 48.85)], ['какие', w('какие')], ['<span class="grad-g">награды</span>', w('награды')]], { size: TALL ? 80 : 88, weight: 900 });

  /* ============ 8 · profile looks, promotion ============ */
  const s8 = S('style');
  const prof = node(s8, 'b-prof', `<div class="ban"></div><span class="b-ava">МК</span><span class="nm">Мира Котова</span><span class="hd">@mira · помогла 5 проектам</span><span class="badge"></span><div class="wipe"></div>`);
  const ban = prof.querySelector('.ban'), profAva = prof.querySelector('.b-ava'), profName = prof.querySelector('.nm'), badge = prof.querySelector('.badge'), wipe = prof.querySelector('.wipe');
  const looks = [
    { ban: 'linear-gradient(120deg, #1d1f25, #2a2d35)', ring: '#141518', name: '#fff', badge: ['rgba(255,255,255,.1)', 'rgba(255,255,255,.7)', 'Обычный'] },
    { ban: 'radial-gradient(120% 140% at 20% 0%, #7b5cff, #2b1a6e 55%, #0f0b24)', ring: '#9a7bff', name: '#e8deff', badge: ['rgba(166,139,255,.2)', '#d9ccff', 'Аврора'] },
    { ban: 'linear-gradient(110deg, #ff3a6b, #ff7a4a 50%, #ffb03a)', ring: '#ff7a4a', name: '#ffd9c0', badge: ['rgba(255,120,80,.2)', '#ffb08a', 'Закат'] },
    { ban: 'linear-gradient(120deg, #f4f1ea, #d9d2c3 60%, #b79a5b)', ring: '#e8c56a', name: '#ffe9b0', badge: ['rgba(232,197,106,.2)', '#ffe08a', 'Перламутр'] }
  ];
  const bal = node(s8, 'b-bal', `${icon('sparkle')}<span>1 240</span>`);
  const balNum = bal.querySelector('span');
  const ranks = [['f3', 'Звёздный путь'], ['aurora', 'Северное сияние'], ['flowboard', 'Flowboard'], ['drift', 'Дрифт'], ['pixel', 'Пиксельная кузня'], ['kadr', 'Кадр']]
    .map(([cov, name], index) => node(s8, `b-rank ${name === 'Кадр' ? 'mine' : ''}`, `<span class="n">${index + 1}</span><span class="cov" style="background-image:url(${coverOf(cov)})"></span><b>${name}</b>${name === 'Кадр' ? `<span class="up">${icon('up')}Продвинуть</span>` : ''}`));
  const crown = node(s8, 'b-crown', `${icon('crown')}Топ ленты`);
  const tap8 = node(s8, 'b-tap');
  const head8 = node(top, 'b-head');
  const br = TALL ? [['\n']] : [];
  const h8 = words(head8, [['Оформи', w('оформить')], ['профиль', w('профиль')], ...br, ['<span class="grad">по-своему</span>', w('по-своему')]], { size: TALL ? 96 : 112, weight: 900 });
  const head8b = node(top, 'b-head');
  const h8b = words(head8b, [['Продвинь', w('продвинуть')], ['проект', w('свой')], ['—', w('проект', 53.5)], ...br, ['<span class="grad">до&nbsp;топа</span>', w('проект', 53.5) + 0.2]], { size: TALL ? 86 : 112, weight: 900 });

  /* ============ 9 · fork ============ */
  const s9 = S('fork');
  const projA = node(s9, 'b-proj', `<div class="cv" style="background-image:url(${coverOf('termy')})"></div><div class="ft"><b>Termy</b><div class="chips"><span>${icon('globe')}Публичный</span><span>${icon('code')}Открытый код</span></div></div>`);
  const projB = node(s9, 'b-proj', `<div class="cv" style="background-image:url(${coverOf('termy')})"></div><div class="ft"><b><span class="b-ava">Я</span>Termy · моя</b><div class="chips"><span class="new f1">${icon('plus')}Темы</span><span class="new f2">${icon('plus')}Плагины</span><span class="new f3">${icon('sparkle')}ИИ-подсказки</span></div></div>`);
  const projBcv = projB.querySelector('.cv');
  const forkChips = [...projB.querySelectorAll('.chips span')];
  const forkBtn = node(s9, 'b-fbtn', `${icon('fork')}Форк`);
  const tap9 = node(s9, 'b-tap');
  const branch = node(s9, 'b-scene', `<svg class="b-ribbon" viewBox="0 0 ${W} ${H}"><path class="main" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="10" stroke-linecap="round"/><path class="br" fill="none" stroke="url(#bg9)" stroke-width="10" stroke-linecap="round"/><defs><linearGradient id="bg9" x1="0" x2="1"><stop offset="0" stop-color="#ff3a6b"/><stop offset="1" stop-color="#ffa63a"/></linearGradient></defs><g class="dots"></g></svg>`);
  const [mainPath, brPath] = [branch.querySelector('.main'), branch.querySelector('.br')];
  const dotsG = branch.querySelector('.dots');
  s9.insertBefore(branch, s9.firstChild); // the lines run under the cards
  const head9 = node(top, 'b-head');
  const h9 = words(head9, [['Нашёл', w('Нашёл')], ['публичный', w('публичный')], ...(TALL ? [['\n']] : []), ['проект?', w('проект?', 55)]], { size: TALL ? 92 : 100, weight: 900, align: TALL ? 'center' : 'left' });
  const head9b = node(top, 'b-head');
  const h9b = words(head9b, [['Форк', w('форк')], ['—', w('и', 56.4)], ['и', w('и', 56.4)], ['<span class="grad">развивай</span>', w('развивай')]], { size: TALL ? 92 : 100, weight: 900, align: TALL ? 'center' : 'left' });

  /* ============ 10 · Linux in a tab ============ */
  const s10 = S('linux');
  const laptop = node(s10, 'b-laptop', `<svg viewBox="0 0 560 380"><path d="M90 30 h380 a16 16 0 0 1 16 16 v240 h-412 v-240 a16 16 0 0 1 16 -16 z" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="10" stroke-linejoin="round" pathLength="1"/><path d="M20 300 h520 l-30 50 h-460 z" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="10" stroke-linejoin="round" pathLength="1"/><path d="M60 360 L500 20" stroke="#ff6b6b" stroke-width="14" stroke-linecap="round" pathLength="1"/></svg>`);
  const lapPaths = [...laptop.querySelectorAll('path')];
  lapPaths.forEach(p => { p.style.strokeDasharray = '1 1'; });
  const head10 = node(top, 'b-head');
  const h10 = words(head10, [['Нет', w('Нет', 57.9)], ['компьютера?', w('компьютера')]], { size: TALL ? 100 : 128, weight: 900 });
  const head10b = node(top, 'b-head');
  const h10b = words(head10b, [['<span class="grad">Linux</span>', w('Линукс')], ['во', w('во')], ['вкладке', w('вкладке')], ['\n'], ['браузера', w('браузера')]], { size: TALL ? 96 : 108, weight: 900, align: TALL ? 'center' : 'left' });
  const engClaude = node(s10, 'b-eng', `<span class="mk">${engineMarks.claude}</span>Claude Code`);
  const engCodex = node(s10, 'b-eng', `<span class="mk">${engineMarks.openai}</span>Codex`);
  const bootLines = [
    ['d', '[    0.000000] Linux version 6.6.32 (dotop) #1 SMP'], ['d', '[    0.000000] Command line: console=ttyS0 root=/dev/vda'], ['d', '[    0.004113] Memory: 1024MB available'],
    ['d', '[    0.112908] smp: Bringing up secondary CPUs …'], ['d', '[    0.201447] virtio_blk virtio1: [vda] 8388608 512-byte'], ['d', '[    0.311020] EXT4-fs (vda): mounted filesystem'],
    ['d', '[    0.402771] NET: Registered PF_INET6 protocol family'], ['g', '[  OK  ] Started systemd-journald.service'], ['g', '[  OK  ] Reached target Local File Systems'],
    ['g', '[  OK  ] Started Network Manager'], ['g', '[  OK  ] Reached target Multi-User System'], ['', ''], ['', 'Debian GNU/Linux 12 dotop ttyS0'], ['', ''],
    ['p', 'mira@dotop:~/kadr$ <span class="c">claude</span>'], ['', ''], ['c', '✻ Welcome to Claude Code'], ['d', '  /help for help · cwd: ~/kadr'], ['', ''],
    ['p', '> почини экспорт тени по отзыву Миры'], ['d', '  Читаю src/export.ts …']
  ];
  termLog.innerHTML = bootLines.map(([cls, text]) => `<div class="${cls}">${text || '&nbsp;'}</div>`).join('');
  const termRows = [...termLog.children];

  /* ============ 11 · the end ============ */
  const s11 = S('end');
  const tagline = node(top, 'b-head');
  const tg = words(tagline, [['Соцсеть', w('соцсеть')], ['для', w('для', 64.4)], ['тех,', w('тех')], ['кто', w('кто', 65)], ['<span class="grad">создаёт</span>', w('создаёт')]], { size: TALL ? 70 : 84, weight: 900 });
  const url = node(s11, 'b-url', `${icon('globe')}dotop.app`);

  // The lockup (tile + mark + word) at a given centre and size; morph 0 = dot only … 1 = full logo.
  function lockup(t, { x, y, size, arch, tileK, wordK, stack, shineK }) {
    const tileSize = size, markSize = size * 0.7;
    const total = stack ? tileSize : tileSize + size * 0.22 + size * 1.95 * wordK;
    const tileX = stack ? x : x - total / 2 + tileSize / 2;
    const tileY = stack ? y - size * 0.32 * wordK : y;
    // Tile
    const ts = tileSize * (0.3 + 0.7 * tileK);
    tile.style.width = tile.style.height = `${ts}px`;
    tile.style.borderRadius = `${ts * 0.285}px`;
    tile.style.opacity = String(clamp(tileK * 2));
    place(tile, tileX, tileY);
    // Mark: its dot sits where the tile's mark dot is.
    mark.style.width = mark.style.height = `${markSize}px`;
    place(mark, tileX, tileY);
    archPath.style.strokeDasharray = '1 1';
    archPath.style.strokeDashoffset = String(1 - arch);
    mark.style.color = tileK > 0.5 ? '#0b0b0c' : '#f2f1ee';
    markDot.style.opacity = tileK > 0 || arch > 0 ? '1' : '0';
    // Word
    word.style.fontSize = `${size * 0.95}px`;
    word.style.opacity = String(wordK);
    const wordX = stack ? x : tileX + tileSize / 2 + size * 0.22;
    const wordY = stack ? y + size * 0.62 : y - size * 0.06;
    word.style.transform = stack
      ? `translate(${wordX}px, ${wordY + (1 - wordK) * 40}px) translate(-50%, -50%)`
      : `translate(${wordX - (1 - wordK) * 60}px, ${wordY}px) translate(0, -50%)`;
    word.style.clipPath = stack ? '' : `inset(-20% ${100 - wordK * 100}% -30% 0)`;
    word.style.backgroundPosition = `${lerp(110, -10, shineK)}% 0, 0 0`;
    return { tileX, tileY, markSize };
  }

  // Where the mark's dot is relative to the mark's centre (the mark is 64 units, its dot at 32,43).
  const markDotOffset = markSize => (43 - 32) / 64 * markSize;

  function placePhone(x, y, scale, ry = 0, rx = 0, rz = 0, extra = '') {
    phoneWrap.style.transform = `translate(${x - 230}px, ${y - 455.5}px) scale(${scale}) ${extra}`;
    phone.style.transform = `rotateY(${ry}deg) rotateX(${rx}deg) rotateZ(${rz}deg)`;
  }
  const layers = { strip, gridImg, chrome, updated, linuxShot, term };
  const screenShow = which => { for (const k in layers) layers[k].style.display = which.includes(k) ? '' : 'none'; };

  const headAt = (el, x, y, align = 'center') => {
    if (align === 'left') el.style.transform = `translate(${x}px, ${y}px) translate(0, -50%)`;
    else place(el, x, y);
  };

  function update(t) {
    const on = t > SCENES.dotop[0] - 0.3;
    root.style.display = top.style.display = on ? '' : 'none';
    if (!on) return;
    // Every head and the morphing tile start hidden; each scene shows its own.
    [head4, head4c, head5, head5b, head5c, head5d, head6, head7a, head7, head8, head8b, head9, head9b, head10, head10b, tagline, morph].forEach(el => visible(el, false));
    const sceneOn =(el, [a, b], pad = 0.25) => visible(el, t > a - pad && t < b + pad);
    const PHONE_X = TALL ? CX : W * 0.7, PHONE_Y = TALL ? H * 0.6 : CY, PHONE_S = TALL ? 1.08 : 0.94;
    const LEFT_X = TALL ? CX : 150, LEFT_Y = TALL ? H * 0.16 : CY;

    /* 4 */
    const t4 = SCENES.dotop, tMy = w('мы'), tMade = w('сделали'), tDutop = w('дутоп'), tEto = w('Это');
    let phoneOn = false;
    if (sceneOn(s4, [t4[0], w('Это') + 0.6], 0.3)) {
      // The dot glides from where the 3D drop was to the centre.
      const from = world.dotScreen();
      const glide = ease.inOutCubic(seg(t, t4[0] - 0.1, tMy));
      const dx = lerp(from.x, CX, glide), dy = lerp(from.y, CY, glide);
      const born = ease.outCubic(seg(t, t4[0] - 0.14, t4[0] - 0.02));
      const size = TALL ? 300 : 280;
      const arch = ease.inOutCubic(seg(t, tMade - 0.35, tDutop - 0.05));
      const tileK = spring(t, tDutop - 0.08, { stiffness: 170, damping: 11 });
      const wordK = ease.outExpo(seg(t, tDutop + 0.05, tDutop + 0.6));
      const toPhone = ease.inOutCubic(seg(t, tEto - 0.15, tEto + 0.45));
      const lock = lockup(t, { x: CX, y: CY - (TALL ? 60 : 0), size, arch, tileK: clamp(tileK, 0, 1.15), wordK: wordK * (1 - clamp(toPhone * 3.5)), stack: TALL, shineK: seg(t, tDutop + 0.4, tDutop + 1.3) });
      // The DOM dot: until the tile comes, it is the mark's dot.
      const md = markDotOffset(lock.markSize);
      const dotK = ease.inOutCubic(seg(t, tMy - 0.2, tMade));
      const dSize = lerp(44, (5 / 32) * lock.markSize * 2, dotK);
      dotEl.style.width = dotEl.style.height = `${dSize}px`;
      place(dotEl, lerp(dx, lock.tileX, dotK), lerp(dy, lock.tileY + md, dotK));
      dotEl.style.opacity = String(born * (1 - clamp(tileK * 3)));
      mark.style.opacity = String(clamp(arch * 4) * (1 - ease.inQuad(clamp(toPhone * 2.2))));
      sub.style.opacity = String(ease.outCubic(seg(t, tDutop + 0.4, tDutop + 0.9)) * (1 - clamp(toPhone * 3.5)));
      place(sub, CX, (TALL ? CY + 330 : CY + 190));
      // The tile grows into the phone.
      if (toPhone > 0) {
        tile.style.opacity = '0';
        visible(morph, toPhone < 1);
        const tw = lerp(size, 460 * PHONE_S, toPhone), th = lerp(size, 911 * PHONE_S, toPhone);
        morph.style.width = `${tw}px`; morph.style.height = `${th}px`;
        morph.style.borderRadius = `${lerp(size * 0.285, 70 * PHONE_S, toPhone)}px`;
        morph.style.background = toPhone < 0.5 ? 'var(--pearl)' : '#0c0c0e';
        place(morph, lerp(lock.tileX, PHONE_X, toPhone), lerp(lock.tileY, PHONE_Y, toPhone));
        place(mark, lerp(lock.tileX, PHONE_X, toPhone), lerp(lock.tileY, PHONE_Y, toPhone), `scale(${1 + toPhone * 0.6})`);
        morph.style.opacity = String(1 - ease.inQuad(seg(toPhone, 0.75, 1)));
      } else visible(morph, false);
      s4.style.opacity = '1';
    }
    // The phone: from «Это» through «под тебя».
    if (t > tEto && t < SCENES.loop[0] + 0.5) {
      phoneOn = true;
      const k = ease.outCubic(seg(t, tEto + 0.2, tEto + 0.7));
      const out = ease.inCubic(seg(t, SCENES.loop[0] - 0.1, SCENES.loop[0] + 0.45));
      placePhone(PHONE_X, PHONE_Y + out * 120, PHONE_S * (0.96 + 0.04 * k) * (1 - out * 0.2), lerp(-26, TALL ? 0 : -12, k) + noise1(t * 0.5, 7) * 2, 4 + noise1(t * 0.4, 6) * 1.5);
      phoneWrap.style.opacity = String(clamp(k * 3) * (1 - out));
      phoneWrap.style.filter = out > 0 ? `blur(${out * 12}px)` : '';
      // Reels: swipe on the words, one card each.
      const swipes = [w('ТикТок'), w('только'), w('проектов', 24)];
      let index = 0;
      swipes.forEach(at => { index += ease.inOutQuart(seg(t, at - 0.05, at + 0.32)); });
      strip.style.transform = `translateY(${-index * SH}px)`;
      // Interests arrive, then the grid recomposes for you.
      const toGrid = ease.inOutCubic(seg(t, w('лично') - 0.1, w('лично') + 0.35));
      screenShow(['strip', 'gridImg', 'chrome']);
      strip.style.opacity = String(1 - toGrid);
      gridImg.style.opacity = String(toGrid);
      gridImg.style.transform = `scale(${lerp(1.08, 1, toGrid)})`;
      chrome.style.opacity = '1';
    }
    visible(head4, t > w('Это') - 0.1 && t < w('Лента', 25) + 0.2);
    if (head4.style.display !== 'none') {
      reveal(h4b, t, { dur: 0.4 });
      const a = ease.outCubic(seg(t, w('Это') - 0.05, w('как', 23.2) + 0.2));
      h4a.style.opacity = String(a);
      h4a.style.transform = `translateY(${(1 - a) * 16}px)`;
      const out = ease.inCubic(seg(t, w('Лента', 25) - 0.25, w('Лента', 25) + 0.1));
      headAt(head4, LEFT_X, LEFT_Y - out * 40, TALL ? 'center' : 'left');
      head4.style.opacity = String(1 - out);
      head4.style.textAlign = TALL ? 'center' : 'left';
    }
    if (visible(head4c, t > w('Лента', 25) - 0.1 && t < SCENES.loop[0] + 0.3)) {
      reveal(h4c, t, { dur: 0.4 });
      const out = ease.inCubic(seg(t, SCENES.loop[0] - 0.2, SCENES.loop[0] + 0.2));
      headAt(head4c, LEFT_X, LEFT_Y, TALL ? 'center' : 'left');
      head4c.style.opacity = String(1 - out);
    }
    // Interests land in two rows of three under the head, then dive into the phone on «лично».
    const pillsOn = interests.map(({ el, at }) => visible(el, t > at - 0.05 && t < w('лично') + 0.5));
    if (pillsOn.some(Boolean)) {
      const widths = interests.map(({ el }) => el.offsetWidth || 220), PG = 18;
      const rowWidth = row => widths.slice(row * 3, row * 3 + 3).reduce((s, v) => s + v, 0) + PG * 2;
      interests.forEach(({ el, at, from }, index) => {
        if (!pillsOn[index]) return;
        const k = ease.outCubic(seg(t, at, at + 0.75));
        const land = ease.inCubic(seg(t, w('лично') - 0.15, w('лично') + 0.3));
        const row = Math.floor(index / 3), col = index % 3;
        const before = widths.slice(row * 3, index).reduce((s, v) => s + v + PG, 0);
        const x0 = TALL ? CX - rowWidth(row) / 2 : LEFT_X;
        const ex = x0 + before + widths[index] / 2, ey = TALL ? H * 0.275 + row * 96 : CY + 200 + row * 96;
        const angle = -0.9 + from * 0.42;
        const sx = ex + Math.cos(angle) * (TALL ? 700 : 900) * (col - 1 || 1), sy = ey + Math.sin(angle) * 500 + (row ? 400 : -400);
        if (land > 0) place(el, lerp(ex, PHONE_X, land), lerp(ey, PHONE_Y, land), `scale(${1 - land * 0.8})`);
        else place(el, lerp(sx, ex, k), lerp(sy, ey, k), `scale(${0.8 + 0.2 * k})`);
        el.style.opacity = String(clamp(k * 2) * (1 - land));
      });
    }
    visible(phoneWrap, phoneOn);

    /* 5 */
    const t5 = SCENES.loop;
    if (sceneOn(s5, t5, 0.2)) {
      const tFast = w('быстрый'), tLyuboi = w('Любой'), tKnop = w('кнопкой'), tLetit = w('летит'), tPrompt = w('промпт'), tIli = w('Или'), tRazob = w('разобранные');
      // Ribbon and nodes.
      const draw = ease.inOutCubic(seg(t, t5[0] - 0.05, wEnd('разработки')));
      const ribOut = ease.inCubic(seg(t, tLyuboi - 0.3, tLyuboi + 0.25));
      ribbonPaths.forEach(p => { p.style.strokeDashoffset = String(1 - draw); });
      ribbon.style.opacity = String(1 - ribOut);
      ribbon.style.transform = `scale(${1 + ribOut * 0.6})`;
      nodes5.forEach(({ el, at }, index) => {
        const k = spring(t, at - 0.1, { stiffness: 200, damping: 12 });
        const [px, py] = nodePos[index];
        let x = px * W, y = py * H, s = clamp(k, 0, 1.2), o = clamp(k * 2);
        // On «Любой отзыв» the camera dives into «Отзыв»; the others fly away.
        if (index === 0) { x = lerp(x, CX, ribOut); y = lerp(y, CY, ribOut); s *= 1 + ribOut * 1.4; o *= 1 - ease.inQuad(seg(t, tLyuboi, tLyuboi + 0.25)); }
        else { s *= 1 + ribOut * 1.5; o *= 1 - ribOut; x += (x - CX) * ribOut; y += (y - CY) * ribOut; }
        visible(el, o > 0.01);
        place(el, x, y, `scale(${s})`);
        el.style.opacity = String(o);
      });
      if (visible(head5, t < tLyuboi + 0.1)) {
        reveal(h5, t, { dur: 0.42, scaleFrom: 1.1 });
        place(head5, CX, TALL ? H * 0.17 : H * 0.18);
        head5.style.opacity = String(1 - ribOut);
      }
      // The comment, the menu, the tap, the flight into a prompt.
      const cIn = spring(t, tLyuboi - 0.05, { stiffness: 150, damping: 13 });
      const lift = ease.inOutCubic(seg(t, tLetit - 0.05, tPrompt - 0.1));
      const morphK = ease.inOutCubic(seg(t, tLetit + 0.25, tPrompt - 0.05));
      const AGENT_X = TALL ? CX : W * 0.8, AGENT_Y = TALL ? H * 0.78 : CY;
      const C_X = TALL ? CX : W * 0.42, C_Y = TALL ? H * 0.42 : CY + 20;
      const P_X = TALL ? CX : W * 0.45, P_Y = TALL ? H * 0.5 : CY + 40;
      const dock = ease.inCubic(seg(t, wEnd('проекта', 34) - 0.25, tIli + 0.15));
      if (visible(comment, t > tLyuboi - 0.1 && morphK < 1)) {
        const x = lerp(C_X, P_X, lift), y = lerp(C_Y, P_Y, lift) - Math.sin(Math.PI * lift) * 80;
        place(comment, x, y, `perspective(1600px) rotateX(${Math.sin(Math.PI * lift) * 18}deg) rotateY(${-lift * 10}deg) scale(${(0.85 + 0.15 * clamp(cIn, 0, 1.1)) * (TALL ? 1.15 : 1)})`);
        comment.style.opacity = String(clamp(cIn * 2) * (1 - morphK));
      }
      const mK = ease.outBack(seg(t, w('одной') - 0.05, w('одной') + 0.25), 1.4) * (1 - ease.inCubic(seg(t, tLetit - 0.15, tLetit + 0.05)));
      if (visible(menu, mK > 0.01)) {
        place(menu, C_X + (TALL ? 60 : 260), C_Y + (TALL ? 260 : 200), `scale(${0.7 + 0.3 * mK})`);
        menu.style.opacity = String(clamp(mK));
        menu.querySelector('.hot').style.transform = `scale(${1 - 0.05 * Math.exp(-Math.pow((t - (tKnop + 0.15)) * 10, 2))})`;
      }
      const tapK = seg(t, tKnop + 0.02, tKnop + 0.45);
      if (visible(tap, tapK > 0 && tapK < 1)) {
        place(tap, C_X + (TALL ? 40 : 230), C_Y + (TALL ? 262 : 202), `scale(${0.5 + tapK * 1.3})`);
        tap.style.opacity = String((1 - tapK) * 0.9);
      }
      if (visible(prompt, morphK > 0 && dock < 1)) {
        const x = lerp(P_X, AGENT_X, dock), y = lerp(P_Y, AGENT_Y, dock);
        place(prompt, x, y, `perspective(1600px) rotateY(${-10 * (1 - morphK)}deg) scale(${(1 - dock * 0.9) * (TALL ? 1.15 : 1)})`);
        prompt.style.opacity = String(morphK * (1 - ease.inQuad(seg(dock, 0.7, 1))));
        promptLines.forEach((line, index) => {
          const k = ease.outCubic(seg(t, tPrompt - 0.1 + index * 0.32, tPrompt + 0.25 + index * 0.32));
          line.style.opacity = String(k);
          line.style.clipPath = `inset(0 ${100 - k * 100}% 0 0)`;
        });
      }
      const aK = spring(t, tLetit - 0.1, { stiffness: 140, damping: 12 });
      const aOut = ease.inCubic(seg(t, tIli + 0.45, tIli + 0.85));
      if (visible(agent, t > tLetit - 0.2 && aOut < 1)) {
        const pulse = 1 + 0.12 * Math.exp(-Math.pow((t - (tIli + 0.1)) * 6, 2)) + 0.03 * Math.sin(t * 3);
        place(agent, AGENT_X, AGENT_Y + (TALL ? 0 : 0), `scale(${clamp(aK, 0, 1.15) * pulse * (1 - aOut * 0.4)})`);
        agent.style.opacity = String(clamp(aK * 2) * (1 - aOut));
      }
      if (visible(head5b, t > tLyuboi - 0.1 && t < tPrompt + 0.1)) {
        reveal(h5b, t, { dur: 0.36 });
        const out = ease.inCubic(seg(t, tPrompt - 0.35, tPrompt));
        headAt(head5b, TALL ? CX : 150, TALL ? H * 0.16 : H * 0.17, TALL ? 'center' : 'left');
        head5b.style.opacity = String(1 - out);
      }
      if (visible(head5c, t > tPrompt - 0.1 && t < tIli + 0.3)) {
        reveal(h5c, t, { dur: 0.36 });
        const out = ease.inCubic(seg(t, tIli - 0.1, tIli + 0.25));
        headAt(head5c, TALL ? CX : 150, TALL ? H * 0.16 : H * 0.17, TALL ? 'center' : 'left');
        head5c.style.opacity = String(1 - out);
      }
      if (visible(head5d, t > w('все') - 0.15 && t < SCENES.ship[0] + 0.1)) {
        reveal(h5d, t, { dur: 0.36 });
        const out = ease.inCubic(seg(t, SCENES.ship[0] - 0.35, SCENES.ship[0] + 0.05));
        place(head5d, CX, (TALL ? H * 0.17 : H * 0.1) - out * 40);
        head5d.style.opacity = String(1 - out);
      }
      // All the comments: a stream, a cloud, then sorted into bugs and ideas; noise falls away.
      const tBugs = w('баги'), tIdeas = w('предложения');
      const sort = ease.inOutCubic(seg(t, tRazob - 0.05, tIdeas + 0.25));
      const toAgent = ease.inCubic(seg(t, SCENES.ship[0] - 0.35, SCENES.ship[0] + 0.15));
      const colX = TALL ? [W * 0.27, W * 0.73] : [W * 0.3, W * 0.7];
      const colTop = TALL ? H * 0.3 : H * 0.27;
      const counts = { bug: 0, idea: 0 };
      minis.forEach(m => {
        const at = tIli + m.index * 0.07;
        const k = ease.outCubic(seg(t, at, at + 0.7));
        if (!visible(m.el, k > 0 && toAgent < 1)) return;
        const cloudX = CX + m.rx * (TALL ? 380 : 620), cloudY = CY + m.ry * (TALL ? 520 : 300);
        const sx = CX + m.rx * 200, sy = H + 200;
        let x = lerp(sx, cloudX, k), y = lerp(sy, cloudY, k), rot = m.rz * 14 * (1 - sort), z = m.rr * 300 - 150, s = 0.82, o = 1;
        if (m.kind === 'noise') {
          const f = ease.inCubic(seg(t, tRazob + m.rr * 0.3, tRazob + 0.6 + m.rr * 0.3));
          y += f * 500; o = 1 - f; s *= 1 - f * 0.3;
          m.el.style.filter = `grayscale(${f}) blur(${f * 6}px)`;
        } else {
          const slot = counts[m.kind]++;
          const tx = colX[m.kind === 'bug' ? 0 : 1], ty = colTop + 120 + slot * (TALL ? 150 : 104);
          const kk = ease.inOutCubic(seg(sort, m.rr * 0.3, 0.7 + m.rr * 0.3));
          x = lerp(x, tx, kk); y = lerp(y, ty, kk); z = lerp(z, 0, kk); s = lerp(s, TALL ? 0.95 : 0.86, kk);
          m.el.style.filter = '';
        }
        // Then the bugs go to the agent.
        if (toAgent > 0 && m.kind === 'bug') { x = lerp(x, CX, toAgent); y = lerp(y, CY, toAgent); s *= 1 - toAgent; }
        if (toAgent > 0 && m.kind !== 'bug') o *= 1 - toAgent;
        place(m.el, x, y, `perspective(1400px) translateZ(${z}px) rotate(${rot}deg) scale(${s})`);
        m.el.style.opacity = String(o * clamp(k * 2));
      });
      [[colBug, tBugs, 0], [colIdea, tIdeas, 1]].forEach(([el, at, index]) => {
        const k = spring(t, at - 0.08, { stiffness: 200, damping: 11 });
        if (!visible(el, k > 0.01 && toAgent < 1)) return;
        place(el, colX[index], colTop, `scale(${clamp(k, 0, 1.2) * (TALL ? 0.9 : 1)})`);
        el.style.opacity = String(clamp(k * 2) * (1 - toAgent));
      });
    }

    /* 6 */
    const t6 = SCENES.ship;
    if (sceneOn(s6, t6, 0.2)) {
      const tFix = w('починил'), tVyp = w('выпускаешь'), tObn = w('обновление', 40);
      const cK = spring(t, t6[0] - 0.05, { stiffness: 150, damping: 13 });
      const cOut = ease.inCubic(seg(t, w('и', 39.4) + 0.1, w('тут') + 0.1));
      if (visible(code, cOut < 1)) {
        place(code, CX, CY - (TALL ? 60 : 30) - cOut * 200, `perspective(1800px) rotateX(${(1 - clamp(cK, 0, 1)) * 18 + cOut * 30}deg) scale(${(0.86 + 0.14 * clamp(cK, 0, 1.1)) * (1 - cOut * 0.2) * (TALL ? 1 : 1)})`);
        code.style.opacity = String(clamp(cK * 2) * (1 - cOut));
        codeRows.forEach((row, index) => {
          if (row.classList.contains('del')) {
            const k = ease.inOutCubic(seg(t, tFix - 0.25 + (index - 2) * 0.12, tFix + 0.05 + (index - 2) * 0.12));
            row.querySelector('.s').style.transform = `scaleX(${k})`;
            row.style.opacity = String(1 - 0.6 * k);
          } else if (row.classList.contains('add')) {
            const k = ease.outCubic(seg(t, tFix + (index - 4) * 0.13, tFix + 0.35 + (index - 4) * 0.13));
            row.style.opacity = String(k);
            row.style.transform = `translateX(${(1 - k) * 60}px)`;
          }
        });
      }
      const dK = spring(t, tFix + 0.4, { stiffness: 220, damping: 11 });
      if (visible(done, dK > 0.01 && cOut < 1)) {
        place(done, CX, CY + (TALL ? 330 : 300) - cOut * 200, `scale(${clamp(dK, 0, 1.2)})`);
        done.style.opacity = String(clamp(dK * 2) * (1 - cOut));
      }
      // The button, the tap, the version flying into the feed.
      const bK = spring(t, w('тут') - 0.1, { stiffness: 190, damping: 12 });
      const press = Math.exp(-Math.pow((t - (tVyp + 0.08)) * 9, 2));
      const fly = ease.inOutCubic(seg(t, tVyp + 0.2, tObn + 0.05));
      if (visible(ship, bK > 0.01 && fly < 0.3)) {
        place(ship, CX, TALL ? H * 0.42 : CY - 40, `scale(${clamp(bK, 0, 1.15) * (1 - press * 0.07)})`);
        ship.style.opacity = String(clamp(bK * 2) * (1 - clamp(fly / 0.12)));
      }
      const tp = seg(t, tVyp + 0.02, tVyp + 0.45);
      if (visible(tap6, tp > 0 && tp < 1)) { place(tap6, CX + 120, (TALL ? H * 0.42 : CY - 40) + 10, `scale(${0.5 + tp * 1.4})`); tap6.style.opacity = String((1 - tp) * 0.9); }
      // The phone with «Кадр» in the feed comes in from the side; the version lands on its card.
      const pK = ease.outCubic(seg(t, tVyp, tVyp + 0.5));
      const pOut = ease.inCubic(seg(t, t6[1] - 0.2, t6[1] + 0.2));
      const PX = TALL ? CX : W * 0.76, PY = TALL ? H * 0.6 : CY;
      if (t > tVyp - 0.1 && t < t6[1] + 0.25) {
        visible(phoneWrap, true);
        screenShow(['updated']);
        placePhone(PX + (1 - pK) * (TALL ? 0 : 500), PY + (TALL ? (1 - pK) * 900 : 0) - pOut * 100, (TALL ? 0.92 : 0.86) * (1 - pOut * 0.3), lerp(-30, TALL ? 0 : -10, pK), 3);
        phoneWrap.style.opacity = String(clamp(pK * 2) * (1 - pOut));
        phoneWrap.style.filter = pOut > 0 ? `blur(${pOut * 14}px)` : '';
      }
      // The version: from the button to the card's update line.
      const vx = lerp(CX, PX - (TALL ? 70 : 60), fly) + Math.sin(Math.PI * fly) * (TALL ? 0 : -80);
      const vy = lerp(TALL ? H * 0.42 : CY - 40, PY + (TALL ? 260 : 250), fly) - Math.sin(Math.PI * fly) * 160;
      if (visible(ver, fly > 0 && t < tObn + 0.45)) {
        place(ver, vx, vy, `scale(${lerp(0.7, 0.55, fly) + Math.sin(Math.PI * fly) * 0.6})`);
        ver.style.opacity = String(1 - ease.inQuad(seg(t, tObn + 0.05, tObn + 0.4)));
      }
      const wv = seg(t, tObn + 0.02, tObn + 0.7);
      if (visible(wave, wv > 0 && wv < 1)) { place(wave, PX - (TALL ? 70 : 60), PY + (TALL ? 260 : 250), `scale(${0.2 + wv * 2.6})`); wave.style.opacity = String(1 - wv); }
      if (visible(head6, t > tFix - 0.3 && t < t6[1] + 0.1)) {
        reveal(h6, t, { dur: 0.36 });
        const out = ease.inCubic(seg(t, t6[1] - 0.3, t6[1]));
        headAt(head6, TALL ? CX : 130, TALL ? H * 0.16 : H * 0.12, TALL ? 'center' : 'left');
        head6.style.opacity = String(1 - out);
      }
    }

    /* 7 */
    const t7 = SCENES.sparks;
    if (sceneOn(s7, t7, 0.2)) {
      const tPoluch = w('получает'), tIskry = w('искры', 42), tReit = w('рейтинг'), tKazh = w('Каждый'), tVitr = w('витрина');
      const pK = spring(t, t7[0] + 0.05, { stiffness: 140, damping: 13 });
      const pOut = ease.inCubic(seg(t, tKazh - 0.25, tKazh + 0.2));
      const PX = TALL ? CX - 250 : W * 0.33, PY = TALL ? H * 0.5 : CY;
      if (visible(person, pOut < 1)) {
        place(person, TALL ? CX : PX + 120, PY + (1 - clamp(pK, 0, 1)) * 60, `scale(${(0.9 + 0.1 * clamp(pK, 0, 1.1)) * (1 - pOut * 0.2) * (TALL ? 0.82 : 1)})`);
        person.style.opacity = String(clamp(pK * 2) * (1 - pOut));
        const bar = 0.58 + 0.24 * ease.inOutCubic(seg(t, tReit - 0.1, tReit + 0.6));
        personBar.style.width = `${bar * 100}%`;
        personLvl.textContent = t > tReit + 0.35 ? 'ур. 5' : 'ур. 4';
        personLvl.style.transform = `scale(${1 + 0.35 * Math.exp(-Math.pow((t - (tReit + 0.35)) * 7, 2))})`;
      }
      // Sparks: from the right edge into the avatar.
      const avX = TALL ? CX - 300 * 0.82 + 110 * 0.82 : PX + 120 - 380, avY = PY;
      sparks.forEach(sp => {
        const k = seg(t, sp.at, sp.at + 0.75);
        if (!visible(sp.el, k > 0 && k < 1 && pOut < 1)) return;
        const e = ease.inOutCubic(k);
        const sx = W + 60, sy = (TALL ? H * 0.3 : H * 0.15) + sp.a * H * (TALL ? 0.4 : 0.7);
        const cx = lerp(sx, avX, 0.5) + (sp.b - 0.5) * 500, cy = Math.min(sy, avY) - 200 - sp.b * 200;
        const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * avX;
        const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * avY;
        place(sp.el, x, y, `rotate(${k * 300}deg) scale(${sp.s * (1 - e * 0.6)})`);
        sp.el.style.opacity = String(clamp(k * 6) * (1 - ease.inQuad(seg(k, 0.85, 1))));
      });
      if (visible(head7a, t > w('кто', 41.8) - 0.15 && t < tKazh + 0.1)) {
        reveal(h7a, t, { dur: 0.36 });
        const out = ease.inCubic(seg(t, tKazh - 0.35, tKazh + 0.05));
        place(head7a, CX, (TALL ? H * 0.2 : H * 0.11) - out * 40);
        head7a.style.opacity = String(1 - out);
      }
      const gK = spring(t, tIskry - 0.1, { stiffness: 210, damping: 10 });
      if (visible(gain, gK > 0.01 && pOut < 1)) {
        place(gain, TALL ? CX : PX + 120 + 80, TALL ? PY - 330 : PY - 230, `scale(${clamp(gK, 0, 1.2)})`);
        gain.style.opacity = String(clamp(gK * 2) * (1 - pOut));
      }
      // The showcase: a shelf of glass cards in depth, the camera tracks along it.
      const vK = ease.outCubic(seg(t, tKazh - 0.1, tKazh + 0.6));
      const vOut = ease.inCubic(seg(t, t7[1] - 0.25, t7[1] + 0.15));
      if (visible(shelf, vK > 0 && vOut < 1)) {
        const track = ease.inOutSine(seg(t, tKazh - 0.1, t7[1]));
        const gap = TALL ? 530 : 560;
        vits.forEach((card, index) => {
          const x = TALL ? CX + (index - 2) * gap * 0.92 - (track - 0.5) * gap * 2.6 : CX + (index - 2) * gap - (track - 0.35) * gap * 1.4;
          const y = TALL ? H * 0.58 : CY + 90;
          const k = ease.outCubic(seg(t, tKazh - 0.1 + index * 0.1, tKazh + 0.5 + index * 0.1));
          const depth = (x - CX) / W;
          place(card, x, y + (1 - k) * 120, `perspective(1800px) rotateY(${-depth * 40}deg) translateZ(${-Math.abs(depth) * 260}px) scale(${TALL ? 0.92 : 1})`);
          card.style.opacity = String(k * (1 - vOut));
          // Highlights: who on «кому помог», what on «чем», rewards on «какие награды».
          const [who, what, rew] = card.querySelectorAll('.row');
          const hl = (el, at, until) => { const h = ease.outCubic(seg(t, at - 0.05, at + 0.2)) * (1 - ease.inCubic(seg(t, until, until + 0.25))); el.style.background = `rgba(255, 211, 106, ${h * 0.14})`; el.style.boxShadow = `0 0 0 ${h * 3}px rgba(255, 211, 106, ${h * 0.75})`; };
          hl(who, w('кому') + index * 0.04, w('чем') - 0.1);
          hl(what, w('чем') + index * 0.04, w('какие') - 0.1);
          hl(rew, w('какие') + index * 0.04, t7[1]);
        });
        shelf.style.opacity = '1';
        const tt = ease.outCubic(seg(t, tKazh, tKazh + 0.5));
        place(vtitle, TALL ? CX : CX, TALL ? H * 0.32 : H * 0.17, `translateY(${(1 - tt) * 30}px)`);
        vtitle.style.opacity = String(tt * (1 - vOut));
      } else visible(vtitle, false);
      visible(vtitle, vK > 0 && vOut < 1);
      if (visible(head7, t > w('кому') - 0.1 && t < t7[1] + 0.2)) {
        reveal(h7, t, { dur: 0.34 });
        place(head7, CX, TALL ? H * 0.82 : H * 0.88);
        head7.style.opacity = String(1 - ease.inCubic(seg(t, t7[1] - 0.25, t7[1] + 0.1)));
      }
    }

    /* 8 */
    const t8 = SCENES.style;
    if (sceneOn(s8, t8, 0.2)) {
      const tOf = w('оформить'), tProf = w('профиль', 51), tPo = w('по-своему', 51.5), tIli = w('или', 52.5), tProd = w('продвинуть');
      const k = spring(t, t8[0], { stiffness: 140, damping: 13 });
      const out = ease.inCubic(seg(t, tIli - 0.1, tIli + 0.3));
      if (visible(prof, out < 1)) {
        place(prof, CX, TALL ? H * 0.5 : CY + 70, `perspective(1800px) rotateX(${(1 - clamp(k, 0, 1)) * 14}deg) scale(${(0.9 + 0.1 * clamp(k, 0, 1.1)) * (1 - out * 0.2) * (TALL ? 0.98 : 1)})`);
        prof.style.opacity = String(clamp(k * 2) * (1 - out));
        const step = t > tPo - 0.05 ? 3 : t > tProf - 0.05 ? 2 : t > tOf - 0.05 ? 1 : 0;
        const look = looks[step];
        ban.style.background = look.ban;
        profAva.style.borderColor = look.ring;
        profAva.style.boxShadow = step ? `0 0 40px ${look.ring}` : '';
        profName.style.color = look.name;
        badge.style.background = look.badge[0]; badge.style.color = look.badge[1];
        badge.innerHTML = `${icon('palette')}${look.badge[2]}`;
        const lastSwitch = [tOf, tProf, tPo].filter(at => t > at - 0.05).pop();
        const wp = lastSwitch ? seg(t, lastSwitch - 0.05, lastSwitch + 0.4) : 1;
        wipe.style.transform = `translateX(${lerp(-100, 100, wp)}%)`;
        wipe.style.opacity = wp < 1 ? '1' : '0';
      }
      // The balance spends a little on each look.
      const bK = ease.outCubic(seg(t, t8[0], t8[0] + 0.4));
      const spent = [tOf, tProf, tPo].filter(at => t > at).length;
      balNum.textContent = fmt(1240 - spent * 100);
      if (visible(bal, bK > 0 && out < 1)) {
        place(bal, TALL ? CX : CX + 330, TALL ? H * 0.34 : CY - 230, `scale(${1 + 0.15 * [tOf, tProf, tPo].reduce((s, at) => s + Math.exp(-Math.pow((t - at) * 8, 2)), 0)})`);
        bal.style.opacity = String(bK * (1 - out));
      }
      if (visible(head8, t > tOf - 0.3 && t < tIli + 0.3)) {
        reveal(h8, t, { dur: 0.34 });
        place(head8, CX, TALL ? H * 0.2 : H * 0.17);
        head8.style.opacity = String(1 - out);
      }
      // Promotion: «Кадр» climbs the feed to the top.
      const rK = ease.outCubic(seg(t, tIli - 0.05, tIli + 0.4));
      const climb = ease.inOutCubic(seg(t, tProd + 0.15, w('проект', 53.5) + 0.2));
      const rOut = ease.inCubic(seg(t, t8[1] - 0.2, t8[1] + 0.15));
      const RX = CX, RY0 = TALL ? H * 0.36 : H * 0.29, RSTEP = TALL ? 128 : 116;
      ranks.forEach((row, index) => {
        if (!visible(row, rK > 0 && rOut < 1)) return;
        const mine = index === 5;
        const slot = mine ? lerp(5, 0, climb) : index + climb;
        place(row, RX, RY0 + slot * RSTEP + (1 - rK) * 80, `scale(${(TALL ? 1.05 : 0.95) * (mine ? 1 + 0.05 * Math.sin(Math.PI * climb) : 1)})`);
        row.style.opacity = String(rK * (1 - rOut));
        row.style.zIndex = mine ? '3' : '1';
        if (mine) row.querySelector('.n').textContent = String(Math.round(slot) + 1);
        else row.querySelector('.n').textContent = String(Math.round(slot) + 1);
      });
      const cr = spring(t, w('проект', 53.5) + 0.1, { stiffness: 220, damping: 10 });
      if (visible(crown, cr > 0.01 && rOut < 1)) { place(crown, RX + (TALL ? 330 : 330), RY0 - 62, `scale(${clamp(cr, 0, 1.2)})`); crown.style.opacity = String(clamp(cr * 2) * (1 - rOut)); }
      const tp = seg(t, tProd - 0.02, tProd + 0.4);
      if (visible(tap8, tp > 0 && tp < 1)) { place(tap8, RX + (TALL ? 300 : 290), RY0 + 5 * RSTEP, `scale(${0.5 + tp * 1.3})`); tap8.style.opacity = String((1 - tp) * 0.9); }
      if (visible(head8b, t > tIli - 0.1 && t < t8[1] + 0.2)) {
        reveal(h8b, t, { dur: 0.34 });
        place(head8b, CX, TALL ? H * 0.2 : H * 0.13);
        head8b.style.opacity = String(1 - rOut);
      }
    }

    /* 9 */
    const t9 = SCENES.fork;
    if (sceneOn(s9, t9, 0.2)) {
      const tFork = w('форк'), tSdel = w('Сделай'), tRaz = w('развивай');
      const aK = spring(t, t9[0] + 0.05, { stiffness: 150, damping: 13 });
      const out = ease.inCubic(seg(t, t9[1] - 0.25, t9[1] + 0.15));
      const AX = TALL ? CX - 230 : W * 0.5, AY = TALL ? H * 0.5 : CY;
      const BX = TALL ? CX + 230 : W * 0.8, BY = TALL ? H * 0.68 : CY + 30;
      const sc = TALL ? 0.95 : 0.92;
      const split = ease.inOutCubic(seg(t, tFork + 0.05, tFork + 0.75));
      place(projA, AX - (TALL ? 0 : split * 120), AY + (1 - clamp(aK, 0, 1)) * 80, `scale(${clamp(aK, 0, 1.1) * sc})`);
      projA.style.opacity = String(clamp(aK * 2) * (1 - out));
      if (visible(projB, split > 0)) {
        const x = lerp(AX, BX, split), y = lerp(AY, BY, split);
        place(projB, x, y, `scale(${sc}) rotate(${Math.sin(Math.PI * split) * 6}deg)`);
        projB.style.opacity = String(clamp(split * 3) * (1 - out));
        projBcv.style.filter = `hue-rotate(${split * 150}deg) saturate(1.2)`;
        forkChips.forEach((chip, index) => {
          const k = spring(t, tRaz - 0.1 + index * 0.16, { stiffness: 260, damping: 10 });
          chip.style.opacity = String(clamp(k * 2));
          chip.style.transform = `scale(${clamp(k, 0, 1.25)})`;
        });
      }
      const fb = spring(t, tSdel - 0.15, { stiffness: 210, damping: 11 });
      const fbOut = ease.inCubic(seg(t, tFork + 0.2, tFork + 0.5));
      const press = Math.exp(-Math.pow((t - (tFork + 0.05)) * 9, 2));
      if (visible(forkBtn, fb > 0.01 && fbOut < 1)) { place(forkBtn, AX + (TALL ? 0 : 0), AY + (TALL ? 380 : 320), `scale(${clamp(fb, 0, 1.15) * (1 - press * 0.08)})`); forkBtn.style.opacity = String(clamp(fb * 2) * (1 - fbOut)); }
      const tp = seg(t, tFork, tFork + 0.42);
      if (visible(tap9, tp > 0 && tp < 1)) { place(tap9, AX + 60, AY + (TALL ? 390 : 330), `scale(${0.5 + tp * 1.3})`); tap9.style.opacity = String((1 - tp) * 0.9); }
      // Branch lines: the main line down from the original, a branch curving off to the copy, commits on it.
      const ay = AY + (TALL ? 330 : 300) * sc, by = BY + (TALL ? 330 : 300) * sc;
      const ax = AX - (TALL ? 0 : split * 120);
      mainPath.setAttribute('d', `M ${ax} ${AY - 300} L ${ax} ${H + 50}`);
      brPath.setAttribute('d', `M ${ax} ${ay - 40} C ${ax} ${ay + 120}, ${BX} ${ay + 40}, ${BX} ${by + 60} L ${BX} ${H + 50}`);
      brPath.setAttribute('pathLength', '1');
      brPath.style.strokeDasharray = '1 1';
      brPath.style.strokeDashoffset = String(1 - ease.inOutCubic(seg(t, tFork, tFork + 0.8)));
      branch.style.opacity = String(ease.outCubic(seg(t, tFork - 0.2, tFork + 0.1)) * (1 - out));
      const commits = [0, 1, 2].map(i => { const k = spring(t, tRaz + i * 0.2, { stiffness: 260, damping: 10 }); return k > 0.01 ? `<circle cx="${BX}" cy="${by + 110 + i * 70}" r="${16 * clamp(k, 0, 1.2)}" fill="#ffa63a" stroke="#060607" stroke-width="5"/>` : ''; }).join('');
      dotsG.innerHTML = commits;
      if (visible(head9, t < tSdel + 0.1)) {
        reveal(h9, t, { dur: 0.34 });
        headAt(head9, TALL ? CX : 130, TALL ? H * 0.15 : H * 0.12, TALL ? 'center' : 'left');
        head9.style.opacity = String(1 - ease.inCubic(seg(t, tSdel - 0.2, tSdel + 0.05)));
      }
      if (visible(head9b, t > tSdel - 0.1)) {
        reveal(h9b, t, { dur: 0.34 });
        headAt(head9b, TALL ? CX : 130, TALL ? H * 0.15 : H * 0.12, TALL ? 'center' : 'left');
        head9b.style.opacity = String(1 - out);
      }
    }

    /* 10 */
    const t10 = SCENES.linux;
    if (sceneOn(s10, t10, 0.2)) {
      const tNet = w('Нет', 57.9), tZap = w('Запусти'), tLin = w('Линукс'), tCC = w('с Claude Code'), tCX = w('Codex.');
      const lap = ease.inOutCubic(seg(t, tNet - 0.1, tNet + 0.45));
      const cross = ease.inOutCubic(seg(t, w('компьютера') + 0.15, w('компьютера') + 0.45));
      const lapOut = ease.inCubic(seg(t, tZap - 0.25, tZap + 0.15));
      if (visible(laptop, lapOut < 1)) {
        lapPaths[0].style.strokeDashoffset = String(1 - lap);
        lapPaths[1].style.strokeDashoffset = String(1 - lap);
        lapPaths[2].style.strokeDashoffset = String(1 - cross);
        place(laptop, CX, TALL ? H * 0.52 : CY + 70, `scale(${(TALL ? 1.2 : 1) * (1 - lapOut * 0.4)})`);
        laptop.style.opacity = String(1 - lapOut);
        laptop.style.filter = lapOut > 0 ? `blur(${lapOut * 16}px)` : '';
      }
      if (visible(head10, t < tZap + 0.1)) {
        reveal(h10, t, { dur: 0.34 });
        place(head10, CX, TALL ? H * 0.26 : H * 0.2);
        head10.style.opacity = String(1 - lapOut);
      }
      // The phone flips in with a browser tab: the kernel boots, then Claude Code; then the real dotop screen.
      const pK = ease.outCubic(seg(t, tZap - 0.15, tZap + 0.5));
      const pOut = ease.inCubic(seg(t, t10[1] - 0.25, t10[1] + 0.2));
      if (t > tZap - 0.2 && t < t10[1] + 0.25) {
        visible(phoneWrap, true);
        const PX = TALL ? CX : W * 0.72, PY = TALL ? H * 0.57 : CY;
        const toShot = ease.inOutCubic(seg(t, tCC - 0.1, tCC + 0.3));
        screenShow(toShot > 0 ? ['term', 'linuxShot'] : ['term']);
        linuxShot.style.opacity = String(toShot);
        placePhone(PX, PY + (1 - pK) * 160 - pOut * 120, (TALL ? 1.05 : 0.94) * (1 - pOut * 0.4), lerp(70, TALL ? 0 : -14, pK), 4);
        phoneWrap.style.opacity = String(clamp(pK * 2) * (1 - pOut));
        phoneWrap.style.filter = pOut > 0 ? `blur(${pOut * 12}px)` : '';
        // Boot log scrolls in fast.
        const shown = Math.floor(lerp(0, termRows.length, seg(t, tZap + 0.1, tCC - 0.05)));
        termRows.forEach((row, index) => { row.style.display = index < shown ? '' : 'none'; });
      }
      if (visible(head10b, t > tLin - 0.2)) {
        reveal(h10b, t, { dur: 0.34 });
        headAt(head10b, TALL ? CX : 130, TALL ? H * 0.12 : H * 0.3, TALL ? 'center' : 'left');
        head10b.style.opacity = String(1 - pOut);
      }
      [[engClaude, tCC], [engCodex, tCX]].forEach(([el, at], index) => {
        const k = spring(t, at - 0.05, { stiffness: 200, damping: 11 });
        if (!visible(el, k > 0.01 && pOut < 1)) return;
        const x = TALL ? CX + (index ? 230 : -230) : 130, y = TALL ? H * 0.235 : H * 0.56 + index * 130;
        if (TALL) place(el, x, y, `scale(${clamp(k, 0, 1.15) * 0.9})`);
        else el.style.transform = `translate(${x + (1 - clamp(k, 0, 1)) * -80}px, ${y}px) translate(0, -50%) scale(${clamp(k, 0, 1.15)})`;
        el.style.opacity = String(clamp(k * 2) * (1 - pOut));
      });
    }

    /* 11 */
    const t11 = SCENES.end;
    if (sceneOn(s11, t11, 0.2) || t > t11[0] - 0.2) {
      visible(s4, true);
      const tDu = w('Дутоп');
      const tileK = spring(t, tDu - 0.15, { stiffness: 170, damping: 11 });
      const wordK = ease.outExpo(seg(t, tDu - 0.05, tDu + 0.5));
      const size = TALL ? 300 : 250;
      const ly = TALL ? CY - 160 : CY - 90;
      const lock = lockup(t, { x: CX, y: ly, size, arch: ease.inOutCubic(seg(t, tDu - 0.45, tDu)), tileK: clamp(tileK, 0, 1.15), wordK, stack: TALL, shineK: seg(t, w('создаёт') + 0.3, w('создаёт') + 1.4) });
      mark.style.opacity = String(clamp(seg(t, tDu - 0.45, tDu - 0.2) * 4));
      const born = ease.outCubic(seg(t, t11[0] - 0.1, t11[0] + 0.25));
      dotEl.style.width = dotEl.style.height = `${(5 / 32) * lock.markSize * 2}px`;
      place(dotEl, lock.tileX, lock.tileY + markDotOffset(lock.markSize));
      dotEl.style.opacity = String(born * (1 - clamp(tileK * 3)));
      visible(morph, false);
      sub.style.opacity = '0';
      if (visible(tagline, t > w('соцсеть') - 0.2)) {
        reveal(tg, t, { dur: 0.42 });
        place(tagline, CX, TALL ? CY + 330 : CY + 120);
      }
      const uK = spring(t, w('создаёт') + 0.45, { stiffness: 170, damping: 13 });
      if (visible(url, uK > 0.01)) { place(url, CX, (TALL ? CY + 480 : CY + 250) + (1 - clamp(uK, 0, 1)) * 30, `scale(${clamp(uK, 0, 1.1)})`); url.style.opacity = String(clamp(uK * 2)); }
      s4.style.opacity = '1';
    } else visible(tagline, false);
  }
  return { update };
}
