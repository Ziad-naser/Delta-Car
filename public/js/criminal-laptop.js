/* ============================================================================
 * Delta Drive — Windows 11 Laptop OS, Terminal, Encrypted Messaging,
 * Weapon Crate Contract & Fleeca Hack Puzzle Mission
 * ============================================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'deltacar.criminalState.v1';
  var HACK_STORAGE_KEY = 'deltacar.hackState.v1';
  var HANGAR2_POS = { x: -1383.91, z: -575.77 };
  var REPEAT_DELAY_MS = 30 * 60 * 1000; // 30 minutes
  var REWARD_AMOUNT = 5000;
  var HACK_REWARD_AMOUNT = 2000000;
  var DELIV_RADIUS = 5.2;
  var HACK_MCD_REQ = 30;
  var HACK_PORT_REQ = 10;

  var AUDIO_NO_CODE = '/audio/hack-no-code.mp3?v=4';
  var AUDIO_CHILD = '/audio/hack-child.mp3?v=4';

  var HACK_STAGES = [
    {
      step: 1,
      roman: 'I',
      lines: [
        'nslookup core.fleeca-bank.net',
        'netscan --host gateway.fleeca-bank.net --ports 443,8443',
        'curl -I https://gateway.fleeca-bank.net/status',
        'trace-route --target vault-node.fleeca-bank.net'
      ]
    },
    {
      step: 2,
      roman: 'II',
      lines: [
        'pkg install fleeca-sdk@4.2 crypt-core',
        'pkg install net-tunnel-lib tls-client',
        'init-workspace --env production --region eu-west',
        'load-module --name sec_cipher_v4 --verify'
      ]
    },
    {
      step: 3,
      roman: 'III',
      lines: [
        'relay-connect --node 198.51.100.44 --port 9050',
        'fleeca-cli auth-probe --gateway gateway.fleeca-bank.net',
        'route-map --attach 8443 --protocol tls13',
        'firewall-sync --bypass-gateway --target FleecaBank'
      ]
    },
    {
      step: 4,
      roman: 'IV',
      lines: [
        'key-resolve --cert rsa_4096.pem --in ledger.dat',
        'ledger-sync --bank "Fleeca Bank" --port 8443',
        'pipe-bridge --listen 9443 --dest vault.fleeca-bank.net',
        'SESSION=$(vault-auth --entity FleecaBank --mode root)'
      ]
    },
    {
      step: 5,
      roman: 'V',
      lines: [
        'fleeca-exec --token "$SESSION" --node CORE-01',
        'vault-unlock --vault "FLEECA-RESERVE-991" --verify',
        'swift-wire --to "ACC-LOCAL-01" --amount 2000000 --usd',
        'commit-ledger --finalize && exit'
      ]
    }
  ];

  // Puzzle arrangement across the two white pages (non-sequential Roman order)
  var BOOK_PAGE_RIGHT = [HACK_STAGES[2], HACK_STAGES[0], HACK_STAGES[4]]; // III, I, V
  var BOOK_PAGE_LEFT = [HACK_STAGES[3], HACK_STAGES[1]];                  // IV, II

  var _hooks = null;
  var _state = loadState();
  var _hack = loadHackState();
  var _isOpen = false;
  var _isBookOpen = false;
  var _openApps = { terminal: false, messages: false };
  var _topApp = 'terminal';
  var _activeThread = 'anon'; // 'anon' | 'hack'
  var _startMenuOpen = false;
  var _activeCrate = null;
  var _delivRing = null;
  var _pickupHalo = null;
  var _clockTimer = null;
  var _hackIdleTimer = null;
  var _uiBuilt = false;
  var _isExecutingStage = false;
  var _lineBuffer = [];
  var _internalClipboard = '';
  var _systemCopyOk = false;

  var _terminalLogs = [
    { text: 'Microsoft Windows [Version 10.0.22631.3007]', type: 'sys' },
    { text: '(c) Microsoft Corporation. All rights reserved.', type: 'sys' },
    { text: '', type: 'sys' }
  ];

  function defaultState() {
    return {
      unlocked: false,
      chatStage: 'locked',
      missionStage: 'none',
      messages: [],
      unread: 0,
      nextOfferAt: 0,
      completedCount: 0,
      isRepeat: false
    };
  }

  function defaultHackState() {
    return {
      mcdCount: 0,
      portCount: 0,
      unlocked: false,
      unread: 0,
      messages: [],
      punishedIntroDone: false,
      bookIntroDone: false,
      completedStep: 0,
      hackFinished: false,
      pendingPayout: 0,
      payoutClaimed: false
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          var st = Object.assign(defaultState(), parsed);
          if (!Array.isArray(st.messages)) st.messages = [];
          if (st.missionStage === 'go_pickup' || st.missionStage === 'go_deliver') {
            st.missionStage = 'none';
          }
          return st;
        }
      }
    } catch (e) {}
    return defaultState();
  }

  function loadHackState() {
    try {
      var raw = localStorage.getItem(HACK_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          var h = Object.assign(defaultHackState(), parsed);
          if (!Array.isArray(h.messages)) h.messages = [];
          return h;
        }
      }
    } catch (e) {}
    return defaultHackState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_state));
    } catch (e) {}
  }

  function saveHackState() {
    try {
      localStorage.setItem(HACK_STORAGE_KEY, JSON.stringify(_hack));
    } catch (e) {}
  }

  function nowTimeStr() {
    var d = new Date();
    var h = d.getHours();
    var m = d.getMinutes();
    var ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ' ' + ampm;
  }

  function nowDateStr() {
    var d = new Date();
    var day = d.getDate();
    var mo = d.getMonth() + 1;
    var yr = d.getFullYear();
    return (mo < 10 ? '0' : '') + mo + '/' + (day < 10 ? '0' : '') + day + '/' + yr;
  }

  function formatCountdown(ms) {
    var totalSec = Math.max(0, Math.ceil(ms / 1000));
    var min = Math.floor(totalSec / 60);
    var sec = totalSec % 60;
    return (min < 10 ? '0' : '') + min + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function getCriminalBasePos() {
    var cz = global.CRIMINAL_ZONE || { x: -300.16, y: 1.7, z: 1232.52, rotY: -10.9 };
    return {
      x: Number(cz.x) || -300.16,
      y: Number(cz.y) || 1.7,
      z: Number(cz.z) || 1232.52,
      rotY: Number.isFinite(cz.rotY) ? cz.rotY : -10.9
    };
  }

  function getDeliverySpot() {
    var cp = getCriminalBasePos();
    var dx = cp.x + Math.sin(cp.rotY) * 4.2;
    var dz = cp.z + Math.cos(cp.rotY) * 4.2;
    var gy = (_hooks && typeof _hooks.getPortGroundHeight === 'function')
      ? _hooks.getPortGroundHeight(dx, dz)
      : cp.y;
    return { x: dx, y: gy, z: dz, cx: cp.x, cz: cp.z };
  }

  function totalUnreadCount() {
    return (_state.unread || 0) + (_hack.unread || 0);
  }

  function injectStyles() {
    if (document.getElementById('win11LaptopStyles')) return;
    var st = document.createElement('style');
    st.id = 'win11LaptopStyles';
    st.textContent = [
      '#winLaptopModal{position:fixed;inset:0;z-index:260;display:none;align-items:center;justify-content:center;padding:8px;background:rgba(4,7,14,.88);backdrop-filter:blur(10px);direction:ltr;font-family:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;user-select:none;}',
      '#winLaptopModal.open{display:flex}',

      /* Laptop Device Chassis */
      '.w11-laptop{width:min(980px,97vw);height:min(640px,94vh);display:flex;flex-direction:column;position:relative}',
      '.w11-lid{flex:1;min-height:0;background:linear-gradient(180deg,#1c212a 0%,#11151c 100%);border-radius:14px 14px 4px 4px;padding:8px 8px 10px;border:1.5px solid rgba(255,255,255,.14);box-shadow:0 30px 80px rgba(0,0,0,.92),inset 0 1px 0 rgba(255,255,255,.18);display:flex;flex-direction:column;position:relative;overflow:hidden}',
      '.w11-webcam{width:7px;height:7px;border-radius:50%;background:#090d14;border:1px solid rgba(96,165,250,.45);margin:0 auto 6px;box-shadow:0 0 5px rgba(59,130,246,.5);flex-shrink:0}',

      /* Windows 11 Screen */
      '.w11-screen{position:relative;flex:1;min-height:0;border-radius:8px;overflow:hidden;background:#0d1525;display:flex;flex-direction:column;box-shadow:inset 0 0 0 1px rgba(0,0,0,.8)}',

      /* Windows 11 Bloom Wallpaper */
      '.w11-desktop{position:relative;flex:1;min-height:0;overflow:hidden;background:#090d19;background-image:radial-gradient(ellipse 90% 80% at 50% 115%,#1c4e85 0%,#0e2a4f 35%,#08172c 70%,#050c18 100%);display:flex}',
      '.w11-bloom{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 62% 64%,rgba(56,189,248,.22) 0%,transparent 45%),radial-gradient(circle at 38% 58%,rgba(99,102,241,.25) 0%,transparent 48%),conic-gradient(from 185deg at 50% 68%,transparent 0deg,rgba(56,189,248,.28) 42deg,rgba(129,140,248,.32) 80deg,transparent 135deg);mix-blend-mode:screen}',

      /* Desktop Icons Grid */
      '.w11-shortcuts{position:relative;z-index:2;display:flex;flex-direction:column;gap:12px;padding:16px 14px;align-items:flex-start;width:110px}',
      '.w11-shortcut{width:86px;padding:8px 6px;border-radius:8px;border:1px solid transparent;background:transparent;color:#fff;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;position:relative;transition:background .15s,border-color .15s}',
      '.w11-shortcut:hover{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.18)}',
      '.w11-sc-icon{width:46px;height:46px;border-radius:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(0,0,0,.45);position:relative}',
      '.w11-sc-icon.terminal{background:linear-gradient(145deg,#000000,#0a0a0a);border:1px solid rgba(255,255,255,.22)}',
      '.w11-sc-icon.messages{background:linear-gradient(145deg,#0078d4,#005a9e);border:1px solid rgba(147,197,253,.45)}',
      '.w11-sc-icon.recycle{background:linear-gradient(145deg,#2b3240,#181d26);border:1px solid rgba(255,255,255,.15)}',
      '.w11-sc-label{font-size:12px;font-weight:600;text-align:center;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.9);line-height:1.2;direction:rtl}',
      '.w11-badge{position:absolute;top:2px;right:4px;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#ef4444;color:#fff;font-size:11px;font-weight:900;display:none;align-items:center;justify-content:center;border:2px solid #0f172a;box-shadow:0 2px 6px rgba(239,68,68,.75)}',
      '.w11-badge.on{display:flex}',

      /* Windows 11 Window Base (Acrylic / Mica) */
      '.w11-win{position:absolute;inset:10px 14px 12px 14px;border-radius:10px;overflow:hidden;background:rgba(24,28,38,.96);backdrop-filter:blur(30px);border:1px solid rgba(255,255,255,.14);box-shadow:0 20px 60px rgba(0,0,0,.75);display:none;flex-direction:column;z-index:10;transition:box-shadow .25s,border-color .25s}',
      '.w11-win.open{display:flex}',
      '.w11-win.top{z-index:25;border-color:rgba(125,185,255,.45);box-shadow:0 24px 70px rgba(0,0,0,.85)}',

      /* Windows 11 Title Bar */
      '.w11-titlebar{height:36px;padding:0 0 0 10px;background:rgba(255,255,255,.03);border-bottom:1px solid rgba(255,255,255,.08);display:flex;align-items:center;justify-content:space-between;flex-shrink:0}',
      '.w11-title-left{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#e2e8f0}',
      '.w11-win-ctrls{display:flex;align-items:center;height:100%}',
      '.w11-ctrl-btn{width:44px;height:100%;border:none;background:transparent;color:#94a3b8;font-size:13px;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:background .12s,color .12s}',
      '.w11-ctrl-btn:hover{background:rgba(255,255,255,.1);color:#fff}',
      '.w11-ctrl-btn.close:hover{background:#e81123;color:#fff}',

      /* Terminal Window Tabs & Body */
      '.w11-term-tabs{display:flex;align-items:center;height:100%;gap:4px}',
      '.w11-term-tab{height:28px;padding:0 12px;border-radius:6px 6px 0 0;background:#000000;border:1px solid rgba(255,255,255,.12);border-bottom:none;color:#e2e8f0;font-size:12px;font-weight:600;display:flex;align-items:center;gap:6px}',
      '.w11-term-body{position:relative;flex:1;min-height:0;background:#000000;padding:14px 16px;color:#00ff66;font-family:Consolas,"Courier New",monospace;font-size:13.5px;line-height:1.55;overflow-y:auto;display:flex;flex-direction:column;gap:6px;touch-action:pan-y;user-select:text}',
      '.w11-term-logs{display:flex;flex-direction:column;gap:4px;flex:1;position:relative;z-index:2}',
      '.w11-term-line{white-space:pre-wrap;word-break:break-word}',
      '.w11-term-line.sys{color:#888888}',
      '.w11-term-line.info{color:#00bfff}',
      '.w11-term-line.success{color:#00ff66}',
      '.w11-term-line.deposit{color:#00ff66;font-size:17px;font-weight:900;text-shadow:0 0 12px rgba(0,255,102,.75);padding:4px 0}',
      '.w11-term-line.warn{color:#ffcc00}',
      '.w11-term-line.err{color:#ff5555;font-weight:700}',
      '.w11-term-line.cmd{color:#ffffff;font-weight:700}',
      '.w11-term-input-row{display:flex;align-items:flex-start;gap:8px;padding:6px 0;margin-top:auto;position:relative;z-index:2}',
      '.w11-term-prompt{color:#00ff66;font-weight:700;padding-top:2px;flex-shrink:0}',
      '.w11-term-input{flex:1;min-width:0;min-height:24px;max-height:130px;background:transparent;border:none;outline:none;resize:none;color:#00ff66;font-family:inherit;font-size:13.5px;line-height:1.45;caret-color:#00ff66;overflow-y:auto}',
      '.w11-term-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}',
      '.w11-term-mini-btn{padding:3px 9px;border-radius:5px;border:1px solid rgba(0,255,102,.35);background:rgba(0,255,102,.1);color:#00ff66;font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer;transition:background .15s}',
      '.w11-term-mini-btn:hover{background:rgba(0,255,102,.24)}',

      /* Visual Terminal Effects During Stages & Final Breach */
      '.w11-term-scanfx{position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0;transition:opacity .35s}',
      '.w11-win.stage-fx .w11-term-scanfx{opacity:1;background:repeating-linear-gradient(180deg,rgba(0,255,102,.03) 0px,rgba(0,255,102,.03) 2px,transparent 2px,transparent 5px)}',
      '.w11-win.hack-fx{border-color:#00ff66!important;box-shadow:0 0 36px rgba(0,255,102,.65),inset 0 0 28px rgba(0,255,102,.22)!important;animation:w11HackPulse .65s ease-in-out infinite alternate}',
      '.w11-win.hack-fx .w11-term-scanfx{opacity:1;background:radial-gradient(circle at 50% 45%,rgba(0,255,102,.18) 0%,rgba(16,185,129,.08) 45%,transparent 78%),repeating-linear-gradient(180deg,rgba(0,255,102,.07) 0px,rgba(0,255,102,.07) 2px,transparent 2px,transparent 6px);animation:w11ScanShift 1.1s linear infinite}',
      '.w11-screen.hack-lights{box-shadow:inset 0 0 42px rgba(0,255,102,.55),0 0 28px rgba(0,255,102,.45)!important}',
      '@keyframes w11HackPulse{0%{border-color:#00ff66;box-shadow:0 0 24px rgba(0,255,102,.48)}100%{border-color:#4ade80;box-shadow:0 0 48px rgba(34,197,94,.9)}}',
      '@keyframes w11ScanShift{0%{background-position:0 0}100%{background-position:0 24px}}',

      /* Messages App */
      '.w11-msg-shell{flex:1;height:100%;min-height:0;display:grid;grid-template-columns:220px 1fr;background:#111520;direction:rtl}',
      '@media(max-width:660px){.w11-msg-shell{grid-template-columns:1fr;grid-template-rows:auto 1fr}.w11-msg-sidebar{border-left:none;border-bottom:1px solid rgba(255,255,255,.08);padding:6px 8px;flex-direction:row;align-items:center;overflow-x:auto}.w11-msg-sb-title{display:none}#w11ThreadList{display:flex;flex-direction:row;gap:6px}}',
      '.w11-msg-sidebar{border-left:1px solid rgba(255,255,255,.08);background:#0d111a;padding:10px;display:flex;flex-direction:column;gap:8px}',
      '.w11-msg-sb-title{font-size:12px;font-weight:700;color:#8fa6c9;padding:4px 6px}',
      '.w11-msg-thread{padding:9px 10px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);display:flex;align-items:center;gap:9px;color:#fff;cursor:pointer;position:relative;flex-shrink:0}',
      '.w11-msg-thread.active{background:rgba(0,120,212,.22);border-color:rgba(56,189,248,.55)}',
      '.w11-thread-dot{width:8px;height:8px;border-radius:50%;background:#ef4444;margin-right:auto;flex-shrink:0}',
      '.w11-avatar{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#2563eb,#1d4ed8);border:1px solid rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;color:#fff;flex-shrink:0}',
      '.w11-avatar.hack{background:linear-gradient(135deg,#059669,#064e3b);border-color:rgba(52,211,153,.45);color:#6ee7b7}',
      '.w11-msg-main{flex:1;min-height:0;display:flex;flex-direction:column;background:#131824}',
      '.w11-chat-hdr{padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;align-items:center;justify-content:space-between;background:rgba(255,255,255,.02)}',
      '.w11-chat-body{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;touch-action:pan-y}',
      '.w11-empty{margin:auto;text-align:center;color:#94a3b8;font-size:13.5px;font-weight:600;padding:24px;line-height:1.7}',
      '.w11-bubble{max-width:82%;padding:10px 13px;border-radius:12px;font-size:13.5px;line-height:1.55;word-break:break-word;position:relative}',
      '.w11-bubble.anon{align-self:flex-start;background:#1e2536;border:1px solid rgba(148,163,184,.22);color:#f1f5f9;border-top-right-radius:3px}',
      '.w11-bubble.hack{align-self:flex-start;background:#0d231d;border:1px solid rgba(16,185,129,.42);color:#ecfdf5;border-top-right-radius:3px}',
      '.w11-bubble.me{align-self:flex-end;background:#0078d4;border:1px solid rgba(147,197,253,.35);color:#fff;border-top-left-radius:3px}',
      '.w11-bubble.blocked-red{align-self:center;background:rgba(220,38,38,.16);border:1.5px solid rgba(248,113,113,.6);color:#ff4d4f;font-weight:800;font-size:14px;direction:ltr;text-align:center}',
      '.w11-bubble .w11-time{display:block;font-size:10px;opacity:.65;margin-top:4px}',
      '.w11-gps-btn{align-self:flex-start;padding:11px 16px;border-radius:10px;border:1.5px solid rgba(56,189,248,.7);background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 6px 18px rgba(2,132,199,.4);transition:transform .12s,filter .15s}',
      '.w11-gps-btn:hover:not(:disabled){filter:brightness(1.1);transform:scale(1.02)}',
      '.w11-gps-btn.active{background:linear-gradient(135deg,#0f766e,#115e59);border-color:rgba(45,212,191,.75);box-shadow:0 6px 18px rgba(15,118,110,.4)}',
      '.w11-gps-btn.expired{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.14);color:#94a3b8;cursor:not-allowed;box-shadow:none}',
      '.w11-replies{padding:10px 12px;border-top:1px solid rgba(255,255,255,.08);background:#0e131d;display:flex;flex-wrap:wrap;gap:8px;flex-shrink:0}',
      '.w11-reply-btn{padding:8px 14px;border-radius:999px;border:1px solid rgba(96,165,250,.45);background:rgba(37,99,235,.2);color:#eff6ff;font-size:13px;font-weight:700;cursor:pointer;transition:background .15s,transform .1s}',
      '.w11-reply-btn:hover{background:rgba(37,99,235,.38);transform:scale(1.02)}',
      '.w11-reply-btn.danger{border-color:rgba(248,113,113,.48);background:rgba(220,38,38,.2);color:#fee2e2}',
      '.w11-reply-btn.danger:hover{background:rgba(220,38,38,.38)}',
      '.w11-chat-compose{padding:8px 12px;border-top:1px solid rgba(255,255,255,.08);background:#0e131d;display:flex;align-items:center;gap:8px;flex-shrink:0}',
      '.w11-chat-input{flex:1;min-width:0;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-family:inherit;font-size:13px;outline:none}',
      '.w11-chat-input:focus{border-color:rgba(52,211,153,.6)}',
      '.w11-chat-send{padding:8px 15px;border-radius:8px;border:1px solid rgba(16,185,129,.55);background:#059669;color:#fff;font-size:13px;font-weight:700;cursor:pointer}',

      /* Windows 11 Start Menu */
      '.w11-start-menu{position:absolute;bottom:54px;left:50%;transform:translateX(-50%) translateY(20px) scale(.96);width:min(520px,92%);max-height:460px;border-radius:12px;background:rgba(28,34,48,.96);backdrop-filter:blur(36px);border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 60px rgba(0,0,0,.75);display:none;flex-direction:column;z-index:40;opacity:0;transition:opacity .15s,transform .15s}',
      '.w11-start-menu.open{display:flex;opacity:1;transform:translateX(-50%) translateY(0) scale(1)}',
      '.w11-sm-search{margin:16px 18px 10px;padding:9px 14px;border-radius:8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;gap:10px;color:#94a3b8;font-size:13px}',
      '.w11-sm-pinned{padding:6px 18px 14px;display:flex;flex-direction:column;gap:10px}',
      '.w11-sm-head{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:700;color:#e2e8f0;direction:rtl}',
      '.w11-sm-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px;direction:rtl}',
      '@media(max-width:540px){.w11-sm-grid{grid-template-columns:repeat(3,1fr)}}',
      '.w11-sm-app{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 4px;border-radius:8px;background:transparent;border:none;color:#fff;cursor:pointer;transition:background .12s}',
      '.w11-sm-app:hover{background:rgba(255,255,255,.08)}',
      '.w11-sm-app-icon{width:36px;height:36px;border-radius:8px;display:flex;align-items:center;justify-content:center}',
      '.w11-sm-app span{font-size:11.5px;font-weight:600;color:#e2e8f0;text-align:center}',
      '.w11-sm-footer{margin-top:auto;padding:12px 18px;background:rgba(0,0,0,.25);border-top:1px solid rgba(255,255,255,.08);display:flex;align-items:center;justify-content:space-between;direction:rtl}',
      '.w11-sm-user{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:700;color:#fff}',
      '.w11-sm-power{width:34px;height:34px;border-radius:8px;border:1px solid rgba(248,113,113,.4);background:rgba(220,38,38,.22);color:#ff7a7a;display:flex;align-items:center;justify-content:center;cursor:pointer}',

      /* Windows 11 Taskbar */
      '.w11-taskbar{height:46px;padding:0 12px;background:rgba(20,25,36,.88);backdrop-filter:blur(24px);border-top:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;position:relative;z-index:30;flex-shrink:0}',
      '.w11-tb-left{display:flex;align-items:center;gap:8px;min-width:110px}',
      '.w11-weather{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#cbd5e1;padding:4px 8px;border-radius:6px;cursor:pointer}',
      '.w11-weather:hover{background:rgba(255,255,255,.08)}',
      '.w11-tb-center{display:flex;align-items:center;gap:6px;position:absolute;left:50%;transform:translateX(-50%)}',
      '.w11-tb-btn{width:40px;height:40px;border-radius:7px;border:1px solid transparent;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative;cursor:pointer;transition:background .12s,transform .08s}',
      '.w11-tb-btn:hover{background:rgba(255,255,255,.1)}',
      '.w11-tb-btn:active{transform:scale(.92)}',
      '.w11-tb-pill{position:absolute;bottom:2px;width:14px;height:3px;border-radius:2px;background:#60a5fa;display:none}',
      '.w11-tb-btn.active .w11-tb-pill{display:block}',
      '.w11-tb-right{display:flex;align-items:center;gap:8px;min-width:130px;justify-content:flex-end}',
      '.w11-tray-icons{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;color:#cbd5e1;font-size:12px}',
      '.w11-datetime{display:flex;flex-direction:column;align-items:flex-end;gap:1px;padding:2px 8px;border-radius:6px;color:#e2e8f0;font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.15;cursor:pointer}',
      '.w11-datetime:hover{background:rgba(255,255,255,.08)}',

      /* Laptop Base */
      '.w11-base{height:54px;background:linear-gradient(180deg,#151922 0%,#0c0f16 100%);border-radius:0 0 16px 16px;border:1.5px solid rgba(255,255,255,.12);border-top:none;display:flex;align-items:center;justify-content:center;gap:14px;padding:4px 14px;position:relative}',
      '.w11-close-laptop{height:42px;padding:0 18px;border-radius:8px;border:1px solid rgba(248,113,113,.4);background:rgba(220,38,38,.22);color:#fca5a5;font-size:13px;font-weight:700;cursor:pointer}',

      /* Two-Page White Book Modal */
      '#hackBookModal{position:fixed;inset:0;z-index:260;display:none;align-items:center;justify-content:center;padding:12px;background:rgba(6,8,14,.78);backdrop-filter:blur(6px);direction:rtl}',
      '#hackBookModal.open{display:flex}',
      '.hbk-cover{position:relative;width:min(960px,96vw);max-height:90vh;background:linear-gradient(135deg,#3b2516 0%,#27170d 100%);border-radius:14px;padding:14px 14px 18px;border:2px solid rgba(180,130,82,.45);box-shadow:0 28px 72px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,235,205,.25);display:flex;flex-direction:column;gap:10px}',
      '.hbk-topbar{display:flex;align-items:center;justify-content:space-between;color:#f3dec1;padding:0 4px}',
      '.hbk-title{font-family:Georgia,"Times New Roman",serif;font-size:15px;font-weight:700;letter-spacing:.3px}',
      '.hbk-close{width:34px;height:34px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(0,0,0,.35);color:#fff;font-size:17px;cursor:pointer;display:flex;align-items:center;justify-content:center}',
      '.hbk-close:hover{background:#dc2626;border-color:#f87171}',
      '.hbk-spread{display:grid;grid-template-columns:1fr 1fr;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(15,23,42,.12),0 10px 30px rgba(0,0,0,.45);position:relative;min-height:0;flex:1}',
      '@media(max-width:740px){.hbk-spread{grid-template-columns:1fr;overflow-y:auto}}',
      '.hbk-page{background:linear-gradient(180deg,#ffffff 0%,#f8f7f2 100%);padding:18px 20px;display:flex;flex-direction:column;gap:14px;overflow-y:auto;color:#1e293b;position:relative}',
      '.hbk-page-right{border-left:1px solid rgba(15,23,42,.12);box-shadow:inset -14px 0 24px -18px rgba(0,0,0,.22)}',
      '.hbk-page-left{box-shadow:inset 14px 0 24px -18px rgba(0,0,0,.22)}',
      '.hbk-page-num{text-align:center;font-family:"Times New Roman",Georgia,serif;font-size:13px;font-weight:700;color:#64748b;letter-spacing:2px;padding-bottom:6px;border-bottom:1px solid rgba(15,23,42,.1)}',
      '.hbk-block{display:flex;flex-direction:column;gap:6px}',
      '.hbk-block-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px}',
      '.hbk-roman-wrap{display:flex;align-items:center;gap:6px;font-family:"Times New Roman",Georgia,serif;font-size:15px;font-weight:800;color:#0f172a;letter-spacing:.6px}',
      '.hbk-roman{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:24px;padding:0 8px;border-radius:6px;background:rgba(15,23,42,.08);border:1px solid rgba(15,23,42,.22);font-family:"Times New Roman",Georgia,serif;font-size:15px;font-weight:900;color:#0f172a}',
      '.hbk-copy-btn{display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:6px;border:1px solid rgba(15,23,42,.24);background:rgba(15,23,42,.06);color:#0f172a;font-size:12px;font-weight:700;cursor:pointer;transition:background .15s,border-color .15s,transform .1s}',
      '.hbk-copy-btn:hover{background:rgba(15,23,42,.13)}',
      '.hbk-copy-btn:active{transform:scale(.95)}',
      '.hbk-copy-btn.copied{background:rgba(22,163,74,.14);border-color:rgba(22,163,74,.45);color:#15803d}',
      '.hbk-code-box{direction:ltr;text-align:left;background:rgba(15,23,42,.04);border:1.5px solid rgba(15,23,42,.18);border-radius:10px;padding:10px 12px;font-family:Consolas,"Courier New",monospace;font-size:12px;line-height:1.55;color:#0f172a;white-space:pre-wrap;word-break:break-all;user-select:text;backdrop-filter:blur(2px)}'
    ].join('');
    document.head.appendChild(st);
  }

  function buildBookModal() {
    if (document.getElementById('hackBookModal')) return;
    injectStyles();
    var wrap = document.createElement('div');
    wrap.id = 'hackBookModal';
    wrap.innerHTML = [
      '<div class="hbk-cover">',
      '  <div class="hbk-topbar">',
      '    <span class="hbk-title">سجل البروتوكولات الشبكية · Fleeca</span>',
      '    <button type="button" class="hbk-close" id="hbkCloseBtn" aria-label="إغلاق الكتاب">✕</button>',
      '  </div>',
      '  <div class="hbk-spread">',
      '    <div class="hbk-page hbk-page-right" id="hbkPageRight"></div>',
      '    <div class="hbk-page hbk-page-left" id="hbkPageLeft"></div>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(wrap);

    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) closeBookModal();
    });
    var closeBtn = document.getElementById('hbkCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        closeBookModal();
      });
    }
    renderBookPages();
  }

  function copyTextRobust(text, btnEl) {
    _internalClipboard = text;
    _systemCopyOk = false;
    var okMark = function () {
      if (!btnEl) return;
      btnEl.classList.add('copied');
      var sp = btnEl.querySelector('.hbk-copy-lbl');
      if (sp) sp.textContent = 'تم النسخ ✓';
      setTimeout(function () {
        btnEl.classList.remove('copied');
        if (sp) sp.textContent = 'نسخ';
      }, 1500);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        _systemCopyOk = true;
        okMark();
      }).catch(function () {
        _systemCopyOk = fallbackExecCopy(text);
        okMark();
      });
    } else {
      _systemCopyOk = fallbackExecCopy(text);
      okMark();
    }
  }

  function fallbackExecCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function renderBookPageBlocks(pageEl, blocks, pageRoman) {
    if (!pageEl) return;
    pageEl.innerHTML = '<div class="hbk-page-num">' + pageRoman + '</div>';
    blocks.forEach(function (blk) {
      var codeText = blk.lines.join('\n');
      var boxWrap = document.createElement('div');
      boxWrap.className = 'hbk-block';

      var hdr = document.createElement('div');
      hdr.className = 'hbk-block-hdr';

      var romWrap = document.createElement('div');
      romWrap.className = 'hbk-roman-wrap';
      romWrap.innerHTML = '<span>السطر</span><span class="hbk-roman">' + blk.roman + '</span>';

      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'hbk-copy-btn';
      copyBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span class="hbk-copy-lbl">نسخ</span>';
      copyBtn.addEventListener('click', function () {
        copyTextRobust(codeText, copyBtn);
      });

      hdr.appendChild(romWrap);
      hdr.appendChild(copyBtn);

      var pre = document.createElement('div');
      pre.className = 'hbk-code-box';
      pre.textContent = codeText;

      boxWrap.appendChild(hdr);
      boxWrap.appendChild(pre);
      pageEl.appendChild(boxWrap);
    });
  }

  function renderBookPages() {
    renderBookPageBlocks(document.getElementById('hbkPageRight'), BOOK_PAGE_RIGHT, 'I');
    renderBookPageBlocks(document.getElementById('hbkPageLeft'), BOOK_PAGE_LEFT, 'II');
  }

  function openBookModal() {
    if (!_hack.unlocked || !_hack.punishedIntroDone) return false;
    buildBookModal();
    renderBookPages();
    if (_hooks && _hooks.closeActionModals) _hooks.closeActionModals(false);
    if (_hooks && _hooks.clearMoveInputs) _hooks.clearMoveInputs();
    _isBookOpen = true;
    var modal = document.getElementById('hackBookModal');
    if (modal) modal.classList.add('open');

    if (!_hack.bookIntroDone) {
      _hack.bookIntroDone = true;
      saveHackState();
      if (_hooks && typeof _hooks.startHackFreeze === 'function') {
        _hooks.startHackFreeze(AUDIO_CHILD, function () {});
      }
    }
    return true;
  }

  function closeBookModal() {
    _isBookOpen = false;
    var modal = document.getElementById('hackBookModal');
    if (modal) modal.classList.remove('open');
  }

  function onBookPickedUp(bookId) {
    if (!bookId || !/^book[1-5]$/.test(bookId)) return;
    if (_hack.unlocked && _hack.punishedIntroDone) {
      openBookModal();
    }
  }

  function buildModal() {
    if (_uiBuilt && document.getElementById('winLaptopModal')) return;
    _uiBuilt = true;
    injectStyles();

    var modal = document.createElement('div');
    modal.id = 'winLaptopModal';
    modal.innerHTML = [
      '<div class="w11-laptop">',
      '  <div class="w11-lid">',
      '    <div class="w11-webcam"></div>',
      '    <div class="w11-screen" id="w11Screen">',
      '      <div class="w11-desktop" id="w11Desktop">',
      '        <div class="w11-bloom"></div>',

      /* Desktop Shortcuts */
      '        <div class="w11-shortcuts">',
      '          <button type="button" class="w11-shortcut" data-w11-target="app-terminal">',
      '            <div class="w11-sc-icon terminal">',
      '              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#00ff66" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
      '            </div>',
      '            <span class="w11-sc-label">تيرمينال</span>',
      '          </button>',

      '          <button type="button" class="w11-shortcut" data-w11-target="app-messages">',
      '            <span id="w11MsgBadge" class="w11-badge">0</span>',
      '            <div class="w11-sc-icon messages">',
      '              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>',
      '            </div>',
      '            <span class="w11-sc-label">المراسلة</span>',
      '          </button>',

      '          <button type="button" class="w11-shortcut" data-w11-target="dummy-recycle">',
      '            <div class="w11-sc-icon recycle">',
      '              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.8"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
      '            </div>',
      '            <span class="w11-sc-label">سلة المحذوفات</span>',
      '          </button>',
      '        </div>',

      /* Terminal Window */
      '        <div id="w11WinTerminal" class="w11-win" data-app="terminal">',
      '          <div class="w11-titlebar">',
      '            <div class="w11-term-tabs">',
      '              <div class="w11-term-tab">',
      '                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00ff66" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
      '                <span>cmd.exe</span>',
      '              </div>',
      '            </div>',
      '            <div class="w11-win-ctrls">',
      '              <button type="button" class="w11-ctrl-btn" data-w11-min="terminal" title="تصغير">—</button>',
      '              <button type="button" class="w11-ctrl-btn close" data-w11-close="terminal" title="إغلاق">✕</button>',
      '            </div>',
      '          </div>',
      '          <div class="w11-term-body" id="w11TermBody">',
      '            <div class="w11-term-scanfx"></div>',
      '            <div id="w11TermLogs" class="w11-term-logs"></div>',
      '            <div class="w11-term-input-row">',
      '              <span class="w11-term-prompt" id="w11TermPrompt">&gt;</span>',
      '              <textarea id="w11TermInput" class="w11-term-input" rows="1" autocomplete="off" spellcheck="false" placeholder="..."></textarea>',
      '              <div class="w11-term-actions">',
      '                <button type="button" id="w11TermPasteBtn" class="w11-term-mini-btn" title="لصق الكود">لصق</button>',
      '                <button type="button" id="w11TermRunBtn" class="w11-term-mini-btn" title="تنفيذ">تنفيذ ↵</button>',
      '              </div>',
      '            </div>',
      '          </div>',
      '        </div>',

      /* Messages Window */
      '        <div id="w11WinMessages" class="w11-win" data-app="messages">',
      '          <div class="w11-titlebar">',
      '            <div class="w11-title-left">',
      '              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      '              <span>المراسلة المشفرة · Messages</span>',
      '            </div>',
      '            <div class="w11-win-ctrls">',
      '              <button type="button" class="w11-ctrl-btn" data-w11-min="messages" title="تصغير">—</button>',
      '              <button type="button" class="w11-ctrl-btn close" data-w11-close="messages" title="إغلاق">✕</button>',
      '            </div>',
      '          </div>',
      '          <div class="w11-msg-shell">',
      '            <div class="w11-msg-sidebar">',
      '              <div class="w11-msg-sb-title">المحادثات المفتوحة</div>',
      '              <div id="w11ThreadList"></div>',
      '            </div>',
      '            <div class="w11-msg-main">',
      '              <div id="w11ChatHdr" class="w11-chat-hdr"></div>',
      '              <div id="w11ChatBody" class="w11-chat-body"></div>',
      '              <div id="w11Replies" class="w11-replies" style="display:none"></div>',
      '              <form id="w11ChatCompose" class="w11-chat-compose" style="display:none">',
      '                <input type="text" id="w11ChatInput" class="w11-chat-input" autocomplete="off" placeholder="اكتب رسالتك هنا...">',
      '                <button type="submit" class="w11-chat-send">إرسال</button>',
      '              </form>',
      '            </div>',
      '          </div>',
      '        </div>',

      /* Windows 11 Start Menu */
      '        <div id="w11StartMenu" class="w11-start-menu">',
      '          <div class="w11-sm-search">',
      '            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      '            <span>اكتب هنا للبحث في التطبيقات...</span>',
      '          </div>',
      '          <div class="w11-sm-pinned">',
      '            <div class="w11-sm-head"><span>مثبت (Pinned Apps)</span></div>',
      '            <div class="w11-sm-grid">',
      '              <button type="button" class="w11-sm-app" data-w11-target="app-terminal">',
      '                <div class="w11-sm-app-icon" style="background:#000000"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00ff66" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></div>',
      '                <span>تيرمينال</span>',
      '              </button>',
      '              <button type="button" class="w11-sm-app" data-w11-target="app-messages">',
      '                <div class="w11-sm-app-icon" style="background:#0078d4"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div>',
      '                <span>المراسلة</span>',
      '              </button>',
      '              <button type="button" class="w11-sm-app" data-w11-target="dummy-explorer">',
      '                <div class="w11-sm-app-icon" style="background:#f59e0b"><svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg></div>',
      '                <span>الملفات</span>',
      '              </button>',
      '              <button type="button" class="w11-sm-app" data-w11-target="dummy-edge">',
      '                <div class="w11-sm-app-icon" style="background:#0ea5e9"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></div>',
      '                <span>Edge</span>',
      '              </button>',
      '              <button type="button" class="w11-sm-app" data-w11-target="dummy-settings">',
      '                <div class="w11-sm-app-icon" style="background:#475569"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>',
      '                <span>الإعدادات</span>',
      '              </button>',
      '              <button type="button" class="w11-sm-app" data-w11-target="dummy-calc">',
      '                <div class="w11-sm-app-icon" style="background:#334155"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="16" y1="14" x2="16" y2="18"/><path d="M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M8 18h.01M12 18h.01"/></svg></div>',
      '                <span>الحاسبة</span>',
      '              </button>',
      '            </div>',
      '          </div>',
      '          <div class="w11-sm-footer">',
      '            <div class="w11-sm-user">',
      '              <div class="w11-avatar" style="width:30px;height:30px;font-size:12px;background:#3b82f6">P</div>',
      '              <span>المطور (Player)</span>',
      '            </div>',
      '            <button type="button" class="w11-sm-power" id="w11SmPower" title="إيقاف التشغيل">',
      '              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>',
      '            </button>',
      '          </div>',
      '        </div>',
      '      </div>',

      /* Windows 11 Taskbar */
      '      <div class="w11-taskbar" id="w11Taskbar">',
      '        <div class="w11-tb-left">',
      '          <div class="w11-weather" title="طقس اليوم">',
      '            <span>🌤️</span><span>26°C صافي</span>',
      '          </div>',
      '        </div>',
      '        <div class="w11-tb-center">',
      '          <button type="button" class="w11-tb-btn" id="w11StartBtn" title="ابدأ (Start)">',
      '            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">',
      '              <rect x="1" y="1" width="8" height="8" rx="1.5" fill="#0078d4"/>',
      '              <rect x="11" y="1" width="8" height="8" rx="1.5" fill="#0078d4"/>',
      '              <rect x="1" y="11" width="8" height="8" rx="1.5" fill="#0078d4"/>',
      '              <rect x="11" y="11" width="8" height="8" rx="1.5" fill="#0078d4"/>',
      '            </svg>',
      '          </button>',
      '          <button type="button" class="w11-tb-btn" id="w11SearchBtn" title="بحث">',
      '            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      '          </button>',
      '          <button type="button" class="w11-tb-btn" id="w11TbTerminal" data-w11-target="app-terminal" title="تيرمينال">',
      '            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00ff66" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
      '            <div class="w11-tb-pill"></div>',
      '          </button>',
      '          <button type="button" class="w11-tb-btn" id="w11TbMessages" data-w11-target="app-messages" title="المراسلة">',
      '            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      '            <div class="w11-tb-pill"></div>',
      '          </button>',
      '        </div>',
      '        <div class="w11-tb-right">',
      '          <div class="w11-tray-icons">',
      '            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>',
      '            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
      '            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>',
      '          </div>',
      '          <div class="w11-datetime">',
      '            <span id="w11Time">--:--</span>',
      '            <span id="w11Date">--/--/----</span>',
      '          </div>',
      '        </div>',
      '      </div>',
      '    </div>',
      '  </div>',

      /* Laptop Base */
      '  <div class="w11-base">',
      '    <button type="button" class="w11-close-laptop" id="w11CloseBtn">إغلاق اللابتوب</button>',
      '  </div>',
      '</div>'
    ].join('');

    document.body.appendChild(modal);
    setupAppControls();
  }

  function resizeTermInput(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(130, Math.max(24, el.scrollHeight)) + 'px';
  }

  function claimPendingHackPayout() {
    if (_hack.pendingPayout > 0 && !_hack.payoutClaimed) {
      var amt = _hack.pendingPayout;
      _hack.pendingPayout = 0;
      _hack.payoutClaimed = true;
      _hack.hackFinished = true;
      saveHackState();
      if (_hooks && _hooks.addMoney) _hooks.addMoney(amt);
      if (_hooks && _hooks.playMoneySound) _hooks.playMoneySound();
      if (_hooks && _hooks.showCenterToast) {
        _hooks.showCenterToast('+$2,000,000', 'pos', 4.2);
      }
    }
  }

  function clearHackIdleTimer() {
    if (_hackIdleTimer) {
      clearTimeout(_hackIdleTimer);
      _hackIdleTimer = null;
    }
  }

  function triggerNoCodePunishment() {
    clearHackIdleTimer();
    if (_hack.punishedIntroDone || _hack.hackFinished) return;
    _hack.punishedIntroDone = true;
    saveHackState();
    close();
    if (_hooks && typeof _hooks.startHackFreeze === 'function') {
      _hooks.startHackFreeze(AUDIO_NO_CODE, function () {});
    }
  }

  function armHackIdleTimer() {
    clearHackIdleTimer();
    if (!_isOpen || !_openApps.terminal) return;
    if (_hack.unlocked && _hack.unread === 0 && !_hack.punishedIntroDone && !_hack.hackFinished && _hack.completedStep === 0) {
      _hackIdleTimer = setTimeout(function () {
        if (_isOpen && _openApps.terminal && _hack.unlocked && _hack.unread === 0 && !_hack.punishedIntroDone && !_hack.hackFinished) {
          triggerNoCodePunishment();
        }
      }, 20000);
    }
  }

  function setupAppControls() {
    var modal = document.getElementById('winLaptopModal');
    if (!modal) return;

    modal.addEventListener('click', function (e) {
      if (e.target === modal) close();
    });

    modal.querySelectorAll('[data-w11-target]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var target = btn.getAttribute('data-w11-target');
        _startMenuOpen = false;
        if (target === 'app-terminal') {
          openApp('terminal');
        } else if (target === 'app-messages') {
          openApp('messages');
        } else if (target === 'dummy-explorer') {
          appendTermLog('Explorer: C:\\Users\\Developer> (Dir listing ok)', 'info');
          openApp('terminal');
        } else if (target === 'dummy-settings') {
          appendTermLog('Settings: System running at 60 FPS · Delta Drive Engine Online', 'sys');
          openApp('terminal');
        } else if (target === 'dummy-edge') {
          appendTermLog('Edge Browser: Loading Port Logistics Portal...', 'info');
          openApp('terminal');
        } else if (target === 'dummy-calc') {
          appendTermLog('Calc: Ready', 'info');
          openApp('terminal');
        } else if (target === 'dummy-recycle') {
          appendTermLog('Recycle Bin: 0 deleted items.', 'sys');
          openApp('terminal');
        }
      });
    });

    modal.querySelectorAll('[data-w11-min],[data-w11-close]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var app = btn.getAttribute('data-w11-min') || btn.getAttribute('data-w11-close');
        _openApps[app] = false;
        if (app === 'terminal') {
          clearHackIdleTimer();
          claimPendingHackPayout();
        }
        renderDesktopUI();
      });
    });

    var startBtn = document.getElementById('w11StartBtn');
    if (startBtn) {
      startBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        _startMenuOpen = !_startMenuOpen;
        renderDesktopUI();
      });
    }

    var powerBtn = document.getElementById('w11SmPower');
    if (powerBtn) {
      powerBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        close();
      });
    }

    var closeBtn = document.getElementById('w11CloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        close();
      });
    }

    var termBody = document.getElementById('w11TermBody');
    var termInput = document.getElementById('w11TermInput');
    var termPasteBtn = document.getElementById('w11TermPasteBtn');
    var termRunBtn = document.getElementById('w11TermRunBtn');

    if (termBody && termInput) {
      termBody.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('button')) return;
        termInput.focus();
      });

      termInput.addEventListener('input', function () {
        resizeTermInput(termInput);
      });

      termInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          submitTerminalInput();
        }
      });
    }

    if (termRunBtn) {
      termRunBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        submitTerminalInput();
      });
    }

    if (termPasteBtn && termInput) {
      termPasteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var applyClip = function (txt) {
          if (!txt) return;
          termInput.value = termInput.value ? (termInput.value + '\n' + txt) : txt;
          resizeTermInput(termInput);
          termInput.focus();
        };
        if (_internalClipboard && !_systemCopyOk) {
          applyClip(_internalClipboard);
          return;
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (txt) {
            if (txt) applyClip(txt);
            else if (_internalClipboard) applyClip(_internalClipboard);
          }).catch(function () {
            if (_internalClipboard) applyClip(_internalClipboard);
          });
        } else if (_internalClipboard) {
          applyClip(_internalClipboard);
        }
      });
    }

    var composeForm = document.getElementById('w11ChatCompose');
    var chatInput = document.getElementById('w11ChatInput');
    if (composeForm && chatInput) {
      composeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var txt = chatInput.value.trim();
        if (!txt) return;
        chatInput.value = '';
        if (_activeThread === 'hack') {
          pushHackMsg('me', txt);
          saveHackState();
          renderMessagesApp();
          if (_hack.unlocked && !_hack.punishedIntroDone && !_hack.hackFinished) {
            setTimeout(function () {
              triggerNoCodePunishment();
            }, 350);
          }
        }
      });
    }
  }

  function submitTerminalInput() {
    var termInput = document.getElementById('w11TermInput');
    if (!termInput || _isExecutingStage) return;
    var val = termInput.value.trim();
    termInput.value = '';
    resizeTermInput(termInput);
    if (val) runTerminalCommand(val);
  }

  function appendTermLog(text, type) {
    _terminalLogs.push({ text: text, type: type || 'info' });
    if (_terminalLogs.length > 140) _terminalLogs.shift();
    renderTerminalLogs();
  }

  function renderTerminalLogs() {
    var logsEl = document.getElementById('w11TermLogs');
    if (!logsEl) return;
    logsEl.innerHTML = '';
    for (var i = 0; i < _terminalLogs.length; i++) {
      var item = _terminalLogs[i];
      var div = document.createElement('div');
      div.className = 'w11-term-line ' + (item.type || 'sys');
      div.textContent = item.text;
      logsEl.appendChild(div);
    }
    var promptEl = document.getElementById('w11TermPrompt');
    if (promptEl) {
      promptEl.textContent = _lineBuffer.length ? '...' : '>';
    }
    var body = document.getElementById('w11TermBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function normalizeLines(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(function (s) { return s.replace(/\s+/g, ' ').trim(); })
      .filter(function (s) { return s.length > 0; });
  }

  function sameLines(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function runAnimatedLines(steps, stageFx, finalFx, onFinish) {
    _isExecutingStage = true;
    clearHackIdleTimer();
    var wTerm = document.getElementById('w11WinTerminal');
    var screen = document.getElementById('w11Screen');
    if (wTerm && stageFx) wTerm.classList.add('stage-fx');
    if (wTerm && finalFx) wTerm.classList.add('hack-fx');
    if (screen && finalFx) screen.classList.add('hack-lights');

    var idx = 0;
    function tick() {
      if (idx >= steps.length) {
        _isExecutingStage = false;
        if (wTerm && stageFx && !finalFx) wTerm.classList.remove('stage-fx');
        if (typeof onFinish === 'function') onFinish();
        return;
      }
      var it = steps[idx++];
      appendTermLog(it.t, it.c || 'info');
      setTimeout(tick, it.d || 150);
    }
    tick();
  }

  function executeHackStage(stageIdx) {
    var stageNum = stageIdx + 1;

    if (stageNum === 1) {
      runAnimatedLines([
        { t: '[DNS] Querying core.fleeca-bank.net ...', c: 'info', d: 140 },
        { t: '[DNS] Resolved A 104.22.14.88 · Gateway Online', c: 'success', d: 160 },
        { t: '[SCAN] Checking gateway.fleeca-bank.net [443, 8443] ...', c: 'info', d: 150 },
        { t: '[PORT] 443/tcp OPEN (TLSv1.3) · 8443/tcp OPEN (Vault-GW)', c: 'success', d: 170 },
        { t: '[HTTP] HTTP/2 200 OK · Node: FleecaBank-EU-Vault', c: 'info', d: 150 },
        { t: '[STAGE I] Target Fleeca Bank locked successfully.', c: 'success', d: 120 }
      ], true, false, function () {
        _hack.completedStep = 1;
        saveHackState();
      });
      return;
    }

    if (stageNum === 2) {
      runAnimatedLines([
        { t: '[PKG] Fetching fleeca-sdk@4.2 ... [####------] 40%', c: 'info', d: 130 },
        { t: '[PKG] Fetching crypt-core ...      [########--] 82%', c: 'info', d: 130 },
        { t: '[PKG] Fetching net-tunnel-lib ...  [##########] 100%', c: 'success', d: 140 },
        { t: '[PKG] Fetching tls-client ...      [##########] 100%', c: 'success', d: 130 },
        { t: '[ENV] Initializing eu-west secure workspace ... OK', c: 'info', d: 150 },
        { t: '[MOD] sec_cipher_v4 verified (SHA-256: 9f4a..d21c)', c: 'success', d: 150 },
        { t: '[STAGE II] Modules installed & loaded.', c: 'success', d: 120 }
      ], true, false, function () {
        _hack.completedStep = 2;
        saveHackState();
      });
      return;
    }

    if (stageNum === 3) {
      runAnimatedLines([
        { t: '[RELAY] Hop 1 -> 198.51.100.44:9050 [CONNECTED]', c: 'info', d: 150 },
        { t: '[PROBE] gateway.fleeca-bank.net handshake active ...', c: 'warn', d: 160 },
        { t: '[ROUTE] Attaching encrypted channel on port 8443 (TLS 1.3)', c: 'info', d: 160 },
        { t: '[GATEWAY] Bypassing perimeter filter ... [OK]', c: 'success', d: 180 },
        { t: '[STAGE III] Network tunnel established with FleecaBank.', c: 'success', d: 120 }
      ], true, false, function () {
        _hack.completedStep = 3;
        saveHackState();
      });
      return;
    }

    if (stageNum === 4) {
      runAnimatedLines([
        { t: '[RSA-4096] Loading rsa_4096.pem keypair ...', c: 'info', d: 150 },
        { t: '[LEDGER] Synchronizing ledger.dat @ Fleeca Bank:8443 ...', c: 'warn', d: 170 },
        { t: '[BRIDGE] Pipe 127.0.0.1:9443 <-> vault.fleeca-bank.net [ACTIVE]', c: 'info', d: 170 },
        { t: '[AUTH] SESSION=FLC-9941-ROOT-KEY extracted', c: 'success', d: 180 },
        { t: '[STAGE IV] Root vault session acquired.', c: 'success', d: 120 }
      ], true, false, function () {
        _hack.completedStep = 4;
        saveHackState();
      });
      return;
    }

    if (stageNum === 5) {
      _hack.completedStep = 5;
      _hack.hackFinished = true;
      _hack.pendingPayout = HACK_REWARD_AMOUNT;
      _hack.payoutClaimed = false;
      saveHackState();
      runAnimatedLines([
        { t: '[EXEC] Attaching CORE-01 with root token ...', c: 'warn', d: 180 },
        { t: '[VAULT] FLEECA-RESERVE-991 unlocking ... [###-------] 31%', c: 'info', d: 180 },
        { t: '[VAULT] FLEECA-RESERVE-991 unlocking ... [#######---] 74%', c: 'info', d: 180 },
        { t: '[VAULT] FLEECA-RESERVE-991 UNLOCKED  ... [##########] 100%', c: 'success', d: 200 },
        { t: '[WIRE] Dispatching swift-transfer -> ACC-LOCAL-01 ...', c: 'warn', d: 220 },
        { t: '[LEDGER] Transaction committed · Clearing audit trail ...', c: 'success', d: 240 },
        { t: 'تم إيداع مبلغ', c: 'deposit', d: 220 },
        { t: '$2,000,000 (مليونين دولار)', c: 'deposit', d: 120 }
      ], true, true, function () {
        saveHackState();
      });
    }
  }

  function runTerminalCommand(cmd) {
    var lines = normalizeLines(cmd);
    for (var i = 0; i < lines.length; i++) {
      appendTermLog((_lineBuffer.length ? '... ' : '> ') + lines[i], 'cmd');
    }

    var single = lines.length === 1 ? lines[0].toLowerCase() : '';

    if (single === 'clear' || single === 'cls') {
      _lineBuffer = [];
      _terminalLogs = [];
      renderTerminalLogs();
      return;
    }

    if (single === 'help' && (!_hack.unlocked || _hack.punishedIntroDone)) {
      appendTermLog('Terminal Active. Enter commands or code blocks.', 'info');
      appendTermLog('  status    - Check vehicle diagnostics & cash', 'sys');
      appendTermLog('  cargo     - View weapon crate cargo mission info', 'sys');
      appendTermLog('  clear     - Clear terminal buffer', 'sys');
      return;
    }

    if (single === 'status') {
      var money = (_hooks && typeof _hooks.getPlayerMoney === 'function')
        ? _hooks.getPlayerMoney()
        : '---';
      var ownsC10 = _hooks && _hooks.isVehicleOwned ? _hooks.isVehicleOwned('chevrolet_c10_1984') : false;
      appendTermLog('Player Cash: ' + money + ' | Contract Payout: $5,000', 'success');
      appendTermLog('Chevrolet C10: ' + (ownsC10 ? 'OWNED' : 'NOT OWNED'), ownsC10 ? 'success' : 'warn');
      appendTermLog('Mission Stage: ' + _state.missionStage, 'sys');
      return;
    }

    if (single === 'cargo') {
      appendTermLog('Weapon Crate Contract: Hangar 2 -> Criminal (-299.7, 1232.61). Payout: $5,000.', 'success');
      return;
    }

    // Hack Mission Command Handling
    if (_hack.unlocked && _hack.unread === 0 && !_hack.hackFinished) {
      if (!_hack.punishedIntroDone) {
        triggerNoCodePunishment();
        return;
      }

      var expectedIdx = Math.max(0, Math.min(HACK_STAGES.length - 1, _hack.completedStep || 0));
      var targetStage = HACK_STAGES[expectedIdx];
      var expectedNorm = normalizeLines(targetStage.lines.join('\n'));

      // Check full block match directly
      if (sameLines(lines, expectedNorm)) {
        _lineBuffer = [];
        renderTerminalLogs();
        executeHackStage(expectedIdx);
        return;
      }

      // Support line-by-line sequential typing/entry
      var combined = _lineBuffer.concat(lines);
      var prefixMatch = combined.length <= expectedNorm.length;
      if (prefixMatch) {
        for (var k = 0; k < combined.length; k++) {
          if (combined[k] !== expectedNorm[k]) {
            prefixMatch = false;
            break;
          }
        }
      }

      if (prefixMatch) {
        _lineBuffer = combined;
        if (_lineBuffer.length === expectedNorm.length) {
          _lineBuffer = [];
          renderTerminalLogs();
          executeHackStage(expectedIdx);
        } else {
          appendTermLog('[' + _lineBuffer.length + '/' + expectedNorm.length + '] تم قبول السطر — أكمل الأسطر المتبقية', 'info');
          renderTerminalLogs();
        }
        return;
      }

      // Check if player entered a valid block out of sequence
      for (var s = 0; s < HACK_STAGES.length; s++) {
        if (s !== expectedIdx && sameLines(lines, normalizeLines(HACK_STAGES[s].lines.join('\n')))) {
          _lineBuffer = [];
          appendTermLog('[ERR] الترتيب غير صحيح! المطلوب الآن المرحلة (' + targetStage.roman + ').', 'err');
          return;
        }
      }

      _lineBuffer = [];
      appendTermLog('[ERR] الأمر غير متطابق مع تسلسل (' + targetStage.roman + '). تأكد من نسخ الكود الصحيح.', 'err');
      return;
    }

    appendTermLog('Command executed: ' + cmd, 'sys');
  }

  function openApp(appName) {
    _openApps[appName] = true;
    _topApp = appName;
    _startMenuOpen = false;
    if (appName === 'messages') {
      if (_activeThread === 'hack' && _hack.unread > 0) {
        _hack.unread = 0;
        saveHackState();
      } else if (_activeThread === 'anon' && _state.unread > 0) {
        _state.unread = 0;
        saveState();
      } else {
        if (_hack.unread > 0 && _hack.unlocked) {
          _activeThread = 'hack';
          _hack.unread = 0;
          saveHackState();
        } else if (_state.unread > 0) {
          _activeThread = 'anon';
          _state.unread = 0;
          saveState();
        }
      }
      clearHackIdleTimer();
    } else if (appName === 'terminal') {
      armHackIdleTimer();
    }
    renderDesktopUI();
  }

  function renderDesktopUI() {
    if (!document.getElementById('winLaptopModal')) return;

    var wTerm = document.getElementById('w11WinTerminal');
    var wMsg = document.getElementById('w11WinMessages');
    var screen = document.getElementById('w11Screen');
    var tbTerm = document.getElementById('w11TbTerminal');
    var tbMsg = document.getElementById('w11TbMessages');
    var sm = document.getElementById('w11StartMenu');
    var badge = document.getElementById('w11MsgBadge');

    if (wTerm) {
      wTerm.classList.toggle('open', !!_openApps.terminal);
      wTerm.classList.toggle('top', _topApp === 'terminal');
      wTerm.classList.toggle('hack-fx', !!_hack.hackFinished);
    }
    if (screen) {
      screen.classList.toggle('hack-lights', !!_hack.hackFinished && !!_openApps.terminal);
    }
    if (wMsg) {
      wMsg.classList.toggle('open', !!_openApps.messages);
      wMsg.classList.toggle('top', _topApp === 'messages');
    }
    if (tbTerm) tbTerm.classList.toggle('active', !!_openApps.terminal);
    if (tbMsg) tbMsg.classList.toggle('active', !!_openApps.messages);
    if (sm) sm.classList.toggle('open', _startMenuOpen);

    var totUnread = totalUnreadCount();
    if (badge) {
      badge.textContent = String(totUnread);
      badge.classList.toggle('on', totUnread > 0);
    }

    renderTerminalLogs();
    renderMessagesApp();

    var timeEl = document.getElementById('w11Time');
    var dateEl = document.getElementById('w11Date');
    if (timeEl) timeEl.textContent = nowTimeStr();
    if (dateEl) dateEl.textContent = nowDateStr();
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderMessagesApp() {
    var threadList = document.getElementById('w11ThreadList');
    var chatHdr = document.getElementById('w11ChatHdr');
    var chatBody = document.getElementById('w11ChatBody');
    var repliesEl = document.getElementById('w11Replies');
    var composeEl = document.getElementById('w11ChatCompose');
    if (!threadList || !chatHdr || !chatBody || !repliesEl) return;

    var hasAnon = _state.unlocked && _state.chatStage !== 'locked' && _state.chatStage !== 'blocked_by_player';
    var hasHack = !!_hack.unlocked;

    if (!hasAnon && !hasHack) {
      threadList.innerHTML = '<div style="font-size:12px;color:#64748b;padding:8px">لا توجد محادثات</div>';
      chatHdr.innerHTML = '<span style="font-weight:700;color:#94a3b8;font-size:13px">صندوق الرسائل فارغ</span>';
      chatBody.innerHTML = '<div class="w11-empty">' +
        (_state.chatStage === 'blocked_by_player'
          ? 'تم حظر المرسل وإخفاء المحادثة.'
          : 'لا توجد رسائل جديدة حالياً.') +
        '</div>';
      repliesEl.style.display = 'none';
      repliesEl.innerHTML = '';
      if (composeEl) composeEl.style.display = 'none';
      return;
    }

    if (_activeThread === 'hack' && !hasHack) _activeThread = 'anon';
    if (_activeThread === 'anon' && !hasAnon) _activeThread = 'hack';

    threadList.innerHTML = '';

    if (hasHack) {
      var thHack = document.createElement('div');
      thHack.className = 'w11-msg-thread' + (_activeThread === 'hack' ? ' active' : '');
      thHack.innerHTML = [
        '<div class="w11-avatar hack">&gt;_</div>',
        '<div style="min-width:0">',
        '  <div style="font-size:13px;font-weight:700">هاك</div>',
        '  <div style="font-size:11px;color:#6ee7b7">مصدر مجهول</div>',
        '</div>',
        (_hack.unread > 0 ? '<span class="w11-thread-dot"></span>' : '')
      ].join('');
      thHack.addEventListener('click', function () {
        _activeThread = 'hack';
        if (_hack.unread > 0) {
          _hack.unread = 0;
          saveHackState();
        }
        renderDesktopUI();
      });
      threadList.appendChild(thHack);
    }

    if (hasAnon) {
      var contactName = (_state.completedCount > 0 || _state.missionStage === 'go_deliver') ? 'المجرم (مجهول)' : 'مجهول';
      var thAnon = document.createElement('div');
      thAnon.className = 'w11-msg-thread' + (_activeThread === 'anon' ? ' active' : '');
      thAnon.innerHTML = [
        '<div class="w11-avatar">؟</div>',
        '<div style="min-width:0">',
        '  <div style="font-size:13px;font-weight:700">' + contactName + '</div>',
        '  <div style="font-size:11px;color:#93c5fd">اتصال مشفر</div>',
        '</div>',
        (_state.unread > 0 ? '<span class="w11-thread-dot"></span>' : '')
      ].join('');
      thAnon.addEventListener('click', function () {
        _activeThread = 'anon';
        if (_state.unread > 0) {
          _state.unread = 0;
          saveState();
        }
        renderDesktopUI();
      });
      threadList.appendChild(thAnon);
    }

    // Render active thread content
    if (_activeThread === 'hack') {
      chatHdr.innerHTML = [
        '<div style="display:flex;align-items:center;gap:9px">',
        '  <div class="w11-avatar hack" style="width:30px;height:30px;font-size:12px">&gt;_</div>',
        '  <div><div style="font-size:13.5px;font-weight:700;color:#fff">هاك</div><div style="font-size:11px;color:#34d399">رسالة مشفرة مجهولة</div></div>',
        '</div>',
        '<span style="font-size:11px;color:#64748b">مشفر · مجهول</span>'
      ].join('');

      chatBody.innerHTML = '';
      for (var hi = 0; hi < _hack.messages.length; hi++) {
        var hmsg = _hack.messages[hi];
        var hbub = document.createElement('div');
        hbub.className = 'w11-bubble ' + (hmsg.from === 'me' ? 'me' : 'hack');
        hbub.innerHTML = escapeHtml(hmsg.text) + (hmsg.time ? '<span class="w11-time">' + escapeHtml(hmsg.time) + '</span>' : '');
        chatBody.appendChild(hbub);
      }
      chatBody.scrollTop = chatBody.scrollHeight;
      repliesEl.style.display = 'none';
      repliesEl.innerHTML = '';
      if (composeEl) composeEl.style.display = 'flex';
      return;
    }

    // Render anon criminal thread
    if (composeEl) composeEl.style.display = 'none';
    var anonName = (_state.completedCount > 0 || _state.missionStage === 'go_deliver') ? 'المجرم (مجهول)' : 'مجهول';
    chatHdr.innerHTML = [
      '<div style="display:flex;align-items:center;gap:9px">',
      '  <div class="w11-avatar" style="width:30px;height:30px;font-size:12px">؟</div>',
      '  <div><div style="font-size:13.5px;font-weight:700;color:#fff">' + anonName + '</div><div style="font-size:11px;color:#38bdf8">محادثة سرية مشفرة</div></div>',
      '</div>',
      '<span style="font-size:11px;color:#64748b">مشفر P2P</span>'
    ].join('');

    chatBody.innerHTML = '';
    for (var i = 0; i < _state.messages.length; i++) {
      var msg = _state.messages[i];
      if (msg.from === 'gps') {
        var gpsBtn = document.createElement('button');
        gpsBtn.type = 'button';
        var isMissionActive = (_state.missionStage !== 'none' && _activeCrate);
        var isCooldown = (_state.chatStage === 'cooldown' || msg.expired);

        if (isMissionActive) {
          gpsBtn.className = 'w11-gps-btn active';
          gpsBtn.innerHTML = '<span>📍</span><span>https://maps.google.com/?q=-1383.91,-575.77 (Hangar 2)</span><span style="font-size:11px;color:#a7f3d0;margin-right:auto;font-weight:600">[ملاحة نشطة]</span>';
          gpsBtn.addEventListener('click', function () {
            close();
            if (_hooks && _hooks.setMapGps) {
              if (_state.missionStage === 'go_pickup' && _activeCrate) {
                _hooks.setMapGps(_activeCrate.x, _activeCrate.z, 'Hangar 2');
              } else if (_state.missionStage === 'go_deliver') {
                var sp = getDeliverySpot();
                _hooks.setMapGps(sp.x, sp.z, 'Criminal');
              }
            }
          });
        } else if (isCooldown) {
          gpsBtn.className = 'w11-gps-btn expired';
          gpsBtn.disabled = true;
          var cdRem = Math.max(0, (_state.nextOfferAt || 0) - Date.now());
          gpsBtn.innerHTML = '<span>🔒</span><span style="text-decoration:line-through;opacity:.7">https://maps.google.com/?q=-1383.91,-575.77</span><span style="font-size:11px;color:#f87171;margin-right:auto;font-weight:600">[انتهت الصلاحية · شحنة جديدة بعد ' + formatCountdown(cdRem) + ']</span>';
        } else {
          gpsBtn.className = 'w11-gps-btn';
          gpsBtn.innerHTML = '<span>📍</span><span>https://maps.google.com/?q=-1383.91,-575.77 (Hangar 2)</span><span style="font-size:11px;color:#bae6fd;margin-right:auto;font-weight:600">[اضغط لبدء المهمة]</span>';
          gpsBtn.addEventListener('click', function () {
            close();
            startWeaponMission();
          });
        }
        chatBody.appendChild(gpsBtn);
      } else {
        var bub = document.createElement('div');
        if (msg.from === 'system' && msg.color === 'red') {
          bub.className = 'w11-bubble blocked-red';
        } else if (msg.from === 'me') {
          bub.className = 'w11-bubble me';
        } else {
          bub.className = 'w11-bubble anon';
        }
        bub.innerHTML = escapeHtml(msg.text) + (msg.time ? '<span class="w11-time">' + escapeHtml(msg.time) + '</span>' : '');
        chatBody.appendChild(bub);
      }
    }
    chatBody.scrollTop = chatBody.scrollHeight;

    repliesEl.innerHTML = '';
    var btns = [];
    if (_state.chatStage === 'step1') {
      btns = [
        { label: 'لا شكراً لا أريد', kind: 'danger', act: 'decline1' },
        { label: 'من أنت؟', kind: 'normal', act: 'who' },
        { label: 'حسناً، ما هو العرض؟', kind: 'normal', act: 'askOffer' }
      ];
    } else if (_state.chatStage === 'step2') {
      btns = [
        { label: 'لا أريد', kind: 'danger', act: 'blockPlayer' },
        { label: 'حسناً، أين تريد أن أسلم لك البضائع؟', kind: 'normal', act: 'acceptOffer' }
      ];
    }

    if (btns.length) {
      repliesEl.style.display = 'flex';
      btns.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w11-reply-btn' + (b.kind === 'danger' ? ' danger' : '');
        btn.textContent = b.label;
        btn.addEventListener('click', function () {
          handleReply(b.act, b.label);
        });
        repliesEl.appendChild(btn);
      });
    } else {
      repliesEl.style.display = 'none';
    }
  }

  function pushMsg(from, text, color) {
    _state.messages.push({
      from: from,
      text: text,
      color: color || '',
      time: nowTimeStr()
    });
  }

  function pushHackMsg(from, text) {
    _hack.messages.push({
      from: from,
      text: text,
      time: nowTimeStr()
    });
  }

  function checkHackUnlockSilently() {
    if (_hack.unlocked) return;
    if ((_hack.mcdCount || 0) >= HACK_MCD_REQ && (_hack.portCount || 0) >= HACK_PORT_REQ) {
      _hack.unlocked = true;
      _hack.messages = [];
      pushHackMsg('hack', 'مرحبا، شفت انه عندك شغف كبير.. لماذا لا تجرب أن تبرمج من خلال تطبيق التيرمينال؟');
      _hack.unread = (_hack.unread || 0) + 1;
      saveHackState();
      // Silent arrival: never show any on-screen game notification/toast
      if (_isOpen) renderDesktopUI();
    }
  }

  function onMcdDeliveryComplete() {
    _hack.mcdCount = (_hack.mcdCount || 0) + 1;
    saveHackState();
    checkHackUnlockSilently();
  }

  function handleReply(action, label) {
    if (action === 'decline1') {
      pushMsg('me', label);
      pushMsg('anon', 'تباً لك');
      _state.chatStage = 'rejected';
    } else if (action === 'who') {
      pushMsg('me', label);
      pushMsg('system', 'You have been blocked', 'red');
      _state.chatStage = 'blocked_by_anon';
    } else if (action === 'askOffer') {
      pushMsg('me', label);
      pushMsg('anon', 'يوجد عندي بضائع في الميناء في الهنجر الثاني، أريد منك أن تجلبها لي باستخدام مركبتك مقابل 5000 دولار');
      _state.chatStage = 'step2';
    } else if (action === 'blockPlayer') {
      _state.chatStage = 'blocked_by_player';
      _state.messages = [];
      _state.unread = 0;
    } else if (action === 'acceptOffer') {
      pushMsg('me', label);
      pushMsg('anon', 'أقوم بإرسال موقع الشحنة');
      pushMsg('gps', 'رابط موقع الشحنة — الهنجر الثاني (GPS)');
      _state.chatStage = 'gps_ready';
    }
    saveState();
    renderDesktopUI();
  }

  function removeActiveCrate() {
    if (!_activeCrate) return;
    if (_hooks && _hooks.HOTBAR) {
      var hb = _hooks.HOTBAR;
      for (var s = 0; s < hb.slots.length; s++) {
        if (hb.slots[s] === _activeCrate) hb.slots[s] = null;
      }
      var idx = hb.items.indexOf(_activeCrate);
      if (idx !== -1) hb.items.splice(idx, 1);
      if (hb.targetItem === _activeCrate) hb.targetItem = null;
      if (hb.handGroup) hb.handGroup.visible = false;
      if (hb.ghostGroup) hb.ghostGroup.visible = false;
      hb.preview = false;
      hb.rotDir = 0;
    }
    if (_activeCrate.group && _activeCrate.group.parent) {
      _activeCrate.group.parent.remove(_activeCrate.group);
    }
    _activeCrate = null;
    if (_hooks && _hooks.syncHotbarUI) _hooks.syncHotbarUI();
  }

  function ensureDeliveryRing(scene) {
    if (!scene || typeof THREE === 'undefined') return null;
    if (_delivRing) {
      if (_delivRing.group.parent !== scene) scene.add(_delivRing.group);
      return _delivRing;
    }
    var grp = new THREE.Group();
    grp.visible = false;

    var ringMat = new THREE.MeshBasicMaterial({
      color: 0x22e56b,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var ring = new THREE.Mesh(new THREE.RingGeometry(DELIV_RADIUS - 0.55, DELIV_RADIUS, 48), ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.09;
    grp.add(ring);

    var fillMat = new THREE.MeshBasicMaterial({
      color: 0x22e56b,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var fill = new THREE.Mesh(new THREE.CircleGeometry(DELIV_RADIUS - 0.55, 44), fillMat);
    fill.rotation.x = -Math.PI * 0.5;
    fill.position.y = 0.06;
    grp.add(fill);

    var colMat = new THREE.MeshBasicMaterial({
      color: 0x34f57b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var col = new THREE.Mesh(new THREE.CylinderGeometry(DELIV_RADIUS * 0.35, DELIV_RADIUS * 0.65, 16, 24, 1, true), colMat);
    col.position.y = 8;
    grp.add(col);

    scene.add(grp);
    _delivRing = { group: grp, ringMat: ringMat, fillMat: fillMat, colMat: colMat };
    return _delivRing;
  }

  function ensurePickupHalo(scene) {
    if (!scene || typeof THREE === 'undefined') return null;
    if (_pickupHalo) {
      if (_pickupHalo.group.parent !== scene) scene.add(_pickupHalo.group);
      return _pickupHalo;
    }
    var grp = new THREE.Group();
    grp.visible = false;
    var rMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    var ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.85, 36), rMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.08;
    grp.add(ring);
    scene.add(grp);
    _pickupHalo = { group: grp, rMat: rMat };
    return _pickupHalo;
  }

  function startWeaponMission() {
    if (!_hooks) return;

    if (_state.chatStage === 'cooldown' || (_state.nextOfferAt && Date.now() < _state.nextOfferAt)) {
      var rem = Math.max(0, _state.nextOfferAt - Date.now());
      if (_hooks.showCenterToast) {
        _hooks.showCenterToast('لا توجد شحنات جديدة حالياً (انتظر ' + formatCountdown(rem) + ')', 'info', 2.5);
      }
      return;
    }

    if (_state.missionStage !== 'none' && _activeCrate) {
      close();
      if (_state.missionStage === 'go_pickup') {
        if (_hooks.setMapGps) _hooks.setMapGps(_activeCrate.x, _activeCrate.z, 'Hangar 2');
      } else if (_state.missionStage === 'go_deliver') {
        var sp0 = getDeliverySpot();
        if (_hooks.setMapGps) _hooks.setMapGps(sp0.x, sp0.z, 'Criminal');
      }
      return;
    }

    var scene = _hooks.getScene ? _hooks.getScene() : null;
    var hb = _hooks.HOTBAR;
    if (!scene || !hb) return;

    removeActiveCrate();

    var gx = HANGAR2_POS.x;
    var gz = HANGAR2_POS.z;
    var gy = 1.75;
    var ry = 3.24;
    var sc = 3.3;

    if (_hooks.resolveGroundCratePlacement) {
      var placed = _hooks.resolveGroundCratePlacement(gx, gy, gz, ry, null, {
        customType: 'weapon_crate',
        scale: sc
      });
      gx = placed.x;
      gy = placed.y;
      gz = placed.z;
    }

    var meshGrp = (global.DELTA_WORLD_PROPS && global.DELTA_WORLD_PROPS.createWeaponCrateGroup)
      ? global.DELTA_WORLD_PROPS.createWeaponCrateGroup()
      : new THREE.Group();
    meshGrp.position.set(gx, gy, gz);
    meshGrp.rotation.set(0, ry, 0);
    meshGrp.scale.setScalar(sc);
    scene.add(meshGrp);

    var crate = {
      id: 'weapon_crate_' + Date.now(),
      name: 'صندوق سلاح',
      icon: 'port_crate',
      kind: 'port_crate',
      customType: 'weapon_crate',
      isWeaponCrate: true,
      world: 'city',
      carried: false,
      onVeh: null,
      x: gx,
      y: gy,
      z: gz,
      ry: ry,
      rz: 0,
      scale: sc,
      holdScale: 0.22,
      holdRotY: Math.PI * 0.5,
      cy: 0.54 * sc,
      group: meshGrp,
      phys: {
        state: 'ground',
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: ry, rz: 0,
        wx: 0, wz: 0,
        lx: 0, ly: 0, lz: 0,
        lvx: 0, lvy: 0, lvz: 0,
        vyaw: 0
      }
    };

    hb.items.push(crate);
    _activeCrate = crate;
    _state.missionStage = 'go_pickup';
    saveState();

    var halo = ensurePickupHalo(scene);
    if (halo) {
      halo.group.position.set(gx, gy, gz);
      halo.group.visible = true;
    }

    var ring = ensureDeliveryRing(scene);
    if (ring) ring.group.visible = false;

    close();
    if (_hooks.setMapGps) _hooks.setMapGps(gx, gz, 'Hangar 2');
    if (_hooks.showCenterToast) {
      _hooks.showCenterToast('GPS: Hangar 2', 'pos', 3.0);
    }
  }

  function completeCriminalDelivery() {
    if (!_hooks) return;
    removeActiveCrate();
    if (_delivRing) _delivRing.group.visible = false;
    if (_pickupHalo) _pickupHalo.group.visible = false;
    if (_hooks.clearMapGps) _hooks.clearMapGps(true);

    if (_hooks.addMoney) _hooks.addMoney(REWARD_AMOUNT);
    if (_hooks.playMoneySound) _hooks.playMoneySound();
    if (_hooks.showCenterToast) {
      _hooks.showCenterToast('+$' + REWARD_AMOUNT, 'pos', 3.5);
    }

    pushMsg('anon', 'حسناً، لا تخبر أحداً يا صاح');
    appendTermLog('[SUCCESS] Weapon crate delivered. Payout: $' + REWARD_AMOUNT + ' received.', 'success');
    for (var i = 0; i < _state.messages.length; i++) {
      if (_state.messages[i].from === 'gps') {
        _state.messages[i].expired = true;
      }
    }
    _state.completedCount = (_state.completedCount || 0) + 1;
    _state.missionStage = 'none';
    _state.chatStage = 'cooldown';
    _state.nextOfferAt = Date.now() + REPEAT_DELAY_MS;
    saveState();

    if (_isOpen) renderDesktopUI();
  }

  function triggerOfferMessage(isRepeat) {
    _state.unlocked = true;
    _state.isRepeat = !!isRepeat;
    _state.nextOfferAt = 0;
    _state.missionStage = 'none';

    if (isRepeat) {
      pushMsg('anon', 'مرحبا مجدداً، وصلتني شحنة جديدة في الميناء في الهنجر الثاني مقابل 5000 دولار، هل تريد العمل معي؟');
      _state.chatStage = 'step2';
    } else {
      _state.messages = [];
      pushMsg('anon', 'مرحبا، عندي لك عرض بخصوص وظيفتك داخل الميناء');
      _state.chatStage = 'step1';
    }
    _state.unread = (_state.unread || 0) + 1;
    saveState();

    appendTermLog('[COMM] Inbound encrypted radio message received from: مجهول', 'warn');

    if (_hooks && _hooks.showCenterToast) {
      _hooks.showCenterToast('وصلتك رسالة جديدة على اللابتوب من: مجهول', 'pos', 3.6);
    }
    if (_isOpen) renderDesktopUI();
  }

  function onPortDeliveryComplete(usedC10) {
    _hack.portCount = (_hack.portCount || 0) + 1;
    saveHackState();
    checkHackUnlockSilently();

    if (!_hooks) return;
    var ownsC10 = _hooks.isVehicleOwned ? _hooks.isVehicleOwned('chevrolet_c10_1984') : !!usedC10;
    if (!ownsC10) return;

    if (!_state.unlocked && _state.chatStage === 'locked') {
      triggerOfferMessage(false);
    }
  }

  function step(dt) {
    if (!_hooks) return;

    if (_state.chatStage === 'cooldown' && _state.nextOfferAt && Date.now() >= _state.nextOfferAt) {
      triggerOfferMessage(true);
    }

    var tSec = performance.now() * 0.001;
    var pulse = 0.5 + 0.5 * Math.sin(tSec * 4.2);

    if (_state.missionStage === 'go_pickup' && _activeCrate) {
      if (_pickupHalo) {
        if (!_activeCrate.carried && _activeCrate.phys && _activeCrate.phys.state === 'ground') {
          _pickupHalo.group.position.set(_activeCrate.x, _activeCrate.y, _activeCrate.z);
          _pickupHalo.group.visible = true;
          _pickupHalo.rMat.opacity = 0.55 + 0.4 * pulse;
        } else {
          _pickupHalo.group.visible = false;
        }
      }
      if (_activeCrate.phys && _activeCrate.phys.state === 'bed' && !_activeCrate.carried) {
        _state.missionStage = 'go_deliver';
        saveState();
        if (_pickupHalo) _pickupHalo.group.visible = false;

        var scene = _hooks.getScene ? _hooks.getScene() : null;
        var sp = getDeliverySpot();
        var ring = ensureDeliveryRing(scene);
        if (ring) {
          ring.group.position.set(sp.x, sp.y, sp.z);
          ring.group.visible = true;
        }
        if (_hooks.setMapGps) _hooks.setMapGps(sp.x, sp.z, 'Criminal');
        if (_hooks.showCenterToast) {
          _hooks.showCenterToast('GPS: Criminal', 'pos', 3.0);
        }
      }
    }

    if (_state.missionStage === 'go_deliver' && _activeCrate) {
      var sp2 = getDeliverySpot();
      var scene2 = _hooks.getScene ? _hooks.getScene() : null;
      var ring2 = ensureDeliveryRing(scene2);
      if (ring2) {
        ring2.group.position.set(sp2.x, sp2.y, sp2.z);
        ring2.group.visible = true;
        ring2.ringMat.opacity = 0.72 + 0.28 * pulse;
        ring2.fillMat.opacity = 0.16 + 0.14 * pulse;
        ring2.colMat.opacity = 0.12 + 0.12 * pulse;
      }

      var pl = _hooks.getPlayer ? _hooks.getPlayer() : null;
      var hb = _hooks.HOTBAR;
      if (pl && pl.onFoot && !pl.inApt && hb) {
        var dRing = Math.hypot(pl.x - sp2.x, pl.z - sp2.z);
        var dCrim = Math.hypot(pl.x - sp2.cx, pl.z - sp2.cz);
        if (dRing <= DELIV_RADIUS + 0.4 || dCrim <= 5.8) {
          var held = hb.slots[hb.active];
          if (held === _activeCrate) {
            completeCriminalDelivery();
          } else if (hb.slots.indexOf(_activeCrate) !== -1) {
            if (_hooks.showCenterToast) _hooks.showCenterToast('امسك صندوق السلاح بيدك للتسليم', 'info', 1.2);
          } else {
            if (_hooks.showCenterToast) _hooks.showCenterToast('احمل صندوق السلاح بيدك وقف على الدائرة الخضراء', 'info', 1.2);
          }
        }
      }
    } else if (_delivRing && _delivRing.group.visible) {
      _delivRing.group.visible = false;
    }
  }

  function open() {
    buildModal();
    if (_hooks && _hooks.closeActionModals) _hooks.closeActionModals(false);
    if (_hooks && _hooks.clearMoveInputs) _hooks.clearMoveInputs();
    _isOpen = true;
    var modal = document.getElementById('winLaptopModal');
    if (modal) modal.classList.add('open');

    if ((_state.unread || 0) > 0) {
      _activeThread = 'anon';
      _openApps.messages = true;
      _topApp = 'messages';
    } else if ((_hack.unread || 0) > 0) {
      // Let player open Messages from desktop with the unread badge visible
      _activeThread = 'hack';
      _openApps.messages = false;
      _openApps.terminal = false;
    } else {
      _openApps.terminal = true;
      _topApp = 'terminal';
      armHackIdleTimer();
    }

    renderDesktopUI();

    if (_clockTimer) clearInterval(_clockTimer);
    _clockTimer = setInterval(function () {
      var timeEl = document.getElementById('w11Time');
      var dateEl = document.getElementById('w11Date');
      if (timeEl) timeEl.textContent = nowTimeStr();
      if (dateEl) dateEl.textContent = nowDateStr();
    }, 1000);
  }

  function close() {
    _isOpen = false;
    clearHackIdleTimer();
    claimPendingHackPayout();
    var modal = document.getElementById('winLaptopModal');
    if (modal) modal.classList.remove('open');
    _startMenuOpen = false;
    if (_clockTimer) {
      clearInterval(_clockTimer);
      _clockTimer = null;
    }
  }

  function init(hooks) {
    _hooks = hooks || {};
    buildModal();
    buildBookModal();
  }

  global.DELTA_CRIMINAL = {
    init: init,
    open: open,
    close: close,
    isOpen: function () { return _isOpen; },
    isBookOpen: function () { return _isBookOpen; },
    canOpenBook: function () { return !!(_hack.unlocked && _hack.punishedIntroDone); },
    openBookModal: openBookModal,
    closeBookModal: closeBookModal,
    onBookPickedUp: onBookPickedUp,
    onMcdDeliveryComplete: onMcdDeliveryComplete,
    onPortDeliveryComplete: onPortDeliveryComplete,
    step: step,
    removeActiveCrate: removeActiveCrate,
    getActiveCrate: function () { return _activeCrate; },
    getState: function () { return _state; },
    getHackState: function () { return _hack; }
  };

  if (global.__DELTA_CRIMINAL_HOOKS) {
    init(global.__DELTA_CRIMINAL_HOOKS);
  }
})(window);
