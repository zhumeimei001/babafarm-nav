/* ============================================================
   芭芭农场 · 入口导航页（多板块 + 子界面版）
   纯本地模式：配置、账号与访问统计均保存在当前浏览器的 localStorage，
   不依赖任何云服务或数据库，打开即可使用。
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'guoguo-nav-config-v3';
  var TOKEN_KEY = 'ggsl-auth-token';
  var ADMIN_ROUTE = '#/admin';
  var LEGACY_KEYS = ['guoguo-nav-config-v2', 'guoguo-nav-config-v1'];
  var DEFAULT_BG = 'assets/background.jpg';
  var APP_VERSION = '20261229-1900';

  /* ---------- 纯本地存储层（无云服务、无数据库、无网络鉴权） ----------
     所有配置 / 账号 / 访问统计均保存在当前浏览器 localStorage。
     默认管理员：ggsl0205 / 123123、admin / 123123（可在后台账号管理里改密码）。
     rpc() 保持与原有调用点一致的 Promise 接口，便于前台与后台复用同一套逻辑。 */
  var LOCAL_ACC_KEY = 'ggsl_local_accounts_v1';
  var LOCAL_VISIT_KEY = 'ggsl_local_visits_v1';

  function localNow() { return new Date().toISOString(); }
  function defaultLocalAccounts() {
    var t = localNow();
    return [
      { nickname: 'ggsl0205', password: '123123', role: 'admin', status: 'active', displayName: '主管理员', createdAt: t, lastLoginAt: '' },
      { nickname: 'admin', password: '123123', role: 'admin', status: 'active', displayName: '管理员', createdAt: t, lastLoginAt: '' }
    ];
  }
  function readLocalAccounts() {
    try {
      var raw = localStorage.getItem(LOCAL_ACC_KEY);
      if (raw) { var a = JSON.parse(raw); if (Array.isArray(a) && a.length) return a; }
    } catch (e) {}
    var def = defaultLocalAccounts();
    try { localStorage.setItem(LOCAL_ACC_KEY, JSON.stringify(def)); } catch (e) {}
    return def;
  }
  function writeLocalAccounts(list) {
    try { localStorage.setItem(LOCAL_ACC_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function makeLocalToken(acc) {
    try { return 'local:' + btoa(unescape(encodeURIComponent(acc.nickname + ':' + acc.password))); }
    catch (e) { return 'local:' + acc.nickname; }
  }
  function parseLocalToken(token) {
    if (typeof token !== 'string' || token.indexOf('local:') !== 0) return null;
    try {
      var s = decodeURIComponent(escape(atob(token.slice(6))));
      var i = s.indexOf(':');
      return { nickname: s.slice(0, i), password: s.slice(i + 1) };
    } catch (e) { return null; }
  }
  function authLocalAccount(token, adminOnly) {
    var p = parseLocalToken(token);
    if (!p) return null;
    var list = readLocalAccounts();
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.nickname === p.nickname && a.password === p.password && a.status !== 'disabled') {
        if (adminOnly && a.role !== 'admin') return null;
        return a;
      }
    }
    return null;
  }
  function localAccountView(a) {
    return {
      nickname: a.nickname, password: a.password || '', role: a.role, status: a.status || 'active',
      displayName: a.displayName || '', createdAt: a.createdAt || '', lastLoginAt: a.lastLoginAt || ''
    };
  }
  function localAccountStats(list) {
    return {
      total: list.length,
      admin: list.filter(function (a) { return a.role === 'admin'; }).length,
      sub: list.filter(function (a) { return a.role !== 'admin'; }).length,
      active: list.filter(function (a) { return a.status !== 'disabled'; }).length,
      disabled: list.filter(function (a) { return a.status === 'disabled'; }).length,
      lastRegisteredAt: ''
    };
  }
  function localReadConfig() {
    return loadLocalCache() || (window.LOCAL_CONFIG ? clone(window.LOCAL_CONFIG) : defaultConfig());
  }
  function localWriteConfig(cfg) {
    var c = cfg || state.config;
    persistConfig(c);
    state.config = clone(c);
    state.draft = clone(c);
  }
  function ensureCloudConfigOnce() { return Promise.resolve(); }
  function rpc(fn, args) {
    args = args || {};
    return Promise.resolve().then(function () {
      switch (fn) {
        case 'api_ensure_config':
          return { data: { ok: true } };
        case 'api_get_config': {
          if (args.p_token && !authLocalAccount(args.p_token, false)) {
            return { error: { message: '登录已失效，请重新登录' } };
          }
          return { data: { ok: true, config: localReadConfig() } };
        }
        case 'api_save_config': {
          if (!authLocalAccount(args.p_token, true)) return { error: { message: '只有管理员可以保存配置' } };
          localWriteConfig(args.p_cfg);
          return { data: { ok: true } };
        }
        case 'api_login': {
          var list = readLocalAccounts();
          for (var i = 0; i < list.length; i++) {
            var x = list[i];
            if (x.nickname === args.p_nickname && x.password === args.p_password) {
              if (x.status === 'disabled') return { data: { ok: false, error: '该账号已禁用' } };
              x.lastLoginAt = localNow();
              writeLocalAccounts(list);
              return { data: { ok: true, token: makeLocalToken(x), role: x.role, nickname: x.nickname, displayName: x.displayName || '' } };
            }
          }
          return { data: { ok: false, error: '账号或密码错误' } };
        }
        case 'api_me': {
          var me = authLocalAccount(args.p_token, false);
          if (!me) return { data: { ok: false, error: '登录已失效' } };
          return { data: { ok: true, role: me.role, nickname: me.nickname, displayName: me.displayName || '' } };
        }
        case 'api_logout':
          return { data: { ok: true } };
        case 'api_list_accounts': {
          if (!authLocalAccount(args.p_token, true)) return { data: { ok: false, error: '无权查看账号列表' } };
          var all = readLocalAccounts().map(localAccountView);
          return { data: { ok: true, accounts: all, stats: localAccountStats(all) } };
        }
        case 'api_set_account': {
          if (!authLocalAccount(args.p_token, true)) return { data: { ok: false, error: '无权操作' } };
          if (args.p_target_nickname === 'ggsl0205') return { data: { ok: false, error: '主管理员受保护' } };
          var arr = readLocalAccounts();
          for (var j = 0; j < arr.length; j++) {
            if (arr[j].nickname === args.p_target_nickname) {
              if (args.p_role) arr[j].role = args.p_role;
              if (args.p_status) arr[j].status = args.p_status;
              writeLocalAccounts(arr);
              return { data: { ok: true } };
            }
          }
          return { data: { ok: false, error: '账号不存在' } };
        }
        case 'api_reset_password': {
          if (!authLocalAccount(args.p_token, true)) return { data: { ok: false, error: '无权操作' } };
          var arr2 = readLocalAccounts();
          for (var k = 0; k < arr2.length; k++) {
            if (arr2[k].nickname === args.p_target_nickname) {
              arr2[k].password = String(args.p_new || '');
              writeLocalAccounts(arr2);
              return { data: { ok: true, password: arr2[k].password } };
            }
          }
          return { data: { ok: false, error: '账号不存在' } };
        }
        case 'api_change_password': {
          var cur = authLocalAccount(args.p_token, false);
          if (!cur || cur.password !== args.p_old) return { data: { ok: false, error: '原密码不正确' } };
          var arr3 = readLocalAccounts();
          for (var m = 0; m < arr3.length; m++) {
            if (arr3[m].nickname === cur.nickname) { arr3[m].password = String(args.p_new || ''); writeLocalAccounts(arr3); break; }
          }
          return { data: { ok: true } };
        }
        case 'api_record_visit': {
          try {
            var day = localNow().slice(0, 10);
            var v = JSON.parse(localStorage.getItem(LOCAL_VISIT_KEY) || '{}');
            v[day] = (Number(v[day]) || 0) + 1;
            localStorage.setItem(LOCAL_VISIT_KEY, JSON.stringify(v));
          } catch (e) {}
          return { data: { ok: true } };
        }
        case 'api_get_visit_stats': {
          if (!authLocalAccount(args.p_token, true)) return { data: { ok: false, error: '无权查看统计' } };
          var days = parseInt(args.p_days || '30', 10) || 30;
          var vs = {};
          try { vs = JSON.parse(localStorage.getItem(LOCAL_VISIT_KEY) || '{}'); } catch (e) {}
          var rows = [];
          for (var d = days - 1; d >= 0; d--) {
            var dt = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
            rows.push({ date: dt, count: Number(vs[dt]) || 0 });
          }
          var total = 0;
          Object.keys(vs).forEach(function (key) { total += Number(vs[key]) || 0; });
          return { data: { ok: true, today: rows.length ? rows[rows.length - 1].count : 0,
                           yesterday: rows.length > 1 ? rows[rows.length - 2].count : 0,
                           total: total, days: rows } };
        }
        case 'api_resolve_taobao_share':
          return { data: { ok: false, error: '本地模式不支持云端淘口令解析，请直接粘贴淘宝分享链接' } };
        default:
          return { data: { ok: true } };
      }
    });
  }

  /* ---------- 主题预设 ---------- */
  var THEMES = [
    { id: 'forest',  name: '芭芭农场', primary: '#4caf50', bg: 'assets/background.jpg', tint: 'rgba(255,255,255,.25)', card: 'rgba(255,255,255,.93)', text: '#2e4a35' },
    { id: 'sunrise', name: '暖阳橙',   primary: '#f57c00', tint: 'rgba(255,244,228,.32)', card: 'rgba(255,251,244,.94)', text: '#4e342e' },
    { id: 'ocean',   name: '清爽蓝',   primary: '#1e88e5', tint: 'rgba(228,244,255,.30)', card: 'rgba(244,251,255,.94)', text: '#1a3a52' },
    { id: 'sakura',  name: '樱花粉',   primary: '#ec407a', tint: 'rgba(255,238,244,.32)', card: 'rgba(255,248,251,.94)', text: '#5d3544' },
    { id: 'night',   name: '夜幕紫',   primary: '#7e57c2', tint: 'rgba(18,14,32,.48)',  card: 'rgba(42,35,58,.90)',  text: '#f2eaff' },
    { id: 'fresh',   name: '极简白',   primary: '#26a69a', tint: 'rgba(255,255,255,.46)', card: 'rgba(255,255,255,.95)', text: '#264b48' }
  ];

  var EMOJIS = [
    /* 芭芭农场 */
    '🌱','🌾','🌻','🪴','🌷','🌹','🍀','🌿','🌵','🌲','🌳','🍁',
    '🐣','🐔','🐤','🐥','🥚','🍯','🐝','🦋','🐞','🐛','🐌','🐜',
    '🥕','🌽','🍅','🍆','🥬','🥒','🫑','🧄','🧅','🥔','🍠','🎃',
    '🍊','🍎','🍓','🍇','🍉','🍑','🥭','🍍','🫐','🍒','🍈','🥝',
    '🐑','🐄','🐐','🐰','🦆','🐟','🦐','🦀','🧺','🚜','⛏️','🧑‍🌾',
    /* 淘宝 / 购物 */
    '🛒','🛍️','🏪','🏬','🏷️','📦','🚚','💎','👑','🧧','🎁','🎉',
    '🀄','💰','🪙','💴','💵','🔥','⭐','💯','🆓','🎈','🏆','🎰',
    /* 通用 */
    '☀️','📋','⚡','🐱','📅','✅','📖','🆕','🍽️','🧴','🗂️','🎯','💬','❤️','📱','📢','✨','☎️','📍','🏠','📅','🔔','📈','🎵','🎬','☕','🍔'
  ];

  /* ---------- 图标库 ----------
     数据结构：config.iconLibrary = {
       groups: [
         { id, name, builtin:bool, icons: [ { id, src, label } ] }
       ]
     }
     - src 为 emoji 字符 / 图片 URL / data:image / assets 路径
     - label 为可编辑展示文案，管理员可修改并保存到本机
     - 内置分组：旧图标（收编原有 EMOJIS）、果果图标（导入的 69 个 PNG）、我的上传（用户上传）
  */
  var ICONLIB_VERSION = 1;
  var GUGUO_ICON_COUNT = 69;

  function makeIconId() { return 'ic_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function defaultIconLibrary() {
    var oldIcons = EMOJIS.map(function (e) {
      return { id: makeIconId(), src: e, label: e };
    });
    var guoguoIcons = [];
    for (var i = 1; i <= 47; i++) {
      var n = ('0' + i).slice(-2);
      guoguoIcons.push({ id: makeIconId(), src: 'assets/icons/gg-' + n + '.png', label: '果果 ' + i });
    }
    for (var j = 1; j <= 22; j++) {
      var m = ('0' + j).slice(-2);
      guoguoIcons.push({ id: makeIconId(), src: 'assets/icons/gg1-' + m + '.png', label: '果果1 ' + j });
    }
    return {
      version: ICONLIB_VERSION,
      groups: [
        { id: 'grp_old', name: '旧图标', builtin: true, icons: oldIcons },
        { id: 'grp_guoguo', name: '果果图标', builtin: true, icons: guoguoIcons },
        { id: 'grp_upload', name: '我的上传', builtin: true, icons: [] }
      ]
    };
  }

  function normalizeIconLibrary(lib) {
    var base = defaultIconLibrary();
    if (!lib || !Array.isArray(lib.groups) || !lib.groups.length) return base;
    var out = { version: ICONLIB_VERSION, groups: [] };
    lib.groups.forEach(function (g, gi) {
      var icons = Array.isArray(g.icons) ? g.icons.map(function (it) {
        return {
          id: it.id || makeIconId(),
          src: String(it.src || ''),
          label: String(it.label != null ? it.label : (it.src || '未命名'))
        };
      }).filter(function (it) { return it.src; }) : [];
      out.groups.push({
        id: g.id || ('grp_' + gi),
        name: String(g.name || ('分组 ' + (gi + 1))),
        builtin: g.builtin === true,
        icons: icons
      });
    });
    // 确保内置分组始终存在（升级兼容）：旧图标 / 果果图标 / 我的上传
    ['grp_old', 'grp_guoguo', 'grp_upload'].forEach(function (bid) {
      var found = false;
      for (var i = 0; i < out.groups.length; i++) if (out.groups[i].id === bid) { found = true; break; }
      if (!found) {
        for (var k = 0; k < base.groups.length; k++) {
          if (base.groups[k].id === bid) { out.groups.push(clone(base.groups[k])); break; }
        }
      }
    });
    return out;
  }

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  /* ---------- 默认配置 ---------- */
  function mkEntry(name, icon, desc, url, children) {
    return {
      id: uid(), name: name, icon: icon, desc: desc || '',
      url: url || 'taobao://',
      enabled: true,
      action: children ? 'sub' : 'link',
      textColor: '', bold: false, borderColor: '',
      children: children || []
    };
  }
  function mkChild(name, icon, desc, url) {
    return { id: uid(), name: name, icon: icon, desc: desc || '', url: url || 'taobao://', enabled: true, borderColor: '' };
  }

  function defaultConfig() {
    var subA = [
      mkChild('农场兑换入口', '🌽', '粘贴分享链接 · 点淘下单', 'taobao://'),
      mkChild('阳光兑换入口', '☀️', '粘贴分享链接 · 点淘下单', 'taobao://'),
      mkChild('兑换商品列表', '📋', '浏览全部兑换商品', 'taobao://'),
      mkChild('兑换规则', '📖', '查看最新规则', 'https://www.taobao.com')
    ];
    var subB = [
      mkChild('资格兑换', '✅', '检查我的兑换资格', 'taobao://'),
      mkChild('阳光兑换', '☀️', '阳光值兑换入口', 'taobao://'),
      mkChild('使用教程', '📖', '新手必看', 'https://www.taobao.com')
    ];
    return {
      version: 3,
      shopName: '芭芭农场',
      shopSubtitle: '新鲜水果 · 每日直达',
      logo: '',
      footerText: '用心挑选每一份新鲜',
      defaultColumns: 3,
      sections: [
        {
          id: uid(), name: '精选入口', icon: '⭐', columns: 0, enabled: true,
          entries: [
            mkEntry('农场兑换过点淘', '🌽', '粘贴分享链接 · 点淘下单', '', subA),
            mkEntry('阳光兑换过点淘', '☀️', '粘贴分享链接 · 点淘下单', '', subB),
            mkEntry('兑换页面', '📋', '浏览全部兑换商品', 'taobao://'),
            mkEntry('点淘激活', '⚡', '', 'taobao://'),
            mkEntry('爱淘宝', '🛒', '', 'taobao://'),
            mkEntry('福利购', '🎁', '', 'taobao://'),
            mkEntry('猫超购', '🐱', '', 'taobao://'),
            mkEntry('省钱购', '💰', '', 'taobao://'),
            mkEntry('签到7天0.6', '📅', '', 'taobao://'),
            mkEntry('秒杀红包①', '🧧', '', 'taobao://'),
            mkEntry('秒杀红包②', '🧧', '', 'taobao://'),
            mkEntry('淘特红包', '🧧', '', 'taobao://'),
            mkEntry('天猫1元红包', '💴', '', 'taobao://'),
            mkEntry('点淘1元', '🪙', '', 'taobao://'),
            mkEntry('超级红包', '🧧', '', 'taobao://'),
            mkEntry('超级金币', '🪙', '', 'taobao://')
          ]
        },
        {
          id: uid(), name: '兑换专区', icon: '🎁', columns: 0, enabled: true,
          entries: [
            mkEntry('肥料明细', '🌱', '', 'taobao://'),
            mkEntry('资格兑换', '✅', '', 'taobao://'),
            mkEntry('使用教程', '📖', '', 'https://www.taobao.com'),
            mkEntry('全部商品', '📦', '', 'taobao://'),
            mkEntry('本周上新', '🆕', '', 'taobao://'),
            mkEntry('餐具专区', '🍽️', '', 'taobao://'),
            mkEntry('水果零食', '🍎', '', 'taobao://'),
            mkEntry('家清百货', '🧴', '', 'taobao://'),
            mkEntry('其他专区', '🗂️', '', 'taobao://'),
            mkEntry('20-30档专区', '🎯', '', 'taobao://')
          ]
        }
      ],
      background: { type: 'image', image: DEFAULT_BG, color: '#7fc8a9', overlay: 25, blur: 0 },
      theme: 'forest',
      primary: '#4caf50',
      radius: 20,
      announcement: '',
      announcements: [],
      announcementColor: '#b45309',
      announcementUrl: '',
      announcementBorderColor: '',
      boardOrder: [],
      commandBoard: { name: '口令解析', icon: '📋', columns: 0, enabled: true },
      commandLinks: [
        { id: 'cmd-1', name: '秒杀5.7万', icon: '🔥', desc: '', urlTemplate: '{url}', enabled: true, borderColor: '' },
        { id: 'cmd-2', name: '秒杀5.1万', icon: '⚡', desc: '', urlTemplate: '{url}', enabled: true, borderColor: '' },
        { id: 'cmd-3', name: '元宝', icon: '🪙', desc: '', urlTemplate: '{url}', enabled: true, borderColor: '' },
        { id: 'cmd-4', name: '百补5.7万', icon: '🎁', desc: '', urlTemplate: '{url}', enabled: true, borderColor: '' }
      ],
      iconLibrary: defaultIconLibrary()
    };
  }

  /* ---------- 旧配置迁移 ---------- */
  function normalizeEntry(e) {
    return {
      id: e.id || uid(), name: String(e.name || '未命名'), icon: String(e.icon || '🍀'),
      desc: String(e.desc || ''), url: String(e.url || ''),
      enabled: e.enabled !== false,
      action: e.action === 'sub' ? 'sub' : 'link',
      textColor: String(e.textColor || ''),
      bold: e.bold === true,
      borderColor: /^#[0-9a-f]{6}$/i.test(e.borderColor || '') ? e.borderColor : '',
      children: Array.isArray(e.children) ? e.children.map(normalizeChild) : []
    };
  }
  function normalizeCommandBoard(b) {
    return {
      name: String((b && b.name) || '口令解析'),
      icon: String((b && b.icon) || '📋'),
      columns: [0, 3, 4, 5].indexOf(Number(b && b.columns || 0)) >= 0 ? Number(b.columns || 0) : 0,
      enabled: !b || b.enabled !== false
    };
  }
  function normalizeCommandLink(x) {
    return {
      id: String(x.id || uid()),
      name: String(x.name || ''),
      icon: String(x.icon || '🔗'),
      desc: String(x.desc || ''),
      urlTemplate: String(x.urlTemplate || '{url}'),
      enabled: x.enabled !== false,
      borderColor: /^#[0-9a-f]{6}$/i.test(x.borderColor || '') ? x.borderColor : ''
    };
  }
  function normalizeCommandLinks(list) {
    return Array.isArray(list) ? list.map(normalizeCommandLink) : [];
  }
  /* 置顶公告：支持多条，每条独立文字/颜色/跳转链接/外框色/启用状态 */
  function normalizeAnnouncement(a) {
    a = a || {};
    return {
      id: String(a.id || uid()),
      text: String(a.text != null ? a.text : ''),
      color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color : '#b45309',
      url: String(a.url || ''),
      borderColor: /^#[0-9a-f]{6}$/i.test(a.borderColor || '') ? a.borderColor : '',
      enabled: a.enabled !== false
    };
  }
  function normalizeAnnouncements(list, legacy) {
    if (Array.isArray(list)) return list.map(normalizeAnnouncement);
    // 旧版单条公告自动迁移为数组第一项，保证升级后视觉不变
    var text = String((legacy && legacy.announcement) || '').trim();
    if (!text) return [];
    return [normalizeAnnouncement({
      id: 'ann-1', text: text,
      color: legacy.announcementColor, url: legacy.announcementUrl,
      borderColor: legacy.announcementBorderColor, enabled: true
    })];
  }
  function mkAnnouncement() {
    return { id: uid(), text: '', color: '#b45309', url: '', borderColor: '', enabled: true };
  }
  var COLLAPSE_KEY = 'ggsl-collapsed-sections';
  function readCollapsedSections() {
    try { var v = JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; }
    catch (e) { return {}; }
  }
  function writeCollapsedSections(m) {
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(m || {})); } catch (e) {}
  }
  function normalizeChild(c) {
    return {
      id: c.id || uid(), name: String(c.name || '未命名'), icon: String(c.icon || '🍀'),
      desc: String(c.desc || ''), url: String(c.url || ''),
      enabled: c.enabled !== false,
      borderColor: /^#[0-9a-f]{6}$/i.test(c.borderColor || '') ? c.borderColor : ''
    };
  }
  /* 统一板块顺序：普通板块 id 与内置板块 '__command__'（口令板块）混排，
     后台 ▲▼ / 拖拽与前台展示共用同一份顺序。
     老配置缺内置 key 时把口令板块补到最前；已有顺序（含用户自定义）原样保留。 */
  function normalizeBoardOrder(cfg) {
    var sections = (cfg && Array.isArray(cfg.sections)) ? cfg.sections : [];
    var ids = sections.map(function (s) { return s.id; });
    var raw = (cfg && Array.isArray(cfg.boardOrder)) ? cfg.boardOrder : [];
    var order = [];
    raw.forEach(function (k) {
      if ((k === '__command__' || ids.indexOf(k) >= 0) && order.indexOf(k) < 0) order.push(k);
    });
    sections.forEach(function (x) { if (order.indexOf(x.id) < 0) order.push(x.id); });
    if (order.indexOf('__command__') < 0) order.unshift('__command__');
    return order;
  }
  function migrate(obj) {
    if (!obj) return defaultConfig();
    var base = defaultConfig();
    var cfg = {
      version: 3,
      shopName: obj.shopName != null ? obj.shopName : base.shopName,
      shopSubtitle: obj.shopSubtitle != null ? obj.shopSubtitle : base.shopSubtitle,
      logo: obj.logo || '',
      footerText: obj.footerText != null ? obj.footerText : base.footerText,
      defaultColumns: [3, 4, 5].indexOf(Number(obj.defaultColumns)) >= 0 ? Number(obj.defaultColumns) : 3,
      background: Object.assign({}, base.background, obj.background || {}),
      theme: obj.theme || base.theme,
      primary: obj.primary || base.primary,
      radius: obj.radius != null ? obj.radius : base.radius,
      announcement: String(obj.announcement != null ? obj.announcement : base.announcement),
      announcementColor: /^#[0-9a-f]{6}$/i.test(obj.announcementColor || '') ? obj.announcementColor : base.announcementColor,
      announcementUrl: String(obj.announcementUrl || ''),
      announcementBorderColor: /^#[0-9a-f]{6}$/i.test(obj.announcementBorderColor || '') ? obj.announcementBorderColor : '',
      announcements: normalizeAnnouncements(obj.announcements, obj),
      commandBoard: normalizeCommandBoard(obj.commandBoard != null ? obj.commandBoard : base.commandBoard),
      commandLinks: normalizeCommandLinks(obj.commandLinks != null ? obj.commandLinks : base.commandLinks),
      iconLibrary: normalizeIconLibrary(obj.iconLibrary || base.iconLibrary),
      sections: []
    };
    if (Array.isArray(obj.sections) && obj.sections.length) {
      cfg.sections = obj.sections.map(function (s) {
        return {
          id: s.id || uid(), name: String(s.name || '未命名板块'), icon: String(s.icon || '⭐'),
          columns: [0, 3, 4, 5].indexOf(Number(s.columns || 0)) >= 0 ? Number(s.columns || 0) : 0,
          enabled: s.enabled !== false,
          entries: Array.isArray(s.entries) ? s.entries.map(normalizeEntry) : []
        };
      });
    } else if (Array.isArray(obj.entries)) {
      // v1/v2：单列表迁移为一个板块
      cfg.sections = [{
        id: uid(), name: '快捷入口', icon: '⭐', columns: 0, enabled: true,
        entries: obj.entries.map(normalizeEntry)
      }];
    } else {
      cfg.sections = base.sections;
    }
    cfg.boardOrder = normalizeBoardOrder({ sections: cfg.sections, boardOrder: obj.boardOrder });
    return cfg;
  }

  /* ---------- 状态 ---------- */
  var state = {
    config: null, draft: null,
    auth: { token: '', role: '', nickname: '', displayName: '' },
    view: 'home',
    currentEntryId: null,
    editingSectionIndex: -1,
    editingCommandIndex: -1, // 正在编辑的口令入口索引
    editingEntry: null,   // {si, ei, direct}
    editingChild: null,   // {ei, ci}
    tempEntry: null,      // 正在编辑的入口（含 children 草稿）
    entryAction: 'link',
    dragBoardIndex: -1,
    dragCommandIndex: -1,
    collapsedBoards: {},          // 后台板块行折叠（会话内保持）
    collapsedSections: readCollapsedSections(), // 前台板块折叠（本地记忆）
    toastTimer: null,
    iconPickerTab: {},    // boxId -> 当前分组 id（选择器）
    iconPickerQuery: {},  // boxId -> 搜索词
    iconLibGroupId: 'grp_guoguo', // 管理面板当前分组
    autoSyncBaseline: '',          // 上次已保存到本机的草稿指纹
    autoSyncTimer: null,
    autoSyncDebounce: null,
    autoSyncBusy: false,
    autoSyncLastFailAt: 0
  };

  /* ---------- 工具 ---------- */
  function shade(hex, amt) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex;
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    r = Math.max(0, Math.min(255, r + amt)); g = Math.max(0, Math.min(255, g + amt)); b = Math.max(0, Math.min(255, b + amt));
    return '#' + [r, g, b].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }
  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
  function hexToRgba(color, alpha) {
    if (/^#[0-9a-f]{6}$/i.test(color || '')) {
      return 'rgba(' + parseInt(color.slice(1, 3), 16) + ',' + parseInt(color.slice(3, 5), 16) + ',' + parseInt(color.slice(5, 7), 16) + ',' + alpha + ')';
    }
    var m = (color || '').match(/rgba?\(([^)]+)\)/);
    if (m) { var p = m[1].split(','); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + alpha + ')'; }
    return 'rgba(255,255,255,' + alpha + ')';
  }
  /* 入口/公告外框高亮：统一设置边框与外发光，留空则恢复默认样式 */
  function applyCardBorder(node, color) {
    if (/^#[0-9a-f]{6}$/i.test(color || '')) {
      node.style.borderColor = color;
      node.style.borderWidth = '3px';
      node.style.boxShadow = '0 0 0 1px ' + color + ', 0 0 14px ' + hexToRgba(color, .55) + ', var(--shadow-card)';
    } else {
      node.style.borderColor = '';
      node.style.borderWidth = '';
      node.style.boxShadow = '';
    }
  }
  function isImageIcon(icon) { return /^(https?:\/\/|data:image\/|assets\/|\.\/|\/)/i.test(icon || ''); }
  function iconNode(icon, className) {
    var wrap = el('span', className || 'entry-icon');
    if (isImageIcon(icon)) { var img = el('img'); img.src = icon; img.alt = ''; wrap.appendChild(img); }
    else wrap.textContent = icon || '🍀';
    return wrap;
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  /* 顶部加载失败提示条（带重试），配置读取失败时不至于白屏或卡在旧缓存 */
  function showLoadBanner(msg, onRetry) {
    var b = $('loadBanner');
    if (!b) { toast(msg); return; }
    $('loadBannerText').textContent = msg;
    $('loadBannerRetry').onclick = function () {
      b.hidden = true;
      if (typeof onRetry === 'function') onRetry();
    };
    $('loadBannerClose').onclick = function () { b.hidden = true; };
    b.hidden = false;
  }
  function hideLoadBanner() {
    var b = $('loadBanner');
    if (b) b.hidden = true;
  }
  var BORDER_SWATCHES = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
  function bindColorSwatches(boxId, colorInputId, enableId) {
    var box = $(boxId); if (!box) return;
    box.innerHTML = '';
    BORDER_SWATCHES.forEach(function (c) {
      var b = el('button', 'color-swatch', '');
      b.type = 'button'; b.style.background = c; b.title = '外框颜色 ' + c;
      b.addEventListener('click', function () {
        $(colorInputId).value = c;
        if (enableId) { $(enableId).checked = true; $(enableId).dispatchEvent(new Event('change')); }
      });
      box.appendChild(b);
    });
  }

  function setSeg(id, value) {
    var btns = $(id).querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].dataset.value === String(value));
  }

  /* ---------- 应用配置到界面 ---------- */


  function applyConfig(cfg) {
    var theme = themeById(cfg.theme);
    var root = document.documentElement;
    root.style.setProperty('--primary', cfg.primary);
    root.style.setProperty('--primary-dark', shade(cfg.primary, -34));
    root.style.setProperty('--primary-light', shade(cfg.primary, 62));
    root.style.setProperty('--card-bg', theme.card);
    root.style.setProperty('--text-main', theme.text);
    root.style.setProperty('--card-radius', (cfg.radius || 20) + 'px');

    var bg = cfg.background || {};
    var media = $('bgMedia'), tint = $('bgTint');
    if (bg.type === 'color') {
      media.classList.add('is-color');
      $('bgLayer').style.setProperty('--bg-color', bg.color || '#7fc8a9');
    } else {
      media.classList.remove('is-color');
      var src = bg.image || DEFAULT_BG;
      media.style.setProperty('--bg-image', 'url("' + String(src).replace(/"/g, '%22').replace(/\n/g, '') + '")');
    }
    media.style.setProperty('--bg-blur', (bg.blur || 0) + 'px');
    tint.style.setProperty('--bg-tint', hexToRgba(theme.tint, (bg.overlay != null ? bg.overlay : 25) / 100));

    $('signTitle').textContent = cfg.shopName || '芭芭农场';
    $('signSubtitle').textContent = cfg.shopSubtitle || '';
    $('footerText').textContent = cfg.footerText || '';
    renderAnnouncements(cfg);
    $('subFooterText').textContent = cfg.footerText || '';
    var logoWrap = $('signLogoWrap');
    if (cfg.logo) { $('signLogo').src = cfg.logo; logoWrap.hidden = false; }
    else logoWrap.hidden = true;

    renderSections(cfg);
    renderSubView();
  }

  /* ---------- 置顶公告（多条） ---------- */
  function renderAnnouncements(cfg) {
    var box = $('announcementBars');
    if (!box) return;
    box.innerHTML = '';
    var list = normalizeAnnouncements(cfg.announcements, cfg);
    list.forEach(function (a) {
      var text = String(a.text || '').trim();
      if (!text || a.enabled === false) return;
      var bar = el('section', 'announcement-bar');
      bar.setAttribute('data-ann-id', a.id);
      bar.appendChild(el('span', 'announcement-icon', '📢'));
      var t = el('span', '', text);
      t.style.color = a.color || '#b45309';
      bar.appendChild(t);
      applyCardBorder(bar, a.borderColor);
      var url = String(a.url || '').trim();
      bar.classList.toggle('is-link', !!url);
      if (url) bar.onclick = function () { openLink({ name: '置顶公告', url: url }); };
      box.appendChild(bar);
    });
  }

  /* ---------- 板块折叠（前台） ---------- */
  function applySectionCollapse(wrap, head, key) {
    if (!wrap || !head) return;
    var collapsed = !!state.collapsedSections[key];
    wrap.classList.toggle('is-collapsed', collapsed);
    var btn = el('button', 'section-toggle', collapsed ? '▸' : '▾');
    btn.type = 'button';
    btn.title = collapsed ? '展开板块' : '折叠板块';
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleSectionCollapse(wrap, head, key);
    });
    head.appendChild(btn);
    head.classList.add('is-collapsible');
    head.onclick = function (e) {
      if (e.target && e.target.closest && e.target.closest('.section-toggle')) return;
      toggleSectionCollapse(wrap, head, key);
    };
  }
  function toggleSectionCollapse(wrap, head, key) {
    var collapsed = !state.collapsedSections[key];
    if (collapsed) state.collapsedSections[key] = true;
    else delete state.collapsedSections[key];
    writeCollapsedSections(state.collapsedSections);
    wrap.classList.toggle('is-collapsed', collapsed);
    var btn = head.querySelector('.section-toggle');
    if (btn) { btn.textContent = collapsed ? '▸' : '▾'; btn.title = collapsed ? '展开板块' : '折叠板块'; btn.setAttribute('aria-label', btn.title); }
  }

  /* ---------- 卡片渲染 ---------- */
  function buildCard(entry, onClick) {
    var card = el('a', 'entry-card');
    card.href = 'javascript:void(0)';
    card.setAttribute('role', 'button');
    card.appendChild(iconNode(entry.icon));
    var textBox = el('span', 'entry-text');
    textBox.appendChild(el('span', 'entry-name', entry.name || '未命名'));
    if (entry.desc) textBox.appendChild(el('span', 'entry-desc', entry.desc));
    card.appendChild(textBox);
    if (entry.textColor) textBox.style.color = entry.textColor;
    if (entry.bold) textBox.style.fontWeight = '800';
    applyCardBorder(card, entry.borderColor);
    if (entry.action === 'sub') card.appendChild(el('span', 'entry-subtag', '⊞'));
    var canDrag = isAdmin();
    card.draggable = canDrag;
    if (canDrag) {
      card.dataset.entryId = entry.id;
      card.addEventListener('dragstart', function (ev) { ev.dataTransfer.setData('text/plain', entry.id); card.classList.add('dragging'); });
      card.addEventListener('dragend', function () { card.classList.remove('dragging'); document.querySelectorAll('.entry-card.drag-over').forEach(function(x){x.classList.remove('drag-over');}); });
      card.addEventListener('dragover', function (ev) { ev.preventDefault(); card.classList.add('drag-over'); });
      card.addEventListener('dragleave', function () { card.classList.remove('drag-over'); });
      card.addEventListener('drop', function (ev) {
        ev.preventDefault(); card.classList.remove('drag-over');
        var fromId = ev.dataTransfer.getData('text/plain'); if (!fromId || fromId === entry.id) return;
        reorderEntriesByDrop(fromId, entry.id);
      });
    }
    card.appendChild(el('span', 'entry-arrow', '↗'));
    card.addEventListener('click', function (e) { e.preventDefault(); onClick(entry); });
    return card;
  }

  function reorderEntriesByDrop(fromId, toId) {
    if (!isAdmin()) return;
    var cfg = clone(state.draft), from = null, to = null, fromList = null, toList = null;
    (cfg.sections || []).forEach(function(sec){ (sec.entries || []).forEach(function(e,i){ if(e.id===fromId){from=e;fromList=sec.entries;} if(e.id===toId){to=e;toList=sec.entries;} }); });
    if (!from || !to || !fromList || !toList) return;
    var fromIdx = fromList.indexOf(from);
    var toIdx = toList.indexOf(to);
    fromList.splice(fromIdx,1);
    // 使用移除前的目标位置：同板块向后拖时落在目标之后，向前拖时落在目标之前；跨板块落在目标之前。
    toList.splice(toIdx,0,from);
    persistConfig(cfg); state.config=clone(cfg); state.draft=clone(cfg); applyConfig(cfg);
    toast('入口位置已调整；请在后台保存页面设置保存生效');
  }

  function extractTaobaoUrl(text) {
    var raw = String(text || '').trim();
    var match = raw.match(/https?:\/\/[^\s，,；;】)）]+/i);
    if (!match) return '';
    var url = match[0].replace(/[。！!？?]+$/,'');
    try { var u = new URL(url); var h=u.hostname.toLowerCase(); return (h==='taobao.com'||h.endsWith('.taobao.com')||h==='tmall.com'||h.endsWith('.tmall.com')||h==='tb.cn'||h.endsWith('.tb.cn')) ? url : ''; } catch(e){ return ''; }
  }
  function renderCommandActions(cfg) {
    var box = $('commandActions'); if (!box) return;
    var panel = $('commandPanel');
    var board = cfg.commandBoard || { name: '口令解析', icon: '📋', columns: 0, enabled: true };
    var links = Array.isArray(cfg.commandLinks) ? cfg.commandLinks : [];
    var visible = links.filter(function (x) { return x.enabled !== false; });
    // 板块级显隐：关闭板块或没有启用入口时隐藏整块
    if (panel) panel.hidden = (board.enabled === false) || visible.length === 0;
    // 板块标题（名称/图标）
    var titleEl = $('commandTitle');
    if (titleEl) {
      titleEl.innerHTML = '';
      titleEl.appendChild(iconNode(board.icon || '📋', 'section-title-icon'));
      titleEl.appendChild(el('span', '', board.name || '口令解析'));
      titleEl.appendChild(el('span', 'section-title-count', visible.length + ' 项'));
      applySectionCollapse(panel, titleEl, '__command__');
    }
    // 列数：跟随板块设置，与现有 entries-grid 完全一致
    var cols = board.columns ? board.columns : (cfg.defaultColumns || 3);
    box.style.setProperty('--cols', cols);
    if (box.classList) box.classList.toggle('cols-5', Number(cols) === 5);
    box.innerHTML = '';
    visible.forEach(function (item, i) {
      var card = buildCommandCard(item);
      card.style.animationDelay = Math.min(i * 40, 360) + 'ms';
      box.appendChild(card);
    });
  }

  // 口令板块入口卡片：结构与普通板块一致，点击走淘口令解析，管理员可拖拽排序
  function buildCommandCard(item) {
    var card = el('a', 'entry-card command-entry-card');
    card.href = 'javascript:void(0)';
    card.setAttribute('role', 'button');
    card.draggable = false; // a 标签默认可拖拽，需显式关闭（访客不可拖）
    card.appendChild(iconNode(item.icon || '🔗'));
    var textBox = el('span', 'entry-text');
    textBox.appendChild(el('span', 'entry-name', item.name || '口令入口'));
    if (item.desc) textBox.appendChild(el('span', 'entry-desc', item.desc));
    card.appendChild(textBox);
    if (item.textColor) textBox.style.color = item.textColor;
    if (item.bold) textBox.style.fontWeight = '800';
    applyCardBorder(card, item.borderColor);
    if (isAdmin()) {
      card.draggable = true;
      card.dataset.commandId = item.id || '';
      card.addEventListener('dragstart', function (ev) {
        ev.dataTransfer.setData('text/plain', item.id || ''); card.classList.add('dragging');
      });
      card.addEventListener('dragend', function () {
        card.classList.remove('dragging');
        var over = document.querySelectorAll('.command-entry-card.drag-over');
        for (var k = 0; k < over.length; k++) over[k].classList.remove('drag-over');
      });
      card.addEventListener('dragover', function (ev) { ev.preventDefault(); card.classList.add('drag-over'); });
      card.addEventListener('dragleave', function () { card.classList.remove('drag-over'); });
      card.addEventListener('drop', function (ev) {
        ev.preventDefault(); card.classList.remove('drag-over');
        var fromId = ev.dataTransfer.getData('text/plain');
        if (!fromId || fromId === item.id) return;
        reorderCommandLinksByDrop(fromId, item.id);
      });
    }
    card.appendChild(el('span', 'entry-arrow', '↗'));
    card.addEventListener('click', function (e) { e.preventDefault(); runCommandAction(item); });
    return card;
  }

  function reorderCommandLinksByDrop(fromId, toId) {
    if (!isAdmin()) return;
    var cfg = clone(state.draft);
    var list = cfg.commandLinks || [];
    var fromIdx = -1, toIdx = -1;
    list.forEach(function (x, i) { if (x.id === fromId) fromIdx = i; if (x.id === toId) toIdx = i; });
    if (fromIdx < 0 || toIdx < 0) return;
    var it = list.splice(fromIdx, 1)[0];
    list.splice(toIdx, 0, it);
    cfg.commandLinks = list;
    persistConfig(cfg); state.config = clone(cfg); state.draft = clone(cfg); applyConfig(cfg);
    refreshCommandBoardManager();
    toast('口令入口顺序已调整；请在后台保存页面设置保存生效');
  }
  function runCommandAction(item) {
    var input=$('commandInput').value.trim(); if(!input){toast('请先粘贴淘口令或分享链接');return;}
    var url=extractTaobaoUrl(input);
    if(url){ launchCommandTemplate(item,url); return; }
    // 纯淘口令在纯本地模式下无法解析，需改用淘宝分享链接。
    $('commandResult').hidden=false; $('commandResult').textContent='正在尝试解析淘口令…';
    rpc('api_resolve_taobao_share',{p_text:input}).then(function(r){
      var d = r.data || {};
      var resolved = d.url || d.resolved_url || '';
      if (r.error || d.ok === false || !resolved) {
        var reason = (d && d.error) || (r.error && r.error.message) || '未知原因';
        $('commandResult').textContent = '解析失败：' + reason;
        return;
      }
      launchCommandTemplate(item,resolved);
    });
  }
  function launchCommandTemplate(item,url) {
    var template=String(item.urlTemplate || '{url}');
    var finalUrl=template.replace(/\{url\}/g,encodeURIComponent(url));
    if(template==='{url}' || !template) finalUrl=url;
    var appUrl=normalizeTaobaoAppUrl(finalUrl);
    $('commandResult').hidden=false; $('commandResult').textContent='已生成「'+(item.name||'入口')+'」跳转链接，正在打开…';
    openLink({name:item.name||'口令商品',url:appUrl});
  }

  function fillGrid(grid, entries, cfg, section, onClick) {
    grid.innerHTML = '';
    var cols = section && section.columns ? section.columns : (cfg.defaultColumns || 3);
    grid.style.setProperty('--cols', cols);
    grid.classList.toggle('cols-5', Number(cols) === 5);
    var visible = (entries || []).filter(function (e) { return e.enabled !== false; });
    visible.forEach(function (entry, i) {
      var card = buildCard(entry, onClick);
      card.style.animationDelay = Math.min(i * 40, 360) + 'ms';
      grid.appendChild(card);
    });
    return visible.length;
  }

  function renderSections(cfg) {
    var box = $('sectionsContainer');
    var panel = $('commandPanel'); // 先保留引用：清空容器后节点会脱离文档
    box.innerHTML = '';
    var order = normalizeBoardOrder(cfg);
    var byId = {};
    (cfg.sections || []).forEach(function (x) { byId[x.id] = x; });
    var enabledCount = (cfg.sections || []).filter(function (x) { return x.enabled !== false; }).length;
    $('emptyState').hidden = enabledCount > 0;
    order.forEach(function (key) {
      if (key === '__command__') {
        if (panel) box.appendChild(panel);
        renderCommandActions(cfg); // panel 回到文档后再显隐/填卡片
        return;
      }
      var section = byId[key];
      if (!section || section.enabled === false) return;
      var wrap = el('section', 'nav-section');
      var head = el('div', 'section-title');
      head.appendChild(iconNode(section.icon || '⭐', 'section-title-icon'));
      head.appendChild(el('span', '', section.name || '未命名板块'));
      var cnt = (section.entries || []).filter(function (e) { return e.enabled !== false; }).length;
      head.appendChild(el('span', 'section-title-count', cnt + ' 项'));
      wrap.appendChild(head);
      applySectionCollapse(wrap, head, key);
      var grid = el('div', 'entries-grid');
      fillGrid(grid, section.entries, cfg, section, function (entry) { onEntryClick(entry); });
      wrap.appendChild(grid);
      box.appendChild(wrap);
    });
  }

  /* ---------- 子界面 ---------- */
  function findEntryById(id) {
    var cfg = state.config;
    for (var s = 0; s < (cfg.sections || []).length; s++) {
      var sec = cfg.sections[s];
      for (var e = 0; e < (sec.entries || []).length; e++) {
        if (sec.entries[e].id === id) return { section: sec, si: s, entry: sec.entries[e], ei: e };
      }
    }
    return null;
  }

  function onEntryClick(entry) {
    // 编辑模式：点击入口弹出编辑器（由 edit.js 提供），不跳转
    if (window.__EDIT_MODE__ && typeof window.__openEdit === 'function') {
      window.__openEdit(entry); return;
    }
    if (entry.action === 'sub') {
      openSubPage(entry.id);
    } else {
      openLink(entry);
    }
  }

  function openSubPage(entryId) {
    var found = findEntryById(entryId);
    if (!found) { toast('该入口不存在或已被删除'); return; }
    try {
      history.pushState({ sub: entryId }, '', location.pathname + location.search + '#/sub/' + encodeURIComponent(entryId));
    } catch (e) { /* ignore */ }
    showSubView(entryId);
  }
  function showSubView(entryId) {
    var found = findEntryById(entryId);
    if (!found) { goHome(); return; }
    state.view = 'sub';
    state.currentEntryId = entryId;
    $('homeView').hidden = true;
    $('subView').hidden = false;
    window.scrollTo(0, 0);
    renderSubView();
  }
  function goHome() {
    state.view = 'home';
    state.currentEntryId = null;
    $('homeView').hidden = false;
    $('subView').hidden = true;
    if (location.hash) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    }
    window.scrollTo(0, 0);
  }
  function renderSubView() {
    if (state.view !== 'sub') return;
    var found = findEntryById(state.currentEntryId);
    if (!found) return;
    var entry = found.entry, cfg = state.config;
    var subIconBox = $('subIcon');
    subIconBox.innerHTML = '';
    subIconBox.appendChild(iconNode(entry.icon || '📋', 'sub-icon-inner'));
    $('subTitle').textContent = entry.name || '子界面';
    $('subDesc').textContent = entry.desc || '';
    $('subHint').textContent = '— ' + (entry.name || '快捷入口') + ' —';
    var n = fillGrid($('subGrid'), entry.children, cfg, found.section, function (child) { openLink(child); });
    $('subEmptyState').hidden = n > 0;
  }

  /* ---------- 跳转 / App 唤起（只支持直接跳转，不支持页内打开） ---------- */
  function isMobileDevice() {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|HUAWEI|HONOR|MiuiBrowser/i.test(ua)) return true;
    var pf = navigator.platform || '';
    if (/iPad|iPhone|iPod/.test(pf)) return true;
    if (navigator.maxTouchPoints > 1 && /MacIntel/.test(pf)) return true; // iPad 桌面模式
    return false;
  }
  function appNameFromScheme(url) {
    var scheme = (url.split(':')[0] || '').toLowerCase();
    var names = {
      taobao: '淘宝', tmall: '天猫', jd: '京东', weixin: '微信',
      alipays: '支付宝', alipay: '支付宝', pinduoduo: '拼多多',
      snssdk1128: '抖音', aweme: '抖音', xhsdiscover: '小红书',
      kuaishou: '快手', meituan: '美团', dianping: '大众点评'
    };
    return names[scheme] || '对应';
  }

  function openLink(entry) {
    // 编辑模式：打开编辑器（子入口点击也走这里）
    if (window.__EDIT_MODE__ && typeof window.__openEdit === 'function') {
      window.__openEdit(entry); return;
    }
    if (/MicroMessenger/i.test(navigator.userAgent)) { toast('微信内无法跳转，请复制链接浏览器打开~'); return; }
    var url = (entry.url || '').trim();
    if (!url) { toast('请先为该入口配置 App 唤起链接'); return; }

    // 导航页只负责唤起 App，不允许回退到普通网页浏览。
    if (/^https?:\/\//i.test(url)) {
      toast('此入口目前是网页链接，请管理员改为 App 唤起协议');
      return;
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) || /^(javascript|data|file|blob):/i.test(url)) {
      toast('链接格式不正确，请管理员检查 App 唤起协议');
      return;
    }
    if (!isMobileDevice()) {
      toast('该入口需在手机上打开（App 唤起）');
      return;
    }

    var appName = appNameFromScheme(url);
    var launchStarted = Date.now();
    var returnedToPage = false;
    var fallbackTimer = null;

    function clearLaunchWatch() {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('blur', onBlur);
    }
    function onVisibilityChange() {
      if (document.hidden) {
        returnedToPage = true;
        clearLaunchWatch();
      }
    }
    function onPageHide() {
      returnedToPage = true;
      clearLaunchWatch();
    }
    function onBlur() {
      returnedToPage = true;
      clearLaunchWatch();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('blur', onBlur);

    // 系统若未能切换到 App，稍后提示安装；浏览器无法百分百确认 App 安装状态。
    fallbackTimer = setTimeout(function () {
      clearLaunchWatch();
      if (!returnedToPage && !document.hidden && Date.now() - launchStarted >= 1600) {
        toast('未能打开' + appName + ' App，请先安装对应软件后重试');
      }
    }, 1800);

    try {
      window.location.href = url;
    } catch (err) {
      clearLaunchWatch();
      toast('无法唤起' + appName + ' App，请检查是否已安装');
    }
  }

  /* ---------- 抽屉 ---------- */
  function openDrawer() {
    if (!isAdmin()) { toast('只有管理员可以进入后台管理'); return; }
    state.draft = clone(state.config);
    syncFormFromConfig(state.draft);
    $('drawer').hidden = false;
    $('drawerMask').hidden = false;
    document.body.style.overflow = 'hidden';
    startAutoSync();
    loadAccounts(); // 管理员进入后台即加载注册人数、账号与密码
    loadVisitStats(); // 同时加载每日访问统计
  }
  function closeDrawer() {
    flushAutoSync();
    stopAutoSync();
    $('drawer').hidden = true;
    $('drawerMask').hidden = true;
    document.body.style.overflow = '';
    applyConfig(state.config);
  }

  /* ---------- 管理：板块列表 ---------- */
  /* ---------- 管理：板块与内置口令板块统一排序 ---------- */
  function renderSectionList() {
    var list = $('sectionList');
    list.innerHTML = '';
    var sections = state.draft.sections || [];
    var order = normalizeBoardOrder(state.draft);
    state.draft.boardOrder = order;

    function attachBoardDrag(row, oi) {
      row.draggable = true;
      row.addEventListener('dragstart', function (e) {
        state.dragBoardIndex = oi;
        row.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(oi)); }
      });
      row.addEventListener('dragend', function () {
        row.classList.remove('dragging'); state.dragBoardIndex = -1;
        var os = list.querySelectorAll('.drag-over');
        for (var k = 0; k < os.length; k++) os[k].classList.remove('drag-over');
      });
      row.addEventListener('dragover', function (e) { e.preventDefault(); if (state.dragBoardIndex !== oi) row.classList.add('drag-over'); });
      row.addEventListener('dragleave', function () { row.classList.remove('drag-over'); });
      row.addEventListener('drop', function (e) {
        e.preventDefault(); row.classList.remove('drag-over');
        if (state.dragBoardIndex >= 0 && state.dragBoardIndex !== oi) {
          var from = state.dragBoardIndex;
          state.dragBoardIndex = -1;
          moveBoardItem(from, oi);
        }
      });
    }
    function boardCollapseBtn(key) {
      var on = !!state.collapsedBoards[key];
      var b = el('button', 'mini-btn', on ? '▸' : '▾');
      b.type = 'button'; b.title = on ? '展开入口' : '折叠入口';
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (state.collapsedBoards[key]) delete state.collapsedBoards[key];
        else state.collapsedBoards[key] = true;
        renderSectionList();
      });
      return b;
    }
    function boardActions(oi, extra) {
      var acts = el('div', 'entry-item-actions');
      var up = el('button', 'mini-btn', '▲'); up.type = 'button'; up.title = '上移板块'; up.disabled = oi === 0;
      up.addEventListener('click', function () { moveBoardItem(oi, oi - 1); });
      var down = el('button', 'mini-btn', '▼'); down.type = 'button'; down.title = '下移板块'; down.disabled = oi === order.length - 1;
      down.addEventListener('click', function () { moveBoardItem(oi, oi + 1); });
      acts.appendChild(up); acts.appendChild(down);
      if (extra) acts.appendChild(extra);
      return acts;
    }

    order.forEach(function (key, oi) {
      if (key === '__command__') {
        var b = state.draft.commandBoard || { name: '口令解析', icon: '📋' };
        var crow = el('div', 'manage-section is-command');
        crow.appendChild(el('span', 'entry-grip', '⠿'));
        var cmain = el('div', 'manage-section-main');
        var ctop = el('div', 'manage-section-top');
        ctop.appendChild(iconNode(b.icon || '📋', 'manage-section-icon'));
        var ctitle = el('span', 'manage-section-name', b.name || '口令解析');
        ctitle.style.cursor = 'pointer'; ctitle.title = '到「口令板块」设置';
        ctitle.addEventListener('click', function () { switchTab('command'); });
        ctop.appendChild(ctitle);
        ctop.appendChild(el('span', 'manage-section-cols', '内置板块'));
        cmain.appendChild(ctop);
        cmain.appendChild(el('div', 'manage-section-sub', (state.draft.commandLinks || []).length + ' 个口令入口 · 点名称进入口令板块设置'));
        crow.appendChild(cmain);
        crow.appendChild(boardActions(oi));
        attachBoardDrag(crow, oi);
        list.appendChild(crow);
        return;
      }
      var si = -1;
      sections.forEach(function (x, i) { if (x.id === key) si = i; });
      if (si < 0) return;
      var section = sections[si];
      var row = el('div', 'manage-section' + (section.enabled === false ? ' is-off' : ''));
      var grip = el('span', 'entry-grip', '⠿');
      grip.title = '拖拽板块排序';
      row.appendChild(grip);
      row.appendChild(boardCollapseBtn(section.id));

      var main = el('div', 'manage-section-main');
      var top = el('div', 'manage-section-top');
      top.appendChild(iconNode(section.icon || '⭐', 'manage-section-icon'));
      var title = el('span', 'manage-section-name', section.name || '未命名板块');
      top.appendChild(title);
      var colTxt = section.columns ? ('每行' + section.columns + '个') : ('跟随全局(' + (state.draft.defaultColumns || 3) + ')');
      top.appendChild(el('span', 'manage-section-cols', colTxt));
      main.appendChild(top);

      var collapsed = !!state.collapsedBoards[section.id];
      main.appendChild(el('div', 'manage-section-sub', (section.entries || []).length + ' 个入口 · 点击名称编辑板块' + (collapsed ? ' · 已折叠' : '')));
      title.style.cursor = 'pointer';
      title.addEventListener('click', function () { openSectionModal(si); });
      main.querySelector('.manage-section-icon').style.cursor = 'pointer';
      main.querySelector('.manage-section-icon').addEventListener('click', function () { openSectionModal(si); });

      var entryBox = el('div', 'manage-entry-box');
      (section.entries || []).forEach(function (entry, ei) {
        var er = el('div', 'manage-entry' + (entry.enabled === false ? ' is-off' : ''));
        er.appendChild(iconNode(entry.icon, 'manage-entry-icon'));
        var em = el('div', 'manage-entry-main');
        em.appendChild(el('div', 'manage-entry-name', entry.name || '未命名'));
        var info = entry.action === 'sub'
          ? ('子界面 · ' + (entry.children || []).length + ' 个入口')
          : (entry.url || '未设置链接');
        em.appendChild(el('div', 'manage-entry-url', (entry.desc ? '[' + entry.desc + '] ' : '') + info));
        er.appendChild(em);
        er.addEventListener('click', function () { openEntryModal(si, ei, false); });
        var ea = el('div', 'entry-item-actions');
        var eu = el('button', 'mini-btn', '▲'); eu.type = 'button'; eu.title = '入口上移'; eu.disabled = ei === 0;
        eu.addEventListener('click', function (ev) { ev.stopPropagation(); moveEntry(si, ei, -1); });
        var ed = el('button', 'mini-btn', '▼'); ed.type = 'button'; ed.title = '入口下移'; ed.disabled = ei === section.entries.length - 1;
        ed.addEventListener('click', function (ev) { ev.stopPropagation(); moveEntry(si, ei, 1); });
        var ex = el('button', 'mini-btn danger', '✕'); ex.type = 'button'; ex.title = '删除入口';
        ex.addEventListener('click', function (ev) { ev.stopPropagation(); deleteEntry(si, ei); });
        ea.appendChild(eu); ea.appendChild(ed); ea.appendChild(ex); er.appendChild(ea);
        entryBox.appendChild(er);
      });
      var addBtn = el('button', 'mini-add', '＋ 添加入口');
      addBtn.type = 'button';
      addBtn.addEventListener('click', function () { openEntryModal(si, -1, false); });
      entryBox.appendChild(addBtn);
      if (!collapsed) main.appendChild(entryBox);

      var del = el('button', 'mini-btn danger', '✕'); del.type = 'button'; del.title = '删除板块';
      del.addEventListener('click', function () {
        if (!window.confirm('删除板块「' + (section.name || '未命名') + '」及其所有入口？')) return;
        state.draft.sections.splice(si, 1);
        state.draft.boardOrder = (state.draft.boardOrder || []).filter(function (k) { return k !== section.id; });
        renderSectionList(); applyConfig(state.draft);
        toast('板块已删除，点击保存页面设置保存生效');
      });
      row.appendChild(main);
      row.appendChild(boardActions(oi, del));
      attachBoardDrag(row, oi);
      list.appendChild(row);
    });
  }
  function moveBoardItem(from, to) {
    var order = normalizeBoardOrder(state.draft);
    state.draft.boardOrder = order;
    if (from < 0 || to < 0 || from >= order.length || to >= order.length || from === to) return;
    var it = order.splice(from, 1)[0];
    order.splice(to, 0, it);
    renderSectionList(); applyConfig(state.draft);
  }
  function switchTab(name) {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].dataset.tab === name);
    var panels = document.querySelectorAll('.tab-panel');
    for (var j = 0; j < panels.length; j++) panels[j].classList.toggle('active', panels[j].id === 'panel-' + name);
    if (name === 'command') refreshCommandBoardManager();
    if (name === 'icons') { renderIconLibPanel(); refreshAllIconPickers(); }
  }
  function deleteEntry(si, ei) {
    var sec = state.draft.sections[si];
    if (!sec || !sec.entries[ei]) return;
    var name = sec.entries[ei].name || '未命名';
    if (!window.confirm('删除入口「' + name + '」？删除后需点底部「保存页面设置」保存生效。')) return;
    sec.entries.splice(ei, 1);
    renderSectionList(); applyConfig(state.draft);
    toast('入口已删除，点击保存页面设置保存生效');
  }
  function moveEntry(si, ei, dir) { var arr=state.draft.sections[si].entries, j=ei+dir; if(j<0||j>=arr.length)return; var t=arr[ei]; arr[ei]=arr[j]; arr[j]=t; renderSectionList(); applyConfig(state.draft); }

  /* ---------- 管理：多条置顶公告 ---------- */
  function annList() {
    if (!Array.isArray(state.draft.announcements)) state.draft.announcements = [];
    return state.draft.announcements;
  }
  function annField(labelText, node) {
    var g = el('div', 'form-group');
    g.appendChild(el('label', '', labelText));
    if (Array.isArray(node)) node.forEach(function (x) { g.appendChild(x); });
    else g.appendChild(node);
    return g;
  }
  function renderAnnouncementList() {
    var box = $('announcementList'); if (!box) return;
    box.innerHTML = '';
    var list = annList();
    if (!list.length) box.appendChild(el('div', 'announcement-empty', '暂无公告，点下方「＋ 新增公告」添加第一条'));
    list.forEach(function (a, i) {
      var card = el('div', 'announcement-item' + (a.enabled === false ? ' is-off' : ''));
      var head = el('div', 'announcement-item-head');
      head.appendChild(el('span', 'announcement-item-no', '公告 ' + (i + 1)));
      var prev = el('span', 'announcement-item-preview', a.text || '（未填写内容）');
      head.appendChild(prev);
      var acts = el('div', 'entry-item-actions');
      var up = el('button', 'mini-btn', '▲'); up.type = 'button'; up.title = '公告上移'; up.disabled = i === 0;
      up.addEventListener('click', function () { moveAnnouncement(i, -1); });
      var down = el('button', 'mini-btn', '▼'); down.type = 'button'; down.title = '公告下移'; down.disabled = i === list.length - 1;
      down.addEventListener('click', function () { moveAnnouncement(i, 1); });
      var del = el('button', 'mini-btn danger', '✕'); del.type = 'button'; del.title = '删除公告';
      del.addEventListener('click', function () {
        if (!window.confirm('删除公告 ' + (i + 1) + '？删除后需点底部「保存页面设置」保存生效。')) return;
        annList().splice(i, 1); renderAnnouncementList(); applyConfig(state.draft);
        toast('公告已删除，点击保存页面设置保存生效');
      });
      acts.appendChild(up); acts.appendChild(down); acts.appendChild(del);
      head.appendChild(acts);
      card.appendChild(head);

      var body = el('div', 'announcement-item-body');
      var textIn = el('input'); textIn.type = 'text'; textIn.maxLength = 120;
      textIn.placeholder = '📢 最新活动/通知...'; textIn.value = a.text;
      textIn.addEventListener('input', function () {
        a.text = this.value; prev.textContent = this.value || '（未填写内容）'; applyConfig(state.draft);
      });
      body.appendChild(annField('公告文字（留空或关闭启用则不显示）', textIn));

      var colorIn = el('input'); colorIn.type = 'color'; colorIn.value = a.color || '#b45309';
      colorIn.addEventListener('input', function () { a.color = this.value; applyConfig(state.draft); });
      body.appendChild(annField('文字颜色', colorIn));

      var urlIn = el('input'); urlIn.type = 'text'; urlIn.id = 'annUrl_' + i;
      urlIn.placeholder = '粘贴淘宝网页链接或 App 唤起协议'; urlIn.value = a.url || '';
      urlIn.addEventListener('input', function () { a.url = this.value.trim(); applyConfig(state.draft); });
      urlIn.addEventListener('blur', function () {
        var n = normalizeTaobaoAppUrl(this.value);
        if (n !== this.value.trim()) { this.value = n; a.url = n; applyConfig(state.draft); }
      });
      var conv = el('button', 'btn btn-ghost btn-sm', '转换为淘宝 App 唤起链接'); conv.type = 'button';
      conv.addEventListener('click', function () {
        convertUrlField('annUrl_' + i); a.url = urlIn.value.trim(); applyConfig(state.draft);
      });
      var hint = el('div', 'field-hint', '与入口同一套跳转规则：淘宝/天猫网页链接自动转 h5Url 唤起地址，需在手机上打开；留空则不可点击。');
      body.appendChild(annField('跳转链接', [urlIn, conv, hint]));

      var borderIn = el('input'); borderIn.type = 'color'; borderIn.id = 'annBorder_' + i;
      borderIn.value = /^#[0-9a-f]{6}$/i.test(a.borderColor || '') ? a.borderColor : '#e53935';
      var onIn = el('input'); onIn.type = 'checkbox'; onIn.id = 'annBorderOn_' + i; onIn.checked = !!a.borderColor;
      var sw = el('label', 'switch'); sw.appendChild(onIn); sw.appendChild(el('span', 'slider'));
      onIn.addEventListener('change', function () {
        a.borderColor = this.checked ? borderIn.value : ''; applyConfig(state.draft);
      });
      borderIn.addEventListener('input', function () {
        if (onIn.checked) { a.borderColor = this.value; applyConfig(state.draft); }
      });
      var row = el('div', 'input-row color-row'); row.appendChild(borderIn); row.appendChild(sw);
      row.appendChild(el('span', '', '启用外框高亮'));
      var swBox = el('div', 'color-swatches'); swBox.id = 'annSw_' + i;
      body.appendChild(annField('外框颜色（凸显重要公告）', [row, swBox]));
      card.appendChild(body);
      box.appendChild(card);
      bindColorSwatches('annSw_' + i, 'annBorder_' + i, 'annBorderOn_' + i);
    });
  }
  function moveAnnouncement(i, dir) {
    var list = annList(), j = i + dir;
    if (j < 0 || j >= list.length) return;
    var t = list[i]; list[i] = list[j]; list[j] = t;
    renderAnnouncementList(); applyConfig(state.draft);
  }
  function addAnnouncement() {
    annList().push(mkAnnouncement());
    renderAnnouncementList(); applyConfig(state.draft);
    toast('已新增一条公告，填写内容后点保存页面设置保存生效');
  }

  /* ---------- 管理：口令板块设置 ---------- */
  function syncCommandBoardForm() {
    var b = state.draft.commandBoard || { name: '口令解析', icon: '📋', columns: 0, enabled: true };
    $('cfgCommandBoardName').value = b.name || '';
    $('cfgCommandBoardIcon').value = b.icon || '';
    setSeg('commandBoardColumnsControl', b.columns || 0);
    $('cfgCommandBoardEnabled').checked = b.enabled !== false;
  }

  function refreshCommandBoardManager() {
    syncCommandBoardForm();
    renderCommandLinkList();
    if (!$('commandEntryModal').hidden) renderIconPicker('cmdEntryIconPicker', 'cmdEntryIcon');
  }

  function renderCommandLinkList() {
    var list = $('commandLinkList'); if (!list) return;
    list.innerHTML = '';
    var links = state.draft.commandLinks || [];
    links.forEach(function (item, i) {
      var row = el('div', 'manage-entry' + (item.enabled === false ? ' is-off' : ''));
      row.draggable = true;
      row.appendChild(el('span', 'entry-grip', '⠿'));
      row.appendChild(iconNode(item.icon || '🔗', 'manage-entry-icon'));
      var m = el('div', 'manage-entry-main');
      m.appendChild(el('div', 'manage-entry-name', item.name || '口令入口'));
      var info = '模板：' + (item.urlTemplate || '{url}') + (item.desc ? ' · ' + item.desc : '');
      m.appendChild(el('div', 'manage-entry-url', info));
      row.appendChild(m);
      row.addEventListener('click', function () { openCommandEntryModal(i); });
      var acts = el('div', 'entry-item-actions');
      var up = el('button', 'mini-btn', '▲'); up.type = 'button'; up.title = '上移'; up.disabled = i === 0;
      up.addEventListener('click', function (e) { e.stopPropagation(); moveCommandLink(i, -1); });
      var dn = el('button', 'mini-btn', '▼'); dn.type = 'button'; dn.title = '下移'; dn.disabled = i === links.length - 1;
      dn.addEventListener('click', function (e) { e.stopPropagation(); moveCommandLink(i, 1); });
      var del = el('button', 'mini-btn danger', '✕'); del.type = 'button'; del.title = '删除';
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!window.confirm('删除口令入口「' + (item.name || '口令入口') + '」？')) return;
        state.draft.commandLinks.splice(i, 1);
        renderCommandLinkList(); applyConfig(state.draft);
        toast('口令入口已删除，点保存页面设置保存生效');
      });
      acts.appendChild(up); acts.appendChild(dn); acts.appendChild(del); row.appendChild(acts);
      /* 拖拽排序（后台管理列表） */
      row.addEventListener('dragstart', function (e) {
        state.dragCommandIndex = i; row.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }
      });
      row.addEventListener('dragend', function () {
        row.classList.remove('dragging'); state.dragCommandIndex = -1;
        var os = list.querySelectorAll('.drag-over');
        for (var k = 0; k < os.length; k++) os[k].classList.remove('drag-over');
      });
      row.addEventListener('dragover', function (e) { e.preventDefault(); if (state.dragCommandIndex !== i) row.classList.add('drag-over'); });
      row.addEventListener('dragleave', function () { row.classList.remove('drag-over'); });
      row.addEventListener('drop', function (e) {
        e.preventDefault(); row.classList.remove('drag-over');
        if (state.dragCommandIndex >= 0 && state.dragCommandIndex !== i) {
          var it = state.draft.commandLinks.splice(state.dragCommandIndex, 1)[0];
          state.draft.commandLinks.splice(i, 0, it);
          state.dragCommandIndex = -1;
          renderCommandLinkList(); applyConfig(state.draft);
        }
      });
      list.appendChild(row);
    });
    if (!links.length) list.appendChild(el('div', 'child-empty', '还没有口令入口，点「添加口令入口」创建'));
  }

  function moveCommandLink(i, dir) {
    var arr = state.draft.commandLinks, j = i + dir;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    renderCommandLinkList(); applyConfig(state.draft);
  }

  function openCommandEntryModal(index) {
    state.editingCommandIndex = index;
    var item = index >= 0
      ? clone(state.draft.commandLinks[index])
      : { id: uid(), name: '', icon: '🔗', desc: '', urlTemplate: '{url}', enabled: true };
    $('commandEntryModalTitle').textContent = index >= 0 ? '编辑口令入口' : '添加口令入口';
    $('cmdEntryName').value = item.name || '';
    $('cmdEntryIcon').value = item.icon || '';
    $('cmdEntryDesc').value = item.desc || '';
    $('cmdEntryUrlTemplate').value = item.urlTemplate || '';
    $('cmdEntryBorderColor').value = /^#[0-9a-f]{6}$/i.test(item.borderColor || '') ? item.borderColor : '#e53935';
    $('cmdEntryBorderEnabled').checked = !!item.borderColor;
    $('cmdEntryEnabled').checked = item.enabled !== false;
    renderIconPicker('cmdEntryIconPicker', 'cmdEntryIcon');
    $('commandEntryModal').hidden = false;
    $('commandEntryModalMask').hidden = false;
    setTimeout(function () { $('cmdEntryName').focus(); }, 60);
  }
  function closeCommandEntryModal() { $('commandEntryModal').hidden = true; $('commandEntryModalMask').hidden = true; }
  function saveCommandEntryModal() {
    var name = $('cmdEntryName').value.trim();
    if (!name) { toast('请填写入口名称'); $('cmdEntryName').focus(); return; }
    var data = {
      id: state.editingCommandIndex >= 0 ? state.draft.commandLinks[state.editingCommandIndex].id : uid(),
      name: name,
      icon: $('cmdEntryIcon').value.trim() || '🔗',
      desc: $('cmdEntryDesc').value.trim(),
      urlTemplate: $('cmdEntryUrlTemplate').value.trim(),
      enabled: $('cmdEntryEnabled').checked,
      borderColor: $('cmdEntryBorderEnabled').checked ? $('cmdEntryBorderColor').value : ''
    };
    if (state.editingCommandIndex >= 0) state.draft.commandLinks[state.editingCommandIndex] = data;
    else state.draft.commandLinks.push(data);
    closeCommandEntryModal();
    renderCommandLinkList(); applyConfig(state.draft);
    toast('口令入口已保存（本地），点保存页面设置保存生效');
  }

  /* ---------- 板块弹窗 ---------- */
  function openSectionModal(index) {
    state.editingSectionIndex = index;
    var s = index >= 0 ? state.draft.sections[index] : { id: uid(), name: '', icon: '⭐', columns: 0, enabled: true, entries: [] };
    $('sectionModalTitle').textContent = index >= 0 ? '编辑板块' : '添加板块';
    $('sectionName').value = s.name || '';
    $('sectionIcon').value = s.icon || '';
    $('sectionEnabled').checked = s.enabled !== false;
    setSeg('sectionColumnsControl', s.columns || 0);
    renderIconPicker('sectionEmojiPicker', 'sectionIcon');
    $('sectionModal').hidden = false;
    $('sectionModalMask').hidden = false;
    setTimeout(function () { $('sectionName').focus(); }, 60);
  }
  function closeSectionModal() { $('sectionModal').hidden = true; $('sectionModalMask').hidden = true; }
  function saveSectionModal() {
    var name = $('sectionName').value.trim();
    if (!name) { toast('请填写板块名称'); $('sectionName').focus(); return; }
    var cols = parseInt($('sectionColumnsControl').querySelector('.active').dataset.value, 10);
    var data = {
      id: state.editingSectionIndex >= 0 ? state.draft.sections[state.editingSectionIndex].id : uid(),
      name: name, icon: $('sectionIcon').value.trim() || '⭐', columns: cols,
      enabled: $('sectionEnabled').checked,
      entries: state.editingSectionIndex >= 0 ? state.draft.sections[state.editingSectionIndex].entries : []
    };
    if (state.editingSectionIndex >= 0) state.draft.sections[state.editingSectionIndex] = data;
    else { state.draft.sections.push(data); state.draft.boardOrder = normalizeBoardOrder(state.draft).concat([data.id]); }
    closeSectionModal();
    renderSectionList(); applyConfig(state.draft);
    toast('板块已保存');
  }

  /* ---------- 入口弹窗 ---------- */
  function targetCfg() { return $('drawer').hidden ? state.config : state.draft; }

  function isAdminRoute() { return location.hash === ADMIN_ROUTE; }
  function normalizeTaobaoAppUrl(raw) {
    var v = String(raw || '').trim();
    if (!v) return '';
    // 已经是标准淘宝 H5 唤起链接时不重复包装
    if (/^taobao:\/\/m\.taobao\.com\/tbopen\/index\.html\?h5Url=/i.test(v)) return v;
    // 其他已配置的 App 协议不擅自改写
    if (/^(taobao|tmall):\/\//i.test(v)) return v;
    if (!/^https?:\/\//i.test(v)) return v;
    try {
      var u = new URL(v);
      var host = u.hostname.toLowerCase();
      var isTaobaoHost = host === 'taobao.com' || host.endsWith('.taobao.com') ||
        host === 'tmall.com' || host.endsWith('.tmall.com') ||
        host === 'tb.cn' || host.endsWith('.tb.cn');
      if (!isTaobaoHost) return v;
      // 淘宝短链（m.tb.cn）及商品/活动网页统一通过 h5Url 参数交给淘宝 App 打开
      return 'taobao://m.taobao.com/tbopen/index.html?h5Url=' + encodeURIComponent(v);
    } catch (e) { return v; }
  }
  function convertUrlField(id) {
    var node = $(id); var before = node.value.trim(); var after = normalizeTaobaoAppUrl(before);
    if (!before) { toast('请先粘贴网页链接'); return; }
    node.value = after;
    toast(after !== before ? '已转换为淘宝 App 唤起链接' : '链接未转换：请确认是淘宝/天猫网页链接');
  }
  function fillTargetSections(selectedIndex) {
    var sel = $('entryTargetSection'); if (!sel) return; sel.innerHTML = '';
    (state.draft.sections || []).forEach(function (s, i) { var o = el('option'); o.value = String(i); o.textContent = s.name || ('板块' + (i+1)); sel.appendChild(o); });
    sel.value = String(selectedIndex);
  }

  function openEntryModal(si, ei, direct) {
    var cfg = targetCfg();
    var section = cfg.sections[si];
    if (!section) return;
    var isNew = ei < 0;
    var entry = isNew
      ? { id: uid(), name: '', desc: '', icon: '🍀', url: 'taobao://', enabled: true, action: 'link', children: [] }
      : clone(section.entries[ei]);
    state.editingEntry = { si: si, ei: ei, direct: !!direct };
    state.tempEntry = entry;
    state.entryAction = entry.action === 'sub' ? 'sub' : 'link';

    $('entryModalTitle').textContent = (isNew ? '添加入口' : '编辑入口') + ' · ' + (section.name || '板块');
    $('entryName').value = entry.name || '';
    $('entryDesc').value = entry.desc || '';
    $('entryIcon').value = entry.icon || '';
    $('entryUrl').value = entry.url || '';
    $('entryTextColor').value = entry.textColor || '#ffffff';
    $('entryBold').checked = !!entry.bold;
    $('entryBorderColor').value = /^#[0-9a-f]{6}$/i.test(entry.borderColor || '') ? entry.borderColor : '#e53935';
    $('entryBorderEnabled').checked = !!entry.borderColor;
    $('entryDeleteBtn').hidden = isNew;
    fillTargetSections(si);
    $('entryEnabled').checked = entry.enabled !== false;
    setSeg('entryActionControl', state.entryAction);
    updateEntryActionUI();
    renderChildList();
    renderIconPicker('emojiPicker', 'entryIcon');
    $('entryModal').hidden = false;
    $('entryModalMask').hidden = false;
    setTimeout(function () { $('entryName').focus(); }, 60);
  }
  function closeEntryModal() { $('entryModal').hidden = true; $('entryModalMask').hidden = true; }
  function updateEntryActionUI() {
    var isSub = state.entryAction === 'sub';
    $('subEntriesBox').hidden = !isSub;
    $('entryUrlGroup').hidden = isSub;
  }
  function renderChildList() {
    var list = $('childList');
    list.innerHTML = '';
    var children = state.tempEntry.children || [];
    children.forEach(function (child, ci) {
      var row = el('div', 'child-item' + (child.enabled === false ? ' is-off' : ''));
      row.draggable = true;
      row.appendChild(iconNode(child.icon, 'manage-entry-icon'));
      var m = el('div', 'manage-entry-main');
      m.appendChild(el('div', 'manage-entry-name', child.name || '未命名'));
      m.appendChild(el('div', 'manage-entry-url', (child.desc ? '[' + child.desc + '] ' : '') + (child.url || '未设置链接')));
      row.appendChild(m);
      row.addEventListener('click', function () { openChildModal(ci); });
      var acts = el('div', 'entry-item-actions');
      var up = el('button', 'mini-btn', '▲'); up.disabled = ci === 0;
      up.addEventListener('click', function (e) { e.stopPropagation(); moveChild(ci, -1); });
      var dn = el('button', 'mini-btn', '▼'); dn.disabled = ci === children.length - 1;
      dn.addEventListener('click', function (e) { e.stopPropagation(); moveChild(ci, 1); });
      var del = el('button', 'mini-btn danger', '✕');
      del.addEventListener('click', function (e) { e.stopPropagation(); state.tempEntry.children.splice(ci, 1); renderChildList(); });
      acts.appendChild(up); acts.appendChild(dn); acts.appendChild(del);
      row.appendChild(acts);
      /* 拖拽自定义排序 */
      row.addEventListener('dragstart', function (e) {
        state.dragChildIndex = ci;
        row.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(ci)); }
      });
      row.addEventListener('dragend', function () {
        row.classList.remove('dragging'); state.dragChildIndex = -1;
        var os = list.querySelectorAll('.drag-over');
        for (var k = 0; k < os.length; k++) os[k].classList.remove('drag-over');
      });
      row.addEventListener('dragover', function (e) { e.preventDefault(); e.stopPropagation(); if (state.dragChildIndex !== ci) row.classList.add('drag-over'); });
      row.addEventListener('dragleave', function () { row.classList.remove('drag-over'); });
      row.addEventListener('drop', function (e) {
        e.preventDefault(); e.stopPropagation(); row.classList.remove('drag-over');
        if (state.dragChildIndex >= 0 && state.dragChildIndex !== ci) {
          var it = state.tempEntry.children.splice(state.dragChildIndex, 1)[0];
          state.tempEntry.children.splice(ci, 0, it);
          state.dragChildIndex = -1;
          renderChildList();
        }
      });
      list.appendChild(row);
    });
    if (!children.length) list.appendChild(el('div', 'child-empty', '还没有小入口，点「添加」创建'));
  }
  function moveChild(i, dir) {
    var arr = state.tempEntry.children, j = i + dir;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    renderChildList();
  }
  function saveEntryModal() {
    var name = $('entryName').value.trim();
    if (!name) { toast('请填写入口名称'); $('entryName').focus(); return; }
    var isSub = state.entryAction === 'sub';
    var ctx = state.editingEntry;
    var cfg = targetCfg();
    var url = normalizeTaobaoAppUrl($('entryUrl').value.trim());
    var targetSi = parseInt($('entryTargetSection').value, 10);
    if (!isFinite(targetSi) || !cfg.sections[targetSi]) targetSi = ctx.si;
    if (!isSub && !url) { toast('请填写跳转链接'); $('entryUrl').focus(); return; }
    var section = cfg.sections[ctx.si];
    if (!section) { closeEntryModal(); return; }
    var old = ctx.ei >= 0 ? section.entries[ctx.ei] : null;
    var data = {
      id: old ? old.id : uid(),
      name: name,
      desc: $('entryDesc').value.trim(),
      textColor: $('entryTextColor').value || '#ffffff',
      bold: $('entryBold').checked,
      borderColor: $('entryBorderEnabled').checked ? $('entryBorderColor').value : '',
      icon: $('entryIcon').value.trim() || '🍀',
      url: isSub ? '' : url,
      enabled: $('entryEnabled').checked,
      action: isSub ? 'sub' : 'link',
      children: isSub ? (state.tempEntry.children || []) : []
    };
    if (ctx.ei >= 0) {
      if (targetSi !== ctx.si) { section.entries.splice(ctx.ei, 1); cfg.sections[targetSi].entries.push(data); }
      else section.entries[ctx.ei] = data;
    } else cfg.sections[targetSi].entries.push(data);

    // 入口保存仅写入本地配置（草稿/当前配置），不立即保存生效。
    // 用户熟悉的位置与触发方式保持不变：仍点弹窗里的「保存入口」。
    var wasDirect = ctx.direct;
    closeEntryModal();
    // 仅更新本地：写本地缓存，等待用户点底部「保存页面设置」统一保存生效
    persistConfig(cfg);
    if (wasDirect) {
      renderSubView();
      renderSections(cfg);
    } else {
      renderSectionList();
      applyConfig(cfg);
    }
    toast('入口已保存（本地），点击底部「保存页面设置」保存到本机');
  }

  function deleteEntryFromModal() {
    var ctx = state.editingEntry;
    if (!ctx || ctx.ei < 0) return;
    var cfg = targetCfg();
    var sec = cfg.sections[ctx.si];
    if (!sec || !sec.entries[ctx.ei]) return;
    var name = sec.entries[ctx.ei].name || '未命名';
    if (!window.confirm('删除入口「' + name + '」？删除后需点「保存页面设置」保存生效。')) return;
    sec.entries.splice(ctx.ei, 1);
    closeEntryModal();
    persistConfig(cfg);
    if (ctx.direct) { goHome(); renderSections(cfg); }
    else { renderSectionList(); applyConfig(cfg); }
    toast('入口已删除，点击保存页面设置保存生效');
  }

  /* ---------- 子入口弹窗 ---------- */
  function openChildModal(index) {
    state.editingChild = { ci: index };
    var c = index >= 0 ? state.tempEntry.children[index] : { id: uid(), name: '', desc: '', icon: '🍀', url: 'taobao://', enabled: true };
    $('childModalTitle').textContent = index >= 0 ? '编辑子入口' : '添加子入口';
    $('childName').value = c.name || '';
    $('childDesc').value = c.desc || '';
    $('childIcon').value = c.icon || '';
    $('childUrl').value = c.url || '';
    $('childBorderColor').value = /^#[0-9a-f]{6}$/i.test(c.borderColor || '') ? c.borderColor : '#e53935';
    $('childBorderEnabled').checked = !!c.borderColor;
    $('childEnabled').checked = c.enabled !== false;
    renderIconPicker('childEmojiPicker', 'childIcon');
    $('childModal').hidden = false;
    $('childModalMask').hidden = false;
    setTimeout(function () { $('childName').focus(); }, 60);
  }
  function closeChildModal() { $('childModal').hidden = true; $('childModalMask').hidden = true; }
  function saveChildModal() {
    var name = $('childName').value.trim();
    var url = $('childUrl').value.trim();
    if (!name) { toast('请填写名称'); $('childName').focus(); return; }
    if (!url) { toast('请填写跳转链接'); $('childUrl').focus(); return; }
    var ci = state.editingChild.ci;
    var data = {
      id: ci >= 0 ? state.tempEntry.children[ci].id : uid(),
      name: name, desc: $('childDesc').value.trim(),
      icon: $('childIcon').value.trim() || '🍀',
      url: url,
      enabled: $('childEnabled').checked,
      borderColor: $('childBorderEnabled').checked ? $('childBorderColor').value : ''
    };
    if (ci >= 0) state.tempEntry.children[ci] = data;
    else state.tempEntry.children.push(data);
    closeChildModal();
    renderChildList();
    // 直接管理模式（子界面「管理本页」）仅写入本地配置，自动保存到当前浏览器。
    if (state.editingEntry && state.editingEntry.direct) {
      var ctx = state.editingEntry;
      var cfg = state.config;
      var sect = cfg.sections[ctx.si];
      var d = {
        id: state.tempEntry.id, name: $('entryName').value.trim() || (sect && sect.entries[ctx.ei] ? sect.entries[ctx.ei].name : '子界面'),
        desc: $('entryDesc').value.trim(), icon: $('entryIcon').value.trim() || '🍀',
        url: '', enabled: $('entryEnabled').checked,
        textColor: $('entryTextColor').value || '#ffffff', bold: $('entryBold').checked,
        borderColor: $('entryBorderEnabled').checked ? $('entryBorderColor').value : '',
        action: 'sub', children: state.tempEntry.children
      };
      if (sect && ctx.ei >= 0) sect.entries[ctx.ei] = d;
      persistConfig(cfg);
      renderSubView(); renderSections(cfg);
      toast('子入口已保存（本地），点击底部「保存页面设置」保存到本机');
    } else {
      toast('子入口已添加');
    }
  }

  /* ---------- 存储（localStorage 为本地存储） ---------- */
  function loadLocalCache() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        for (var i = 0; i < LEGACY_KEYS.length; i++) {
          var legacy = localStorage.getItem(LEGACY_KEYS[i]);
          if (legacy) return migrate(JSON.parse(legacy));
        }
        return null;
      }
      return migrate(JSON.parse(raw));
    } catch (e) { return null; }
  }
  function persistConfig(cfg) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg || state.config)); }
    catch (e) { /* 本地存储写入失败不影响页面展示 */ }
  }
  function loadConfigFromCloud() {
    return ensureCloudConfigOnce().then(function () {
      return rpc('api_get_config', { p_token: state.auth.token || '' });
    }).then(function (r) {
      if (r.error) return { error: r.error };
      if (!r.data || r.data.ok === false) {
        return { error: { message: (r.data && r.data.error) || '读取配置失败' } };
      }
      var rawCfg = r.data.config || window.LOCAL_CONFIG || null;
      var cfg = rawCfg ? migrate(rawCfg) : defaultConfig();
      return { config: cfg };
    });
  }
  /* 统一的本地保存：
     - 把当前配置（页面项 + 用户设置）一次性写入浏览器本地存储
     - 成功后 state.config、state.draft 与本地存储对齐
     - 失败时保留本地修改、给出明确提示，不误更新状态、不关闭抽屉
     opts: { btn, successMsg, onSuccess } */
  function syncConfigToCloud(opts) {
    opts = opts || {};
    if (!isAdmin()) { toast('只有管理员可以保存到本机'); return; }
    var btn = opts.btn || null;
    if (btn) btn.disabled = true;
    // 以 draft 为准同步整份配置，确保图标库等用户设置一并覆盖
    var cfg = clone(state.draft);
    if (cfg && cfg.iconLibrary) cfg.iconLibrary = normalizeIconLibrary(cfg.iconLibrary);
    rpc('api_save_config', { p_token: state.auth.token, p_cfg: cfg }).then(function (r) {
      if (btn) btn.disabled = false;
      var failed = r.error || !r.data || r.data.ok === false;
      if (failed) {
        var msg = (r.data && r.data.error) || (r.error && r.error.message) || '未知错误';
        toast('同步失败：' + msg + '（本地修改已保留，请重试）');
        if (typeof opts.onFail === 'function') opts.onFail(msg);
        return;
      }
      // 成功：本地状态与存储完全一致
      state.config = clone(cfg);
      state.draft = clone(cfg);
      state.autoSyncBaseline = draftFingerprint(state.draft);
      persistConfig(cfg);
      refreshAllIconPickers();
      if (typeof opts.onSuccess === 'function') opts.onSuccess(cfg);
      toast(opts.successMsg || '已保存并生效');
    });
  }

  /* ---------- 后台自动同步 ----------
     后台里任何改动先进入草稿 state.draft；这里每隔 0.5 秒比对一次草稿指纹，
     发现变化后在 0.4 秒防抖后静默写入本地存储，无需手动点底部「保存页面设置」。
     同步成功后不替换 state.draft 对象引用，避免正在输入的字段闭包丢失。 */
  function draftFingerprint(cfg) {
    try { return JSON.stringify(cfg || null); } catch (e) { return ''; }
  }
  function startAutoSync() {
    stopAutoSync();
    state.autoSyncBaseline = draftFingerprint(state.draft);
    state.autoSyncTimer = setInterval(checkAutoSync, 500);
  }
  function stopAutoSync() {
    if (state.autoSyncTimer) { clearInterval(state.autoSyncTimer); state.autoSyncTimer = null; }
    if (state.autoSyncDebounce) { clearTimeout(state.autoSyncDebounce); state.autoSyncDebounce = null; }
  }
  function checkAutoSync() {
    if ($('drawer').hidden || !isAdmin() || state.autoSyncBusy) return;
    var cur = draftFingerprint(state.draft);
    if (!cur || cur === state.autoSyncBaseline) return;
    if (state.autoSyncDebounce) clearTimeout(state.autoSyncDebounce);
    state.autoSyncDebounce = setTimeout(function () {
      state.autoSyncDebounce = null;
      flushAutoSync();
    }, 400);
  }
  function flushAutoSync() {
    if (!isAdmin() || state.autoSyncBusy) return;
    var cur = draftFingerprint(state.draft);
    if (!cur || cur === state.autoSyncBaseline) return;
    var cfg = clone(state.draft);
    if (cfg && cfg.iconLibrary) cfg.iconLibrary = normalizeIconLibrary(cfg.iconLibrary);
    var fp = draftFingerprint(cfg);
    state.autoSyncBusy = true;
    rpc('api_save_config', { p_token: state.auth.token, p_cfg: cfg }).then(function (r) {
      state.autoSyncBusy = false;
      var failed = r.error || !r.data || r.data.ok === false;
      if (failed) {
        var msg = (r.data && r.data.error) || (r.error && r.error.message) || '未知错误';
        if (Date.now() - state.autoSyncLastFailAt > 8000) {
          state.autoSyncLastFailAt = Date.now();
          toast('自动同步失败：' + msg + '（可点底部「保存页面设置」重试）');
        }
        return;
      }
      state.autoSyncBaseline = fp;
      state.config = clone(cfg);
      persistConfig(cfg);
      // 抽屉已关闭时也立即把最新配置应用到页面
      if ($('drawer').hidden) applyConfig(state.config);
    });
  }

  function saveConfig() {
    syncConfigToCloud({ btn: $('saveBtn'), successMsg: '页面设置已保存并生效', onSuccess: function () { closeDrawer(); } });
  }

  /* ---------- 网站访问统计 ---------- */
  function recordPageVisit() {
    // 每次页面完整打开记录一次 PV；服务端按日期汇总，避免依赖访客本地缓存。
    rpc('api_record_visit', {}).then(function (r) {
      if (r.error || !r.data || r.data.ok === false) {
        console.warn('访问记录写入失败：', (r.data && r.data.error) || (r.error && r.error.message));
      }
    });
  }
  function loadVisitStats() {
    if (!isAdmin()) return;
    var days = parseInt(($('visitRange') && $('visitRange').value) || '30', 10);
    $('visitHistory').innerHTML = '<div class="visit-empty">正在加载访问记录…</div>';
    rpc('api_get_visit_stats', { p_token: state.auth.token, p_days: days }).then(function (r) {
      if (r.error || !r.data || r.data.ok === false) {
        $('visitHistory').innerHTML = '<div class="visit-empty">访问统计加载失败：' + ((r.data && r.data.error) || (r.error && r.error.message) || '请检查访问统计') + '</div>';
        return;
      }
      renderVisitStats(r.data);
    });
  }
  function renderVisitStats(data) {
    var summary = $('visitStatSummary');
    summary.innerHTML = '';
    [
      ['今日访问', data.today || 0],
      ['昨日访问', data.yesterday || 0],
      ['累计访问', data.total || 0]
    ].forEach(function (item) {
      var cell = el('div', 'visit-stat');
      cell.appendChild(el('strong', '', Number(item[1]).toLocaleString('zh-CN')));
      cell.appendChild(el('span', '', item[0]));
      summary.appendChild(cell);
    });
    var history = $('visitHistory');
    history.innerHTML = '';
    var rows = Array.isArray(data.days) ? data.days : [];
    if (!rows.length) {
      history.appendChild(el('div', 'visit-empty', '暂无访问记录'));
      return;
    }
    var max = Math.max.apply(null, rows.map(function (x) { return Number(x.count) || 0; }).concat([1]));
    rows.forEach(function (item) {
      var row = el('div', 'visit-row');
      row.appendChild(el('span', 'visit-row-date', item.date || ''));
      var track = el('div', 'visit-bar-track');
      var bar = el('div', 'visit-bar');
      bar.style.width = Math.max(0, Math.min(100, (Number(item.count) || 0) / max * 100)) + '%';
      track.appendChild(bar);
      row.appendChild(track);
      row.appendChild(el('span', 'visit-row-count', Number(item.count || 0).toLocaleString('zh-CN')));
      history.appendChild(row);
    });
  }

  /* ---------- 账号与权限 ---------- */
  function isAdmin() { return state.auth.role === 'admin'; }
  function saveToken(token) {
    try { if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY); }
    catch (e) {}
  }
  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function applyAuthView() {
    var loggedIn = !!state.auth.token;
    $('authOverlay').hidden = loggedIn || !isAdminRoute();
    $('settingsFab').hidden = !isAdmin();
    $('subManageBtn').hidden = !isAdmin();
    $('accountBar').hidden = !isAdmin();
    $('accountCard').hidden = !isAdmin();
    $('userBar').hidden = !loggedIn;
    $('userBarName').textContent = state.auth.displayName || state.auth.nickname || '用户';
    $('drawerUser').textContent = isAdmin()
      ? ('管理员 ' + (state.auth.displayName || state.auth.nickname) + ' · 板块/入口/外观')
      : (state.auth.displayName || state.auth.nickname || '访客');
  }
  function clearAuth() {
    state.auth = { token: '', role: '', nickname: '', displayName: '' };
    saveToken('');
    applyAuthView();
  }

  /* ---------- 表单同步 / 外观 ---------- */
  function syncFormFromConfig(cfg) {
    $('cfgShopName').value = cfg.shopName || '';
    $('cfgShopSubtitle').value = cfg.shopSubtitle || '';
    $('cfgLogoUrl').value = isImageIcon(cfg.logo) && cfg.logo.indexOf('data:') !== 0 ? cfg.logo : '';
    $('logoPreview').hidden = !cfg.logo;
    if (cfg.logo) $('logoPreviewImg').src = cfg.logo;

    var bg = cfg.background || {};
    setSeg('bgTypeControl', bg.type || 'image');
    $('bgImageGroup').hidden = bg.type !== 'image';
    $('bgColorGroup').hidden = bg.type !== 'color';
    $('cfgBgImage').value = bg.type === 'image' && bg.image !== DEFAULT_BG ? bg.image : '';
    $('cfgBgColor').value = bg.color || '#7fc8a9';
    $('cfgBgColorPicker').value = /^#[0-9a-f]{6}$/i.test(bg.color) ? bg.color : '#7fc8a9';
    $('cfgBgOverlay').value = bg.overlay != null ? bg.overlay : 25;
    $('bgOverlayValue').textContent = $('cfgBgOverlay').value + '%';
    $('cfgBgBlur').value = bg.blur || 0;
    $('bgBlurValue').textContent = $('cfgBgBlur').value + 'px';

    setSeg('defaultColumnsControl', cfg.defaultColumns || 3);
    renderThemeGrid(cfg.theme);
    $('cfgPrimary').value = cfg.primary || '#4caf50';
    $('cfgPrimaryPicker').value = /^#[0-9a-f]{6}$/i.test(cfg.primary) ? cfg.primary : '#4caf50';
    $('primaryColorValue').textContent = cfg.primary || '#4caf50';
    $('cfgRadius').value = cfg.radius || 20;
    $('radiusValue').textContent = (cfg.radius || 20) + 'px';
    $('cfgFooterText').value = cfg.footerText || '';
    renderAnnouncementList();
    $('cfgCommandLinks').value = JSON.stringify(cfg.commandLinks || [], null, 2);
    renderSectionList();
    syncCommandBoardForm();
    renderCommandLinkList();
  }
  function renderThemeGrid(activeId) {
    var grid = $('themeGrid');
    grid.innerHTML = '';
    THEMES.forEach(function (t) {
      var item = el('div', 'theme-item' + (t.id === activeId ? ' active' : ''));
      var sw = el('div', 'theme-swatch');
      sw.style.background = 'linear-gradient(135deg,' + t.primary + ',' + shade(t.primary, 55) + ')';
      item.appendChild(sw);
      item.appendChild(el('span', '', t.name));
      item.addEventListener('click', function () {
        state.draft.theme = t.id;
        state.draft.primary = t.primary;
        if (state.draft.background.type === 'image') state.draft.background.image = t.bg || DEFAULT_BG;
        syncFormFromConfig(state.draft);
        applyConfig(state.draft);
      });
      grid.appendChild(item);
    });
  }
  function applyPreview() {
    applyConfig(state.draft);
  }
  function bindText(id, fn) {
    var node = $(id);
    node.addEventListener('input', function () { fn(this.value.trim()); applyPreview(); });
  }

  /* ---------- 导入导出 ---------- */
  function exportConfig() {
    var blob = new Blob([JSON.stringify(state.config, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    var d = new Date();
    a.download = '导航配置-' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('配置已导出');
  }
  function importConfig(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var obj = JSON.parse(String(reader.result));
        state.draft = migrate(obj);
        syncFormFromConfig(state.draft);
        applyConfig(state.draft);
        toast('配置已导入，点击保存后生效');
      } catch (err) { toast('导入失败：JSON 格式不正确'); }
    };
    reader.onerror = function () { toast('文件读取失败'); };
    reader.readAsText(file);
  }

  /* ---------- 一键发布到线上（GitHub Pages，仅管理员本机令牌） ---------- */
  var GH_API_BASE = 'https://api.github.com/repos/zhumeimei001/babafarm-nav/contents/';
  var GH_TOKEN_KEY = 'gg_gh_publish_token_v1';
  function ghGetToken() { try { return String(localStorage.getItem(GH_TOKEN_KEY) || ''); } catch (e) { return ''; } }
  function ghSetToken(v) { try { if (v) localStorage.setItem(GH_TOKEN_KEY, v); else localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {} }
  function ghB64Encode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function ghB64Decode(b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
    return new TextDecoder().decode(arr);
  }
  function ghRequest(path, method, body, token, tries) {
    tries = tries || 2;
    var opts = { method: method, headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Cache-Control': 'no-cache'
    } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    return fetch(GH_API_BASE + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) { return { ok: res.ok, status: res.status, data: json }; });
    }).catch(function (err) {
      if (tries > 1) return new Promise(function (r) { setTimeout(r, 2500); }).then(function () { return ghRequest(path, method, body, token, tries - 1); });
      throw '网络请求失败（' + String(err).slice(0, 60) + '），请稍后重试';
    });
  }
  function ghReadFile(path, token) {
    return ghRequest(path, 'GET', undefined, token).then(function (r) {
      if (!r.ok) throw r.status === 401 ? '令牌无效或已过期，请重新配置发布令牌' : '读取 ' + path + ' 失败（' + r.status + '）';
      return { sha: r.data.sha, content: ghB64Decode(r.data.content || '') };
    });
  }
  function ghWriteFile(path, content, msg, token) {
    return ghReadFile(path, token).then(function (f) {
      var body = { message: msg, content: ghB64Encode(content) };
      if (f.sha) body.sha = f.sha;
      return ghRequest(path, 'PUT', body, token);
    }).then(function (r) {
      if (!r.ok) throw r.status === 401 ? '令牌无效或已过期，请重新配置发布令牌' : '写入 ' + path + ' 失败（' + r.status + (r.data && r.data.message ? '：' + r.data.message : '') + '）';
      return r.data;
    });
  }
  function ghNewVersion() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }
  function publishConfigLive(log) {
    var token = ghGetToken();
    if (!token) return Promise.reject('尚未配置发布令牌，请先在下方粘贴令牌并保存');
    var cfg = clone(state.config || state.draft);
    if (!cfg || !cfg.sections) return Promise.reject('当前没有可发布的配置');
    if (cfg.iconLibrary) cfg.iconLibrary = normalizeIconLibrary(cfg.iconLibrary);
    var newVer = ghNewVersion();
    log('正在发布版本 ' + newVer + ' …');
    var cfgJs = 'window.LOCAL_CONFIG = ' + JSON.stringify(cfg) + ';';
    var updateHTML = function (path) {
      return ghReadFile(path, token).then(function (f) {
        var m = f.content.match(/(\d{8}-\d{4})/);
        var out = m ? f.content.split(m[1]).join(newVer) : f.content;
        var body = { message: 'chore: bump ' + newVer, content: ghB64Encode(out) };
        if (f.sha) body.sha = f.sha;
        return ghRequest(path, 'PUT', body, token).then(function (r) {
          if (!r.ok) throw r.status === 401 ? '令牌无效或已过期，请重新配置发布令牌' : '写入 ' + path + ' 失败（' + r.status + '）';
        });
      });
    };
    return ghWriteFile('config.js', cfgJs, 'publish: 配置更新 ' + newVer, token)
      .then(function () { log('配置已写入，更新版本号…'); return ghWriteFile('version.json', JSON.stringify({ version: newVer }), 'chore: version ' + newVer, token); })
      .then(function () { log('更新前台页面…'); return updateHTML('index.html'); })
      .then(function () { log('更新后台页面…'); return updateHTML('admin.html'); })
      .then(function () { log('发布完成，约 1 分钟内所有访客自动看到新版'); });
  }
  function buildPublishCard() {
    var card = document.createElement('div');
    card.className = 'data-card';
    var hasToken = !!ghGetToken();
    card.innerHTML =
      '<h3>发布到线上（全员可见）</h3>' +
      '<p>把当前已保存的配置立即发布到正式站点，所有访客约 1 分钟内自动看到新版。发布令牌只保存在本机浏览器，不会发给任何人。</p>' +
      '<div class="command-input-row" style="display:flex;gap:8px;margin-bottom:10px">' +
        '<input id="ghTokenInput" type="text" placeholder="' + (hasToken ? '已配置发布令牌（可粘贴新令牌覆盖）' : '粘贴 GitHub 发布令牌 github_pat_…') + '" style="flex:1;font-size:12px">' +
        '<button class="btn btn-sm btn-ghost" id="saveGhTokenBtn" type="button">保存令牌</button>' +
        (hasToken ? '<button class="btn btn-sm btn-danger" id="clearGhTokenBtn" type="button">清除</button>' : '') +
      '</div>' +
      '<button class="btn btn-success btn-block" id="publishLiveBtn" type="button">一键发布到线上</button>' +
      '<p id="publishStatus" style="margin:8px 0 0;color:var(--text-light)"></p>';
    return card;
  }
  function readImage(file, cb) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { toast('图片超过 3MB，浏览器可能无法保存，请选择更小的图片'); return; }
    var reader = new FileReader();
    reader.onload = function () { cb(String(reader.result)); };
    reader.onerror = function () { toast('图片读取失败'); };
    reader.readAsDataURL(file);
  }

  /* ---------- 图标库：取数 / 选择器 / 管理面板 ---------- */
  function currentIconLib() {
    var src = (state.draft && state.draft.iconLibrary) || (state.config && state.config.iconLibrary) || defaultIconLibrary();
    return normalizeIconLibrary(src);
  }
  function findIconGroup(lib, gid) {
    for (var i = 0; i < lib.groups.length; i++) if (lib.groups[i].id === gid) return lib.groups[i];
    return lib.groups[0];
  }
  // 图标预览节点（统一走 iconNode 的固定尺寸体系）
  function libIconThumb(icon) {
    return iconNode(icon.src, 'lib-thumb-inner');
  }

  /* 图标选择器：带分组切换 + 文案 + 搜索，点击填入 inputId */
  function renderIconPicker(boxId, inputId) {
    var box = $(boxId);
    if (!box) return;
    var lib = currentIconLib();
    var cur = state.iconPickerTab[boxId] || lib.groups[0].id;
    if (!findIconGroup(lib, cur)) cur = lib.groups[0].id;
    state.iconPickerTab[boxId] = cur;
    var query = (state.iconPickerQuery[boxId] || '').trim().toLowerCase();

    box.innerHTML = '';
    box.classList.add('icon-picker');

    // 分组标签
    var tabs = el('div', 'icon-picker-tabs');
    lib.groups.forEach(function (g) {
      var t = el('button', 'icon-picker-tab' + (g.id === cur ? ' active' : ''), g.name);
      t.type = 'button';
      t.addEventListener('click', function () {
        state.iconPickerTab[boxId] = g.id;
        state.iconPickerQuery[boxId] = '';
        renderIconPicker(boxId, inputId);
      });
      tabs.appendChild(t);
    });
    box.appendChild(tabs);

    // 搜索框
    var searchWrap = el('div', 'icon-picker-search');
    var search = el('input');
    search.type = 'text';
    search.placeholder = '搜索图标文案…';
    search.value = state.iconPickerQuery[boxId] || '';
    search.addEventListener('input', function () {
      state.iconPickerQuery[boxId] = this.value;
      var grid = box.querySelector('.icon-picker-grid');
      if (grid) paintIconGrid(grid, findIconGroup(lib, cur), this.value, inputId);
    });
    searchWrap.appendChild(search);
    box.appendChild(searchWrap);

    // 图标网格
    var grid = el('div', 'icon-picker-grid');
    paintIconGrid(grid, findIconGroup(lib, cur), query, inputId);
    box.appendChild(grid);
  }

  function paintIconGrid(grid, group, query, inputId) {
    grid.innerHTML = '';
    var q = (query || '').trim().toLowerCase();
    var shown = 0;
    (group ? group.icons : []).forEach(function (ic) {
      if (q && ic.label.toLowerCase().indexOf(q) < 0 && ic.src.toLowerCase().indexOf(q) < 0) return;
      shown++;
      var b = el('button', 'icon-picker-item');
      b.type = 'button';
      b.title = ic.label || ic.src;
      b.appendChild(libIconThumb(ic));
      var lab = el('span', 'icon-picker-label', ic.label || '未命名');
      b.appendChild(lab);
      b.addEventListener('click', function () {
        $(inputId).value = ic.src;
        var nodes = grid.parentNode.querySelectorAll('.icon-picker-item');
        for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove('selected');
        b.classList.add('selected');
        if (typeof window.previewChosenIcon === 'function') {
          try { window.previewChosenIcon(inputId, ic.src); } catch (e) {}
        }
      });
      grid.appendChild(b);
    });
    if (!shown) grid.appendChild(el('div', 'icon-picker-empty', q ? '没有匹配的图标' : '该分组暂无图标，可在「图标库」中上传'));
  }

  /* 管理面板：渲染分组与图标（文案可编辑、可删除、可上传） */
  function renderIconLibPanel() {
    var groupList = $('iconLibGroups');
    var iconGrid = $('iconLibIcons');
    if (!groupList || !iconGrid) return;
    var lib = currentIconLib();
    if (!findIconGroup(lib, state.iconLibGroupId)) state.iconLibGroupId = lib.groups[0].id;

    // 分组
    groupList.innerHTML = '';
    lib.groups.forEach(function (g) {
      var chip = el('button', 'iconlib-group' + (g.id === state.iconLibGroupId ? ' active' : ''));
      chip.type = 'button';
      chip.appendChild(el('span', '', g.name));
      chip.appendChild(el('span', 'iconlib-group-count', String(g.icons.length)));
      chip.addEventListener('click', function () {
        state.iconLibGroupId = g.id;
        renderIconLibPanel();
      });
      groupList.appendChild(chip);
    });
    var addG = el('button', 'iconlib-group iconlib-group-add', '＋ 新分组');
    addG.type = 'button';
    addG.addEventListener('click', addIconGroup);
    groupList.appendChild(addG);

    // 当前分组操作栏
    var group = findIconGroup(lib, state.iconLibGroupId);
    var bar = $('iconLibGroupBar');
    if (bar) {
      bar.innerHTML = '';
      bar.appendChild(el('strong', '', group.name + ' · ' + group.icons.length + ' 个图标'));
      if (!group.builtin) {
        var del = el('button', 'btn btn-danger btn-sm', '删除该分组');
        del.type = 'button';
        del.addEventListener('click', function () {
          if (!window.confirm('确定删除分组「' + group.name + '」及其中的图标吗？')) return;
          var L = currentIconLib();
          L.groups = L.groups.filter(function (x) { return x.id !== group.id; });
          state.draft.iconLibrary = L;
          state.iconLibGroupId = L.groups[0] ? L.groups[0].id : 'grp_upload';
          renderIconLibPanel();
          toast('分组已删除，点击「保存图标库」后生效');
        });
        bar.appendChild(del);
      }
    }

    // 图标网格（文案可编辑）
    iconGrid.innerHTML = '';
    group.icons.forEach(function (ic, idx) {
      var card = el('div', 'iconlib-card');
      var thumb = el('div', 'iconlib-thumb');
      thumb.appendChild(libIconThumb(ic));
      card.appendChild(thumb);
      var labInput = el('input', 'iconlib-label');
      labInput.type = 'text';
      labInput.value = ic.label || '';
      labInput.title = '展示文案（可修改）';
      labInput.addEventListener('change', function () {
        var L = currentIconLib();
        var g = findIconGroup(L, state.iconLibGroupId);
        if (g && g.icons[idx]) { g.icons[idx].label = this.value; state.draft.iconLibrary = L; }
      });
      card.appendChild(labInput);
      var tools = el('div', 'iconlib-card-tools');
      var useBtn = el('button', 'iconlib-mini', '复制图标值');
      useBtn.type = 'button';
      useBtn.title = '复制图标值，可粘贴到入口图标输入框';
      useBtn.addEventListener('click', function () { copyText(ic.src); });
      tools.appendChild(useBtn);
      var delBtn = el('button', 'iconlib-mini iconlib-mini-danger', '✕');
      delBtn.type = 'button';
      delBtn.title = '从图标库移除';
      delBtn.addEventListener('click', function () {
        var L = currentIconLib();
        var g = findIconGroup(L, state.iconLibGroupId);
        if (g) { g.icons.splice(idx, 1); state.draft.iconLibrary = L; renderIconLibPanel(); toast('已移除，点击「保存图标库」后生效'); }
      });
      tools.appendChild(delBtn);
      card.appendChild(tools);
      iconGrid.appendChild(card);
    });
    if (!group.icons.length) {
      iconGrid.appendChild(el('div', 'iconlib-empty', '该分组暂无图标。点击下方「上传图标」添加，或切换到「果果图标」分组。'));
    }
  }

  function addIconGroup() {
    var name = window.prompt('请输入新分组名称：', '新分组');
    if (!name || !name.trim()) return;
    var L = currentIconLib();
    L.groups.push({ id: 'grp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim().slice(0, 16), builtin: false, icons: [] });
    state.draft.iconLibrary = L;
    state.iconLibGroupId = L.groups[L.groups.length - 1].id;
    renderIconLibPanel();
    toast('分组已创建，点击「保存图标库」后生效');
  }

  // 上传本地图标文件到当前分组（浏览器端读取为 dataURL 存入图标库）
  function uploadIconsToLib(files) {
    if (!files || !files.length) return;
    var L = currentIconLib();
    var group = findIconGroup(L, state.iconLibGroupId);
    var total = files.length, done = 0, added = 0;
    Array.prototype.forEach.call(files, function (file) {
      if (!/^image\//i.test(file.type)) { done++; return; }
      if (file.size > 2 * 1024 * 1024) { toast('「' + file.name + '」超过 2MB，已跳过'); done++; return; }
      var reader = new FileReader();
      reader.onload = function () {
        var label = (file.name || '上传图标').replace(/\.[^.]+$/, '').slice(0, 20);
        group.icons.push({ id: makeIconId(), src: String(reader.result), label: label });
        added++; done++;
        if (done === total) {
          state.draft.iconLibrary = L;
          renderIconLibPanel();
          refreshAllIconPickers();
          toast('已添加 ' + added + ' 个图标，点击「保存图标库」后保存生效');
        }
      };
      reader.onerror = function () { done++; if (done === total) { state.draft.iconLibrary = L; renderIconLibPanel(); } };
      reader.readAsDataURL(file);
    });
  }

  function saveIconLibrary() {
    if (!isAdmin()) { toast('只有管理员可以修改图标库'); return; }
    state.draft.iconLibrary = normalizeIconLibrary(currentIconLib());
    syncConfigToCloud({ btn: $('saveIconLibBtn'), successMsg: '图标库已保存并生效' });
  }

  function refreshAllIconPickers() {
    renderIconPicker('emojiPicker', 'entryIcon');
    renderIconPicker('sectionEmojiPicker', 'sectionIcon');
    renderIconPicker('childEmojiPicker', 'childIcon');
  }

  /* ---------- 事件绑定 ---------- */

  /* ---------- 认证流程 ---------- */
  function showAuthError(msg) {
    var box = $('authError');
    box.textContent = msg || '';
    box.hidden = !msg;
  }
  function setAuthLoading(on, text) {
    $('authLoading').hidden = !on;
    if (text) $('authLoading').textContent = text;
    $('loginSubmit').disabled = on;
    var rs = $('registerSubmit'); if (rs) rs.disabled = on;
  }
  function applyLoginResult(r) {
    if (r.error || !r.data) {
      showAuthError((r.data && r.data.error) || (r.error && r.error.message) || '登录失败');
      return false;
    }
    if (r.data.ok === false) { showAuthError(r.data.error || '登录失败'); return false; }
    state.auth = {
      token: r.data.token || getToken(),
      role: r.data.role || 'sub',
      nickname: r.data.nickname || '',
      displayName: r.data.displayName || ''
    };
    saveToken(state.auth.token);
    showAuthError('');
    return true;
  }
  function doLogin() {
    var nickname = $('loginNickname').value.trim();
    var password = $('loginPassword').value;
    if (!nickname || !password) { showAuthError('请输入账号和密码'); return; }
    setAuthLoading(true, '正在登录…');
    rpc('api_login', { p_nickname: nickname, p_password: password }).then(function (r) {
      setAuthLoading(false);
      if (!applyLoginResult(r)) return;
      // 独立后台只允许管理员账号进入
      if (state.auth.role !== 'admin') {
        rpc('api_logout', { p_token: state.auth.token });
        clearAuth();
        showAuthError('该账号不是管理员，无权进入后台');
        return;
      }
      $('authOverlay').hidden = true;
      enterApp(true);
    });
  }
  function doLogout() {
    var token = state.auth.token;
    clearAuth();
    closeDrawer();
    if (token) rpc('api_logout', { p_token: token });
    $('authOverlay').hidden = !isAdminRoute();
  }

  /* ---------- 账号管理（仅管理员） ---------- */
  var accountCache = [];      // 仅内存保存，明文密码不写入任何本地存储
  var revealPwdMap = {};      // nickname -> true 表示该行显示明文

  function fmtAccountTime(v) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function randomPassword() {
    var chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    var s = '';
    for (var i = 0; i < 10; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
  }
  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制：' + text); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制：' + text); }
    catch (e) { toast('复制失败，请手动记录：' + text); }
    document.body.removeChild(ta);
  }
  function loadAccounts() {
    if (!isAdmin()) { toast('无权查看账号列表'); return; }
    rpc('api_list_accounts', { p_token: state.auth.token }).then(function (r) {
      if (r.error || !r.data || r.data.ok === false) {
        toast((r.data && r.data.error) || '加载账号失败');
        return;
      }
      accountCache = r.data.accounts || [];
      if ($('revealAllPwd').checked) accountCache.forEach(function (a) { revealPwdMap[a.nickname] = true; });
      renderAccountStats(r.data.stats || {});
      renderAccountList(accountCache);
    });
  }
  function renderAccountStats(s) {
    var box = $('accountStats');
    box.innerHTML = '';
    box.hidden = false;
    [['总人数', s.total || 0], ['管理员', s.admin || 0], ['子账号', s.sub || 0], ['启用中', s.active || 0], ['已禁用', s.disabled || 0]].forEach(function (it) {
      var cell = el('div', 'account-stat');
      cell.appendChild(el('strong', '', String(it[1])));
      cell.appendChild(el('span', '', it[0]));
      box.appendChild(cell);
    });
    if (s.lastRegisteredAt) box.appendChild(el('div', 'account-stat-note', '最近注册：' + fmtAccountTime(s.lastRegisteredAt)));
  }
  function renderAccountList(accounts) {
    var box = $('accountList');
    box.innerHTML = '';
    box.hidden = false;
    if (!accounts.length) { box.appendChild(el('div', 'account-empty', '暂无注册账号')); return; }
    accounts.forEach(function (a) {
      var item = el('div', 'account-item');
      var top = el('div', 'account-item-top');
      top.appendChild(el('span', 'account-item-nick', a.nickname));
      top.appendChild(el('span', 'account-tag' + (a.role === 'admin' ? ' admin' : ''), a.role === 'admin' ? '管理员' : '子账号'));
      if (a.status === 'disabled') top.appendChild(el('span', 'account-tag disabled', '已禁用'));
      if (a.displayName) top.appendChild(el('span', '', '· ' + a.displayName));
      item.appendChild(top);

      item.appendChild(el('div', 'account-item-meta',
        '注册：' + fmtAccountTime(a.createdAt) + '　最后登录：' + fmtAccountTime(a.lastLoginAt)));

      /* 密码行：默认掩码，管理员可自行显示/隐藏/复制 */
      var pwdRow = el('div', 'account-pwd-row');
      pwdRow.appendChild(el('span', 'account-pwd-label', '密码'));
      var shown = !!revealPwdMap[a.nickname];
      var hasPwd = !!a.password;
      var pwdVal = el('span', 'account-pwd' + (shown && hasPwd ? '' : ' masked'),
        !hasPwd ? '未留存（初始化凭据不写入系统）' : (shown ? a.password : '••••••••'));
      pwdRow.appendChild(pwdVal);
      if (hasPwd) {
        var toggle = el('button', 'mini-btn', shown ? '隐藏' : '显示');
        toggle.type = 'button';
        toggle.addEventListener('click', function () {
          revealPwdMap[a.nickname] = !revealPwdMap[a.nickname];
          renderAccountList(accountCache);
        });
        pwdRow.appendChild(toggle);
        var copyBtn = el('button', 'mini-btn', '复制');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', function () { copyText(a.password); });
        pwdRow.appendChild(copyBtn);
      }
      item.appendChild(pwdRow);

      var actions = el('div', 'account-item-actions');
      var isMain = a.nickname === 'ggsl0205';
      if (!isMain) {
        var roleBtn = el('button', 'mini-btn', a.role === 'admin' ? '降为子账号' : '设为管理员');
        roleBtn.type = 'button';
        roleBtn.addEventListener('click', function () {
          rpc('api_set_account', {
            p_token: state.auth.token, p_target_nickname: a.nickname,
            p_role: a.role === 'admin' ? 'sub' : 'admin', p_status: a.status
          }).then(function (r) {
            if (r.data && r.data.ok) { toast('角色已更新'); loadAccounts(); }
            else toast((r.data && r.data.error) || '操作失败');
          });
        });
        actions.appendChild(roleBtn);
        var statusBtn = el('button', 'mini-btn', a.status === 'active' ? '禁用' : '启用');
        statusBtn.type = 'button';
        statusBtn.addEventListener('click', function () {
          rpc('api_set_account', {
            p_token: state.auth.token, p_target_nickname: a.nickname,
            p_role: a.role, p_status: a.status === 'active' ? 'disabled' : 'active'
          }).then(function (r) {
            if (r.data && r.data.ok) { toast('状态已更新'); loadAccounts(); }
            else toast((r.data && r.data.error) || '操作失败');
          });
        });
        actions.appendChild(statusBtn);
      }
      var newPwdInput = el('input');
      newPwdInput.type = 'text';
      newPwdInput.placeholder = '输入新密码(≥6位)';
      newPwdInput.maxLength = 40;
      actions.appendChild(newPwdInput);
      var genBtn = el('button', 'mini-btn', '随机');
      genBtn.type = 'button';
      genBtn.addEventListener('click', function () { newPwdInput.value = randomPassword(); });
      actions.appendChild(genBtn);
      var resetBtn = el('button', 'mini-btn', '重置密码');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        var pwd = newPwdInput.value.trim();
        if (pwd.length < 6) { toast('密码至少6位'); return; }
        rpc('api_reset_password', {
          p_token: state.auth.token, p_target_nickname: a.nickname, p_new: pwd
        }).then(function (r) {
          if (r.data && r.data.ok) {
            revealPwdMap[a.nickname] = true;
            toast('密码已重置为：' + (r.data.password || pwd) + '，该账号需重新登录');
            newPwdInput.value = '';
            loadAccounts();
          } else toast((r.data && r.data.error) || '操作失败');
        });
      });
      actions.appendChild(resetBtn);
      item.appendChild(actions);
      if (isMain) item.appendChild(el('div', 'account-item-meta', '主管理员：角色与状态受保护，密码可重置'));
      box.appendChild(item);
    });
  }

  /* ---------- 修改密码 ---------- */
  function openPwdModal() {
    $('pwdOld').value = ''; $('pwdNew').value = ''; $('pwdNew2').value = '';
    $('pwdModal').hidden = false; $('pwdModalMask').hidden = false;
  }
  function closePwdModal() { $('pwdModal').hidden = true; $('pwdModalMask').hidden = true; }
  function doChangePassword() {
    var oldPwd = $('pwdOld').value, newPwd = $('pwdNew').value, newPwd2 = $('pwdNew2').value;
    if (!oldPwd || !newPwd) { toast('请填写完整'); return; }
    if (newPwd !== newPwd2) { toast('两次输入的新密码不一致'); return; }
    if (newPwd.length < 6) { toast('新密码至少6位'); return; }
    rpc('api_change_password', {
      p_token: state.auth.token, p_old: oldPwd, p_new: newPwd
    }).then(function (r) {
      if (r.data && r.data.ok) { closePwdModal(); toast('密码已修改'); }
      else toast((r.data && r.data.error) || (r.error && r.error.message) || '修改失败');
    });
  }

  /* ---------- 进入应用 ---------- */
  function enterApp(forceReload) {
    applyAuthView();
    setAuthLoading(true, '正在加载配置…');
    loadConfigFromCloud().then(function (r) {
      setAuthLoading(false);
      if (r.error) {
        var failMsg = r.error.message || '未知错误';
        toast('加载配置失败：' + failMsg);
        showLoadBanner('配置加载失败：' + failMsg, function () { enterApp(forceReload); });
        return;
      }
      hideLoadBanner();
      var cfg = r.config;
      state.config = cfg;
      state.draft = clone(cfg);
      persistConfig(cfg);
      applyConfig(cfg);
      refreshAllIconPickers();
      $('authOverlay').hidden = true;
      // 管理员登录后自动进入后台管理界面
      if (isAdmin() && forceReload) openDrawer();
      var m = location.hash.match(/^#\/sub\/(.+)$/);
      if (m) showSubView(decodeURIComponent(m[1]));
    });
  }
  function applyPublicConfig(cfg) {
    state.config = cfg;
    state.draft = clone(cfg);
    persistConfig(cfg);
    applyConfig(cfg);
    refreshAllIconPickers();
    $('authOverlay').hidden = true;
    $('settingsFab').hidden = true;
    $('subManageBtn').hidden = true;
    $('accountBar').hidden = true;
    $('accountCard').hidden = true;
    $('userBar').hidden = true;
    var m = location.hash.match(/^#\/sub\/(.+)$/);
    if (m) showSubView(decodeURIComponent(m[1]));
  }
  function enterPublicApp(quiet) {
    var tries = 0;
    function load() {
      loadConfigFromCloud().then(function (r) {
        if (r.error) {
          var msg = r.error.message || '未知错误';
          if (!quiet) {
            // 先用本地缓存/默认配置渲染，保证页面始终能打开
            toast('公开配置读取失败：' + msg + '（当前显示本机缓存）');
            showLoadBanner('配置读取失败：' + msg + '，当前显示本机缓存', function () { tries = 0; load(); });
          }
          if (tries < 2) {
            tries++;
            setTimeout(load, tries === 1 ? 3000 : 6000);
          }
          return;
        }
        hideLoadBanner();
        applyPublicConfig(r.config);
      });
    }
    load();
  }

  function restoreSession() {
    var token = getToken();
    if (!token) { applyAuthView(); return; }
    setAuthLoading(true, '正在验证登录状态…');
    rpc('api_me', { p_token: token }).then(function (r) {
      setAuthLoading(false);
      if (r.error || !r.data || r.data.ok === false) {
        saveToken('');
        applyAuthView();
        return;
      }
      state.auth = {
        token: token,
        role: r.data.role || 'sub',
        nickname: r.data.nickname || '',
        displayName: r.data.displayName || ''
      };
      // 管理后台仅接受管理员会话
      if (state.auth.role !== 'admin') {
        rpc('api_logout', { p_token: token });
        saveToken('');
        state.auth = { token: '', role: '', nickname: '', displayName: '' };
        applyAuthView();
        showAuthError('该账号不是管理员，无权进入后台');
        return;
      }
      enterApp(false);
    });
  }

  function bindEvents() {
    // 认证
    $('loginForm').addEventListener('submit', function (e) { e.preventDefault(); doLogin(); });
    // 注册入口已移除；管理员只在 #/admin 登录。
    // 账号与密码（用户栏对所有登录用户可见）
    $('logoutBtn').addEventListener('click', doLogout);
    $('userLogoutBtn').addEventListener('click', doLogout);
    $('changePwdBtn').addEventListener('click', openPwdModal);
    $('userPwdBtn').addEventListener('click', openPwdModal);
    $('pwdModalClose').addEventListener('click', closePwdModal);
    $('pwdModalMask').addEventListener('click', closePwdModal);
    $('pwdCancelBtn').addEventListener('click', closePwdModal);
    $('pwdSaveBtn').addEventListener('click', doChangePassword);
    $('loadAccountsBtn').addEventListener('click', loadAccounts);
    $('refreshVisitStats').addEventListener('click', loadVisitStats);
    $('visitRange').addEventListener('change', loadVisitStats);
    $('revealAllPwd').addEventListener('change', function () {
      var show = this.checked;
      revealPwdMap = {};
      if (show) accountCache.forEach(function (a) { revealPwdMap[a.nickname] = true; });
      renderAccountList(accountCache);
    });

    $('commandPasteBtn').addEventListener('click', function(){
      if(navigator.clipboard && navigator.clipboard.readText){ navigator.clipboard.readText().then(function(t){ $('commandInput').value=t; toast('已粘贴'); }).catch(function(){ $('commandInput').focus(); toast('请长按输入框粘贴'); }); }
      else { $('commandInput').focus(); toast('请长按输入框粘贴'); }
    });
    $('commandClearBtn').addEventListener('click', function(){ $('commandInput').value=''; $('commandResult').hidden=true; });
    $('settingsFab').addEventListener('click', openDrawer);
    $('drawerClose').addEventListener('click', closeDrawer);
    $('drawerMask').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', saveConfig);
    $('hero').addEventListener('dblclick', openDrawer);

    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { switchTab(this.dataset.tab); });
    }
    bindColorSwatches('entryBorderSwatches', 'entryBorderColor', 'entryBorderEnabled');
    bindColorSwatches('childBorderSwatches', 'childBorderColor', 'childBorderEnabled');
    bindColorSwatches('cmdEntryBorderSwatches', 'cmdEntryBorderColor', 'cmdEntryBorderEnabled');

    var secCols = $('sectionColumnsControl').querySelectorAll('button');
    for (var sc = 0; sc < secCols.length; sc++) {
      secCols[sc].addEventListener('click', function () {
        setSeg('sectionColumnsControl', this.dataset.value);
      });
    }
    $('addSectionBtn').addEventListener('click', function () { openSectionModal(-1); });
    $('sectionModalClose').addEventListener('click', closeSectionModal);
    $('sectionModalMask').addEventListener('click', closeSectionModal);
    $('sectionCancelBtn').addEventListener('click', closeSectionModal);
    $('sectionSaveBtn').addEventListener('click', saveSectionModal);

    $('entryModalClose').addEventListener('click', closeEntryModal);
    $('entryModalMask').addEventListener('click', closeEntryModal);
    $('entryCancelBtn').addEventListener('click', closeEntryModal);
    $('entrySaveBtn').addEventListener('click', saveEntryModal);
    $('entryDeleteBtn').addEventListener('click', deleteEntryFromModal);
    var actBtns = $('entryActionControl').querySelectorAll('button');
    for (var j = 0; j < actBtns.length; j++) {
      actBtns[j].addEventListener('click', function () {
        state.entryAction = this.dataset.value;
        setSeg('entryActionControl', state.entryAction);
        updateEntryActionUI();
      });
    }
    $('addChildBtn').addEventListener('click', function () { openChildModal(-1); });

    // 口令板块（独立板块）
    $('addCommandLinkBtn').addEventListener('click', function () { openCommandEntryModal(-1); });
    $('commandEntryModalClose').addEventListener('click', closeCommandEntryModal);
    $('commandEntryModalMask').addEventListener('click', closeCommandEntryModal);
    $('cmdEntryCancelBtn').addEventListener('click', closeCommandEntryModal);
    $('cmdEntrySaveBtn').addEventListener('click', saveCommandEntryModal);
    bindText('cfgCommandBoardName', function (v) { state.draft.commandBoard.name = v || '口令解析'; applyConfig(state.draft); });
    bindText('cfgCommandBoardIcon', function (v) { state.draft.commandBoard.icon = v || '📋'; applyConfig(state.draft); });
    $('cfgCommandBoardEnabled').addEventListener('change', function () {
      state.draft.commandBoard.enabled = this.checked; applyConfig(state.draft);
    });
    var cmdCols = $('commandBoardColumnsControl').querySelectorAll('button');
    for (var cc = 0; cc < cmdCols.length; cc++) {
      cmdCols[cc].addEventListener('click', function () {
        setSeg('commandBoardColumnsControl', this.dataset.value);
        state.draft.commandBoard.columns = parseInt(this.dataset.value, 10) || 0;
        applyConfig(state.draft);
      });
    }

    $('childModalClose').addEventListener('click', closeChildModal);
    $('childModalMask').addEventListener('click', closeChildModal);
    $('childCancelBtn').addEventListener('click', closeChildModal);
    $('childSaveBtn').addEventListener('click', saveChildModal);

    // 子界面
    $('subBackBtn').addEventListener('click', function () { history.back(); });
    $('subManageBtn').addEventListener('click', function () {
      if (!isAdmin()) { toast('只有管理员可以管理入口'); return; }
      var found = findEntryById(state.currentEntryId);
      if (!found) { toast('该入口不存在'); return; }
      state.config = clone(state.config);
      openEntryModal(found.si, found.ei, true);
    });

    // 外观
    bindText('cfgShopName', function (v) { state.draft.shopName = v; });
    bindText('cfgShopSubtitle', function (v) { state.draft.shopSubtitle = v; });
    bindText('cfgFooterText', function (v) { state.draft.footerText = v; });
    // 多条公告：新增 / 排序 / 删除 / 编辑均在 renderAnnouncementList 内绑定
    $('addAnnouncementBtn').addEventListener('click', addAnnouncement);
    $('collapseAllBoardsBtn').addEventListener('click', function () {
      (state.draft.sections || []).forEach(function (x) { state.collapsedBoards[x.id] = true; });
      renderSectionList(); toast('已收起全部板块');
    });
    $('expandAllBoardsBtn').addEventListener('click', function () {
      state.collapsedBoards = {}; renderSectionList(); toast('已展开全部板块');
    });
    $('cfgCommandLinks').addEventListener('change', function(){
      try {
        var parsed=JSON.parse(this.value || '[]'); if(!Array.isArray(parsed)) throw new Error('必须是数组');
        state.draft.commandLinks = normalizeCommandLinks(parsed);
        renderCommandActions(state.draft); refreshCommandBoardManager(); toast('口令入口配置已载入');
      }
      catch(e){ toast('口令入口 JSON 格式错误：'+e.message); }
    });
    bindText('cfgBgImage', function (v) { state.draft.background.image = v || DEFAULT_BG; });
    bindText('cfgBgColor', function (v) { if (/^#[0-9a-f]{6}$/i.test(v)) { state.draft.background.color = v; $('cfgBgColorPicker').value = v; } });
    bindText('cfgPrimary', function (v) { if (/^#[0-9a-f]{6}$/i.test(v)) { state.draft.primary = v; $('cfgPrimaryPicker').value = v; $('primaryColorValue').textContent = v; } });

    $('cfgBgColorPicker').addEventListener('input', function () {
      state.draft.background.color = this.value; $('cfgBgColor').value = this.value; applyPreview();
    });
    $('cfgPrimaryPicker').addEventListener('input', function () {
      state.draft.primary = this.value; $('cfgPrimary').value = this.value; $('primaryColorValue').textContent = this.value; applyPreview();
    });
    $('cfgBgOverlay').addEventListener('input', function () {
      state.draft.background.overlay = parseInt(this.value, 10); $('bgOverlayValue').textContent = this.value + '%'; applyPreview();
    });
    $('cfgBgBlur').addEventListener('input', function () {
      state.draft.background.blur = parseInt(this.value, 10); $('bgBlurValue').textContent = this.value + 'px'; applyPreview();
    });
    $('cfgRadius').addEventListener('input', function () {
      state.draft.radius = parseInt(this.value, 10); $('radiusValue').textContent = this.value + 'px'; applyPreview();
    });

    var defCols = $('defaultColumnsControl').querySelectorAll('button');
    for (var c = 0; c < defCols.length; c++) {
      defCols[c].addEventListener('click', function () {
        state.draft.defaultColumns = parseInt(this.dataset.value, 10);
        setSeg('defaultColumnsControl', state.draft.defaultColumns);
        applyPreview();
      });
    }

    var segs = $('bgTypeControl').querySelectorAll('button');
    for (var s = 0; s < segs.length; s++) {
      segs[s].addEventListener('click', function () {
        state.draft.background.type = this.dataset.value;
        setSeg('bgTypeControl', this.dataset.value);
        $('bgImageGroup').hidden = this.dataset.value !== 'image';
        $('bgColorGroup').hidden = this.dataset.value !== 'color';
        applyPreview();
      });
    }

    $('cfgLogoUrl').addEventListener('input', function () {
      var v = this.value.trim(); state.draft.logo = v;
      $('logoPreview').hidden = !v; if (v) $('logoPreviewImg').src = v; applyPreview();
    });
    $('cfgLogoFile').addEventListener('change', function () {
      var self = this;
      readImage(this.files[0], function (data) {
        state.draft.logo = data; $('logoPreview').hidden = false; $('logoPreviewImg').src = data;
        $('cfgLogoUrl').value = ''; applyPreview(); toast('Logo 已设置'); self.value = '';
      });
    });
    $('clearLogoBtn').addEventListener('click', function () {
      state.draft.logo = ''; $('cfgLogoUrl').value = ''; $('logoPreview').hidden = true; applyPreview(); toast('已恢复文字店名');
    });
    $('cfgBgFile').addEventListener('change', function () {
      var self = this;
      readImage(this.files[0], function (data) {
        state.draft.background.type = 'image'; state.draft.background.image = data;
        setSeg('bgTypeControl', 'image'); $('bgImageGroup').hidden = false; $('bgColorGroup').hidden = true;
        $('cfgBgImage').value = ''; applyPreview(); toast('背景图片已设置'); self.value = '';
      });
    });
    $('useDefaultBgBtn').addEventListener('click', function () {
      state.draft.background.type = 'image'; state.draft.background.image = DEFAULT_BG;
      setSeg('bgTypeControl', 'image'); $('bgImageGroup').hidden = false; $('bgColorGroup').hidden = true;
      $('cfgBgImage').value = ''; applyPreview(); toast('已恢复默认背景');
    });
    $('convertEntryUrlBtn').addEventListener('click', function(){ convertUrlField('entryUrl'); });
    $('convertChildUrlBtn').addEventListener('click', function(){ convertUrlField('childUrl'); });
    $('entryUrl').addEventListener('blur', function(){ var n=normalizeTaobaoAppUrl(this.value); if(n!==this.value.trim()) this.value=n; });
    $('childUrl').addEventListener('blur', function(){ var n=normalizeTaobaoAppUrl(this.value); if(n!==this.value.trim()) this.value=n; });
    $('entryIconFile').addEventListener('change', function () {
      var self = this;
      readImage(this.files[0], function (data) { $('entryIcon').value = data; self.value = ''; });
    });
    $('childIconFile').addEventListener('change', function () {
      var self = this;
      readImage(this.files[0], function (data) { $('childIcon').value = data; self.value = ''; });
    });
    // 图标库：上传 / 保存
    var iconLibFile = $('iconLibFile');
    if (iconLibFile) iconLibFile.addEventListener('change', function () {
      uploadIconsToLib(this.files);
      this.value = '';
    });
    var saveIconLibBtn = $('saveIconLibBtn');
    if (saveIconLibBtn) saveIconLibBtn.addEventListener('click', saveIconLibrary);

    $('exportBtn').addEventListener('click', exportConfig);
    var publishCard = buildPublishCard();
    var exportCard = $('exportBtn').closest ? $('exportBtn').closest('.data-card') : null;
    if (exportCard && exportCard.parentNode) exportCard.parentNode.insertBefore(publishCard, exportCard);
    var saveGhTokenBtn = $('saveGhTokenBtn');
    if (saveGhTokenBtn) saveGhTokenBtn.addEventListener('click', function () {
      var v = ($('ghTokenInput').value || '').trim();
      if (!v) { toast('请先在输入框粘贴发布令牌'); return; }
      ghSetToken(v); toast('发布令牌已保存到本机浏览器'); setTimeout(function () { location.reload(); }, 600);
    });
    var clearGhTokenBtn = $('clearGhTokenBtn');
    if (clearGhTokenBtn) clearGhTokenBtn.addEventListener('click', function () {
      ghSetToken(''); toast('发布令牌已清除'); setTimeout(function () { location.reload(); }, 600);
    });
    var publishLiveBtn = $('publishLiveBtn');
    if (publishLiveBtn) publishLiveBtn.addEventListener('click', function () {
      if (!window.confirm('确定把当前已保存的配置发布到线上吗？\n所有访客约 1 分钟内会看到最新改动。')) return;
      var btn = this, statusNode = $('publishStatus');
      btn.disabled = true; btn.textContent = '发布中…'; if (statusNode) statusNode.textContent = '';
      publishConfigLive(function (msg) { if (statusNode) statusNode.textContent = msg; }).then(function () {
        toast('发布成功'); if (statusNode) statusNode.textContent = '发布成功，约 1 分钟内生效';
      }).catch(function (err) {
        var msg = (err && err.message) ? err.message : String(err);
        if (statusNode) statusNode.textContent = '发布失败：' + msg;
        toast('发布失败：' + msg);
      }).then(function () { btn.disabled = false; btn.textContent = '一键发布到线上'; });
    });
    $('importFile').addEventListener('change', function () { importConfig(this.files[0]); this.value = ''; });
    $('resetBtn').addEventListener('click', function () {
      if (!window.confirm('确定恢复默认配置吗？当前未保存的修改将丢失。')) return;
      state.draft = defaultConfig();
      syncFormFromConfig(state.draft); applyConfig(state.draft);
      toast('已恢复默认，点击保存后生效');
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('commandEntryModal').hidden) closeCommandEntryModal();
      else if (!$('childModal').hidden) closeChildModal();
      else if (!$('entryModal').hidden) closeEntryModal();
      else if (!$('sectionModal').hidden) closeSectionModal();
      else if (!$('drawer').hidden) closeDrawer();
    });

    function routeFromLocation() {
      if (isAdminRoute()) { applyAuthView(); if (!state.auth.token) $('authOverlay').hidden=false; else enterApp(false); return; }
      if (state.auth.role === 'admin') { clearAuth(); }
      applyAuthView();
      var m = location.hash.match(/^#\/sub\/(.+)$/);
      if (m) showSubView(decodeURIComponent(m[1]));
      else goHome();
      if (!state.auth.token) enterPublicApp();
    }
    window.addEventListener('popstate', routeFromLocation);
    window.addEventListener('hashchange', routeFromLocation);
    // 访客切回标签页 / 从往返缓存恢复时，重新读取本地存储，避免停留在旧内容
    function refreshPublicIfStale() {
      if (document.hidden || isAdminRoute() || state.auth.token) return;
      enterPublicApp(true);
    }
    document.addEventListener('visibilitychange', refreshPublicIfStale);
    window.addEventListener('pageshow', function (e) { if (e.persisted) refreshPublicIfStale(); });
  }

  /* ---------- 启动 ---------- */
  // 旧缓存 HTML 与新 app.js 混用时，页面元素会缺失导致事件绑定失败；先校验构建号并强制拉新页面
  function htmlBuildMatches() {
    var meta = document.querySelector('meta[name="app-build"]');
    return !!(meta && meta.getAttribute('content') === APP_VERSION);
  }
  function reloadFreshOnce() {
    if (typeof window.__navForceReload === 'function') return window.__navForceReload();
    // 旧版 HTML 没有守护脚本时，这里自带时间戳刷新，绕过旧缓存
    var KEY = '__nav_html_reload_at';
    try {
      var last = Number(sessionStorage.getItem(KEY) || 0);
      if (Date.now() - last < 8000) return false;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {}
    var sep = location.search ? '&' : '?';
    location.replace(location.pathname + location.search + sep + '_fv=' + Date.now() + location.hash);
    return true;
  }
  function init() {
    if (!htmlBuildMatches() && reloadFreshOnce()) {
      if (typeof window.__navShowFallback === 'function') window.__navShowFallback('正在更新到最新版本…');
      return;
    }
    // 普通用户默认直接浏览；管理员通过 #/admin 独立入口登录。
    state.config = window.LOCAL_CONFIG ? clone(window.LOCAL_CONFIG) : (loadLocalCache() || defaultConfig());
    state.draft = clone(state.config);
    renderIconPicker('emojiPicker', 'entryIcon');
    renderIconPicker('sectionEmojiPicker', 'sectionIcon');
    renderIconPicker('childEmojiPicker', 'childIcon');
    bindEvents();
    recordPageVisit();
    applyConfig(state.config);
    applyAuthView();
    // 普通入口匿名读取公开配置；管理员入口验证已有会话或显示登录框。
    if (isAdminRoute()) restoreSession();
    else { state.auth = { token: '', role: '', nickname: '', displayName: '' }; applyAuthView(); enterPublicApp(); }
    window.__navReady = true;
  }
  function safeInit() {
    try { init(); }
    catch (e) {
      if (typeof window.__navShowFallback === 'function') window.__navShowFallback('初始化失败：' + ((e && e.message) || e));
      else throw e;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', safeInit);
  else safeInit();
})();
