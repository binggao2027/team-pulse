/* 团队进展同频 · 云端协作版 —— 由 team-pulse 搭建师生成，品牌信息见 config.js */
(function () {
  'use strict';

  // 全部可定制信息来自构建时生成的 config.js
  var CFG = window.TEAM_CONFIG || {};

  // 模块开关：由搭建师按场景预设生成，关闭的模块直接从界面移除
  (function () {
    var md = CFG.modules || {};
    var b = document.body;
    if (md.ai === false) b.classList.add('tp-no-ai');
    if (md.shareImage === false) b.classList.add('tp-no-shareimg');
    if (md.shareLink === false) b.classList.add('tp-no-sharelink');
    if (md.reminderPanel === false) b.classList.add('tp-no-reminder');
  })();

  // ---------- 云端配置（来自 config.js，publishableKey 可公开） ----------
  var W = CFG.workspace || {};
  var PUBLIC_CONFIG = {
    endpoint: W.endpoint || location.origin,
    oauthRelayBaseUrl: W.oauthRelayBaseUrl || 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: W.publishableKey || ''
  };

  if (!window.WorkBuddyCloud) {
    document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif">SDK 加载失败，请检查网络后刷新。</div>';
    return;
  }
  var cloud = WorkBuddyCloud.createWorkBuddyCloud({
    endpoint: PUBLIC_CONFIG.endpoint,
    oauthRelayBaseUrl: PUBLIC_CONFIG.oauthRelayBaseUrl,
    publishableKey: PUBLIC_CONFIG.publishableKey
  });

  // ---------- 工具 ----------
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  // 截断长文，用作标题里的对象名
  function shortText(s, n) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
  }
  function dayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function parseDay(s) {
    var p = String(s).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function fmtTime(v) {
    if (!v) return '';
    var d = new Date(v);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDT(v) {
    if (!v) return '—';
    var d = new Date(v);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  // 统一存成「那一天 0 点」的 ISO，起止日期只保留到天
  function dayStartISO(v) {
    var d = v ? new Date(v) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).toISOString();
  }
  function fmtDayStr(v) {
    if (!v) return '—';
    var d = parseDay(String(v).slice(0, 10));
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function toLocalInput(v) {    if (!v) return '';
    var d = new Date(v);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2400);
  }
  function avatarText(name) { return (name || '?').trim().slice(0, 1).toUpperCase(); }

  // ---------- 状态 ----------
  var S = {
    me: null,
    entries: [],
    projects: [],
    updates: [],
    dailyItems: [],
    comments: [],
    likes: [],
    people: [],          // 同事名单（云端），换手机时点名字即可，不用重新打字
    model: null,
    filterAuthor: null,
    selectedDay: dayStr(),
    commentTarget: null,
    aiBusy: false,
    folded: {},          // 单条持续项目的收起状态：{ 项目id: true }
    dt: { start: null, due: null, dueEdit: null },  // 自绘日期选择器的值
    projVisible: [],     // 新项目可见范围（空=所有人）
    itemVisible: []      // 今日其他工作可见范围（空=所有人）
  };

  // 快捷反馈符号（不想打字时直接点）
  var QUICK = [
    { e: '👍', t: '认可' },
    { e: '🤝', t: '配合' },
    { e: '👏', t: '做得好' },
    { e: '💪', t: '加油' },
    { e: '🎉', t: '恭喜' }
  ];

  function loadMe() {
    var me = null;
    try { me = JSON.parse(localStorage.getItem('pod_me') || 'null'); } catch (e) { me = null; }
    return me;
  }
  function saveMe(me) {
    if (me && NAME_ALIAS[me.name]) me.name = NAME_ALIAS[me.name];
    localStorage.setItem('pod_me', JSON.stringify(me));
  }
  function authorKey(name) { return String(name || '').trim().toLowerCase(); }

  // ---------- 同事名单：跨设备只点不写 ----------
  function nameOfKey(k) {
    k = String(k || '');
    var p = (S.people || []).filter(function (x) { return x.author_key === k; })[0];
    if (p && p.name) return p.name;
    var cand = S.entries.concat(S.projects, S.dailyItems).filter(function (x) { return x.author_key === k; })[0];
    return cand ? cand.author_name : k;
  }
  // jsonb 字段在个别环境下会以字符串返回，统一兜成数组，避免渲染中断
  function histOf(p) {
    var h = p && p.deadline_history;
    if (Array.isArray(h)) return h;
    if (typeof h === 'string') {
      try { var a = JSON.parse(h); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    return [];
  }
  // 名单：云端人员表 + 现有数据里的作者，按姓名去重

  function knownPeople() {
    var map = {};
    (S.people || []).forEach(function (p) {
      if (!p.author_key || !p.name) return;
      map[p.author_key] = { key: p.author_key, name: p.name, role: p.role || 'member' };
    });
    S.entries.concat(S.projects, S.dailyItems).forEach(function (x) {
      if (!x.author_key || !x.author_name) return;
      if (!map[x.author_key]) map[x.author_key] = { key: x.author_key, name: x.author_name, role: x.author_role || 'member' };
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-CN'); });
  }
  async function upsertPeople() {
    if (!S.me || !S.me.name) return;
    var key = authorKey(S.me.name);
    try {
      var exist = (S.people || []).filter(function (p) { return p.author_key === key; })[0];
      if (exist) {
        if (exist.name !== S.me.name || exist.role !== (S.me.role || 'member')) {
          await cloud.database.from('progress_people')
            .update({ name: S.me.name, role: S.me.role || 'member', updated_at: new Date().toISOString() })
            .eq('id', exist.id);
        }
      } else {
        await cloud.database.from('progress_people')
          .insert({ author_key: key, name: S.me.name, role: S.me.role || 'member' }).select();
      }
    } catch (e) { /* 名单同步失败不影响使用 */ }
  }

  // ---------- 可见范围：默认所有人，可只给指定的人看 ----------
  function visibleKeysOf(rec) {
    var v = String((rec && rec.visible_to) || 'all').trim();
    if (!v || v === 'all') return null;      // null = 所有人可见
    var arr = v.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    return arr.length ? arr : null;
  }
  function canSee(rec) {
    var keys = visibleKeysOf(rec);
    if (!keys) return true;
    if (!S.me || !S.me.name) return false;
    var me = authorKey(S.me.name);
    if (rec.author_key === me) return true;  // 自己的东西永远看得到
    return keys.indexOf(me) >= 0;
  }
  function visibleTagHtml(rec) {
    var keys = visibleKeysOf(rec);
    if (!keys) return '';
    return '<span class="vis-tag">仅 ' + esc(keys.map(nameOfKey).join('、')) + ' 可见</span>';
  }

  // ---------- 数据读取（单表失败不影响整页，保证改动期间前端照常可用） ----------
  var CACHE_KEY = 'pod_cache_v1';
  var loadRetryTimer = null;
  var loadFailStreak = 0;

  function cacheWrite() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        t: Date.now(),
        entries: S.entries, projects: S.projects, updates: S.updates,
        dailyItems: S.dailyItems, comments: S.comments, likes: S.likes, people: S.people
      }));
    } catch (e) { /* 容量超限忽略 */ }
  }
  function cacheRead() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!c) return false;
      S.entries = c.entries || [];
      S.projects = c.projects || [];
      S.updates = c.updates || [];
      S.dailyItems = c.dailyItems || [];
      S.comments = c.comments || [];
      S.likes = c.likes || [];
      S.people = c.people || [];
      return true;
    } catch (e) { return false; }
  }

  // 每一张表单独兜底：某张表报错或后端正在调整，只影响这一块，其他照常显示
  // 请求兜底超时：微信内置浏览器/弱网下 fetch 可能一直挂着不返回，
  // 会让页面永远停在空白状态。超时按失败处理，交给 loadAll 的重试与提示。
  function withTimeout(p, ms, label) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error('timeout:' + label));
      }, ms);
      Promise.resolve(p).then(function (v) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (done) return;
        done = true; clearTimeout(timer); reject(e);
      });
    });
  }

  async function readTable(name, run) {
    try {
      var res = await withTimeout(run(), 10000, name);
      if (res && res.error) throw res.error;
      return { ok: true, data: (res && res.data) || [] };
    } catch (err) {
      console.warn('[data] ' + name + ' 读取失败，沿用上一次的数据：', (err && err.message) || err);
      return { ok: false, data: null };
    }
  }

  async function loadAll() {
    var r = await Promise.all([
      readTable('entries', function () {
        return cloud.database.from('progress_entries')
          .select('*').order('day', { ascending: false }).order('updated_at', { ascending: false }).limit(1000);
      }),
      readTable('projects', function () {
        return cloud.database.from('progress_projects')
          .select('*').order('updated_at', { ascending: false }).limit(2000);
      }),
      readTable('comments', function () {
        return cloud.database.from('progress_comments')
          .select('*').order('created_at', { ascending: true }).limit(2000);
      }),
      readTable('likes', function () {
        return cloud.database.from('progress_likes').select('*').limit(3000);
      }),
      readTable('project_updates', function () {
        return cloud.database.from('progress_project_updates')
          .select('*').order('day', { ascending: false }).limit(3000);
      }),
      readTable('daily_items', function () {
        return cloud.database.from('progress_daily_items')
          .select('*').order('day', { ascending: false }).order('created_at', { ascending: true }).limit(3000);
      }),
      readTable('people', function () {
        return cloud.database.from('progress_people').select('*').limit(500);
      })
    ]);

    var failed = [];
    var names = ['entries', 'projects', 'comments', 'likes', 'updates', 'dailyItems', 'people'];
    var firstTime = !S.entries.length && !S.projects.length && !S.comments.length;

    r.forEach(function (res, i) {
      if (res.ok) S[names[i]] = res.data;
      else failed.push(names[i]);
    });

    // 一条都没读到（首次打开就失败）：用本机缓存先撑住页面
    if (firstTime && failed.length === r.length && cacheRead()) toast('当前显示的是本机缓存，稍后自动重试');

    // 建议数据兼容：早期挂在「人」上的统一折算到「当天其他工作」
    S.comments.forEach(function (x) {
      var k = String(x.target_key || '');
      if (k && k.indexOf('proj:') !== 0 && k.indexOf('entry:') !== 0 && k.indexOf('item:') !== 0) {
        x.target_key = ENTRY_TARGET(k, String(x.target_day || '').slice(0, 10));
      }
    });

    if (failed.length) {
      setDataBanner(failed.length === r.length
        ? '暂时没连上云端，正在自动重试；也可点「立即重试」'
        : '部分数据暂时没同步上（' + failed.length + ' 项），正在自动重试；你仍可正常查看和填写。', true);
    } else {
      setDataBanner('', false);
    }

    if (failed.length) {
      loadFailStreak++;
      // 最多自动重试 3 次，避免后端调整期间反复打请求
      if (loadFailStreak <= 3 && !loadRetryTimer) {
        loadRetryTimer = setTimeout(function () {
          loadRetryTimer = null;
          loadAll().then(renderAll).catch(function () {});
        }, 12000);
      }
    } else {
      loadFailStreak = 0;
    }
    if (!failed.length) cacheWrite();
    return failed.length === 0;
  }

  function setDataBanner(msg, show) {
    var el = $('data-banner');
    if (!el) return;
    if (!show) { el.hidden = true; return; }
    el.hidden = false;
    var txt = el.querySelector('span');
    if (txt) txt.textContent = msg;
  }

  // 某作者当前未结束的持续项目（每天挂载）
  function activeProjectsOf(authorKey) {
    return S.projects.filter(function (p) {
      return p.author_key === authorKey && p.status !== 'done' && canSee(p);
    }).sort(function (a, b) { return new Date(b.updated_at) - new Date(a.updated_at); });
  }
  // 某作者已完成的项目
  function doneProjectsOf(authorKey) {
    return S.projects.filter(function (p) {
      return p.author_key === authorKey && p.status === 'done' && canSee(p);
    }).sort(function (a, b) { return new Date(b.updated_at) - new Date(a.updated_at); });
  }
  // 某条建议的点赞
  function likesFor(commentId) {
    return S.likes.filter(function (l) { return l.comment_id === commentId; });
  }
  function myLikeFor(commentId) {
    if (!S.me) return null;
    var key = authorKey(S.me.name);
    return likesFor(commentId).filter(function (l) { return l.author_key === key; })[0] || null;
  }

  // 建议挂在「某个项目」「某条今日其他工作」上
  var PROJ_TARGET = function (id) { return 'proj:' + id; };
  var ITEM_TARGET = function (id) { return 'item:' + id; };
  var ENTRY_TARGET = function (key, day) { return 'entry:' + key + ':' + day; };
  function isProjTarget(k) { return String(k || '').indexOf('proj:') === 0; }
  function isStableTarget(k) { var s = String(k || ''); return s.indexOf('proj:') === 0 || s.indexOf('item:') === 0; }
  function projIdOfTarget(k) { return isProjTarget(k) ? +String(k).slice(5) : null; }

  // 顶层建议（回复通过 parent_id 挂在下面，不重复列出）
  function commentsFor(targetKey, day) {
    return S.comments.filter(function (c) {
      if (!c.target_key || c.parent_id) return false;
      if (c.target_key !== targetKey) return false;
      // 项目 / 条目的建议跨天保留；老格式「当天其他工作」只属于那一天
      if (isStableTarget(targetKey)) return true;
      return String(c.target_day || '').slice(0, 10) === day;
    }).sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
  }
  function repliesOf(parentId) {
    return S.comments.filter(function (c) {
      return c.parent_id && +c.parent_id === +parentId;
    }).sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
  }

  // 某人某天的「其他工作」条目（新版按条存；老数据回退到 entry.content）
  function dailyItemsOf(key, day) {
    return S.dailyItems.filter(function (u) {
      return u.author_key === key && String(u.day).slice(0, 10) === day && canSee(u);
    }).sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
  }

  // ---------- 身份（打开即用，按需填写，无需登录） ----------
  function updateMeAvatar() {
    var me = S.me;
    $('btn-me').textContent = me && me.name ? avatarText(me.name) : '＋';
    $('btn-me').title = me && me.name ? me.name + '（' + (me.role === 'boss' ? '管理者' : '员工') + '）' : '设置我的名字';
  }
  function syncIdentityFromInline() {
    var name = ($('me-name-inline').value || '').trim();
    if (!name) return false;
    S.me = { name: name, role: $('me-role-inline').value || 'member' };
    saveMe(S.me);
    updateMeAvatar();
    return true;
  }
  // 身份：已保存就收成一行，点「修改」再展开；展开后点「确定」才生效
  var identityEditing = false;
  var editingItemId = null;   // 正在修改的「今日其他工作」条目
  function renderIdentity() {
    var row = $('identity-row'), box = $('identity-saved');
    if (!row || !box) return;
    var pickWrap = $('identity-pick-wrap');
    var saved = !!(S.me && S.me.name);
    if (saved && !identityEditing) {
      row.hidden = true; box.hidden = false;
      if (pickWrap) pickWrap.hidden = true;
      $('identity-avatar').textContent = avatarText(S.me.name);
      $('identity-name').textContent = S.me.name;
      $('identity-role').textContent = S.me.role === 'boss' ? '管理者' : '员工';
      $('identity-tip').textContent = '要换人点右边「修改」';
    } else {
      row.hidden = false; box.hidden = true;
      $('identity-tip').textContent = saved ? '改完点「确定」' : '填完点「确定」，以后手机电脑都记住';
      $('me-name-inline').value = saved ? S.me.name : $('me-name-inline').value;
      $('me-role-inline').value = saved ? S.me.role : ($('me-role-inline').value || 'member');
      renderIdPick();
    }
  }
  // 名单：换手机、换电脑时点一下自己的名字，不用再打字
  function renderIdPick() {
    var box = $('identity-pick'), wrap = $('identity-pick-wrap'), row = $('identity-row');
    if (!box || !wrap) return;
    // 已经收起（显示「修改」那一行）时不要顶出来
    if (row && row.hidden) { wrap.hidden = true; box.innerHTML = ''; return; }
    var list = knownPeople();
    if (!list.length) { wrap.hidden = true; box.innerHTML = ''; return; }
    wrap.hidden = false;
    var cur = authorKey(($('me-name-inline').value || '').trim());
    box.innerHTML = list.map(function (p) {
      return '<button type="button" class="id-chip' + (p.key === cur ? ' on' : '') + '" data-idname="' + esc(p.name) +
        '" data-idrole="' + esc(p.role || 'member') + '">' + esc(p.name) + '</button>';
    }).join('');
  }
  $('identity-pick').addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-idname]') : null;
    if (!b) return;
    $('me-name-inline').value = b.getAttribute('data-idname');
    $('me-role-inline').value = b.getAttribute('data-idrole') || 'member';
    renderIdPick();
  });
  function commitIdentity() {
    if (!syncIdentityFromInline()) { toast('请先填写你的名字'); $('me-name-inline').focus(); return false; }
    identityEditing = false;
    renderIdentity();
    renderAll();
    // 把名字同步到云端名单，别人在手机上一眼就能选到你
    upsertPeople().then(function () { return loadAll(); }).then(function () { renderAll(); }).catch(function () {});
    toast('已记住：' + S.me.name);
    return true;
  }
  $('identity-edit').addEventListener('click', function () {
    identityEditing = true;
    renderIdentity();
    setTimeout(function () { $('me-name-inline').focus(); $('me-name-inline').select(); }, 40);
  });
  $('identity-confirm').addEventListener('click', commitIdentity);
  $('me-name-inline').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); commitIdentity(); }
  });
  $('me-role-inline').addEventListener('change', function () {
    if ($('me-name-inline').value.trim()) commitIdentity();
  });

  // ---------- 主界面 ----------
  function showShell() {
    $('shell').hidden = false;
    $('hero-date').textContent = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
    $('mine-date').textContent = dayStr();
    updateMeAvatar();
    applyProjectsCollapse();
    renderAll();
  }

  function renderAll() {
    var today = dayStr();
    var todayEntries = S.entries.filter(function (e) { return e.day === today; });
    var people = {};
    S.entries.forEach(function (e) { people[e.author_key] = e.author_name; });
    S.projects.forEach(function (p) { if (canSee(p)) people[p.author_key] = p.author_name; });
    S.dailyItems.forEach(function (i) { if (canSee(i)) people[i.author_key] = i.author_name; });
    if (S.me) people[authorKey(S.me.name)] = S.me.name;
    var total = Object.keys(people).length;

    // 今日已填报：当天真的写了内容（其他工作条目或项目进展）的人
    var filledKeys = {};
    todayEntries.forEach(function (e) { if ((e.content || '').trim()) filledKeys[e.author_key] = 1; });
    S.dailyItems.forEach(function (i) { if (String(i.day).slice(0, 10) === today) filledKeys[i.author_key] = 1; });
    S.updates.forEach(function (u) { if (String(u.day).slice(0, 10) === today) filledKeys[u.author_key] = 1; });
    var filledCount = Object.keys(filledKeys).length;

    $('ring-num').textContent = total ? (filledCount + '/' + total) : '—';
    var pct = total ? Math.round(filledCount / total * 100) : 0;
    $('ring-fill').style.strokeDashoffset = String(327 - 327 * pct / 100);

    var activeCount = S.projects.filter(function (p) { return p.status !== 'done' && canSee(p); }).length;
    var myKey = S.me ? authorKey(S.me.name) : null;
    var sugCount = myKey ? inboxComments().length : 0;

    $('stats').innerHTML =
      '<div class="stat"><b>' + activeCount + '</b><small>进行中项目</small></div>' +
      '<button type="button" class="stat stat-btn" id="stat-suggest"><b>' + sugCount + '</b><small>' +
      (myKey ? '给我的建议' : '今日建议') + '</small></button>';
    var sb = $('stat-suggest');
    if (sb) sb.addEventListener('click', function () {
      if (!myKey) { toast('先填写你的名字，才能查看给你的建议'); switchView('mine'); $('me-name-inline').focus(); return; }
      openComment('inbox:' + myKey, '给我的建议');
    });

    renderReminders(people, filledKeys);
    renderMembers(people, filledKeys);
    renderStream(todayEntries);
    renderCalendar();
    renderHistory();
    renderMine();
  }

  // ---------- 进度提醒：聚焦「我」的未完成任务 ----------
  function renderReminders(people, filledKeys) {
    var box = $('reminder-box');
    if (!box) return;
    var rows = [];
    var myKey = S.me ? authorKey(S.me.name) : null;
    var today = dayStr(new Date());

    // 0) 还没选身份：先用一条引导，避免提醒面板空空如也
    if (!myKey) {
      rows.push('<div class="rm-row"><span class="rm-ico warn">?</span>' +
        '<div class="rm-body"><b>先填一下你的名字</b>' +
        '<span class="rm-sub">填完才能看到「你自己」的未完成提醒</span></div>' +
        '<button type="button" class="rm-go" data-rm="mine">去填写</button></div>');
    }

    // 1) 我今天还没填工作日记
    if (myKey && !filledKeys[myKey]) {
      rows.push('<div class="rm-row"><span class="rm-ico warn">!</span>' +
        '<div class="rm-body"><b>你今天还没填工作日记</b>' +
        '<span class="rm-sub">花 1 分钟记一句，团队就能看到进展</span></div>' +
        '<button type="button" class="rm-go" data-rm="mine">去填写</button></div>');
    }

    // 2) 我的进行中项目：到期/超期预警 + 今天还没更新进展
    if (myKey) {
      var warnedIds = [];
      var warnings = [];
      S.projects.forEach(function (p) {
        if (p.author_key !== myKey || p.status === 'done') return;
        var n = p.due_at ? dayGap(p.due_at) : null;
        if (n !== null && n <= 3) { warnings.push({ p: p, n: n }); warnedIds.push(p.id); }
      });
      warnings.sort(function (a, b) { return a.n - b.n; });
      warnings.forEach(function (w) {
        var over = w.n < 0;
        var txt = over ? '「' + shortText(w.p.title, 14) + '」已超期 ' + (-w.n) + ' 天'
          : (w.n === 0 ? '「' + shortText(w.p.title, 14) + '」今天到期'
            : '「' + shortText(w.p.title, 14) + '」还有 ' + w.n + ' 天到期');
        rows.push('<div class="rm-row"><span class="rm-ico ' + (over ? 'over' : 'warn') + '">' +
          (over ? '×' : '!') + '</span><div class="rm-body"><b>' + esc(txt) + '</b>' +
          '<span class="rm-sub">' + (over ? '没做完可以更新进展，或修改预计结束日期' : '记得补一句最新进展') + '</span></div>' +
          '<button type="button" class="rm-go" data-rm="mine">去更新</button></div>');
      });

      // 今天还没更新进展的进行中项目（未完成任务）
      var noUpdate = [];
      S.projects.forEach(function (p) {
        if (p.author_key !== myKey || p.status === 'done') return;
        if (warnedIds.indexOf(p.id) >= 0) return;   // 已在上方到期提醒里出现，不重复
        var has = S.updates.some(function (u) {
          return u.project_id === p.id && String(u.day).slice(0, 10) === today && (u.content || '').trim();
        });
        if (!has) noUpdate.push(p);
      });
      if (noUpdate.length) {
        var titleTxt = noUpdate.slice(0, 2).map(function (p) { return '「' + shortText(p.title, 12) + '」'; }).join('');
        var moreTxt = noUpdate.length > 2 ? ' 等 ' + noUpdate.length + ' 个项目' : '';
        rows.push('<div class="rm-row"><span class="rm-ico warn">·</span>' +
          '<div class="rm-body"><b>今天还没更新进展：' + esc(titleTxt) + moreTxt + '</b>' +
          '<span class="rm-sub">持续项目的每天进展，团队都在看</span></div>' +
          '<button type="button" class="rm-go" data-rm="mine">去更新</button></div>');
      }
    }

    if (!rows.length) {
      rows.push('<div class="rm-empty">✓ 今天的进度都齐了，没有需要提醒的事</div>');
    } else {
      rows.unshift('<div class="rm-head"><b>待办提醒</b><span class="rm-count">' + rows.length + '</span></div>');
    }
    box.innerHTML = rows.join('');
    box.hidden = false;
  }

  function renderMembers(people, filledMap) {
    var doneKeys = Object.keys(filledMap || {});
    // 第一位固定「所有人」：一键回到全团队视图
    var html = '<div class="member member-all' + (!S.filterAuthor ? ' active' : '') +
      '" data-author="__all__" title="显示所有人"><div class="avatar">全</div><small>所有人</small></div>';
    Object.keys(people).forEach(function (k) {
      var done = doneKeys.indexOf(k) >= 0;
      var role = S.entries.filter(function (e) { return e.author_key === k; })
        .map(function (e) { return e.author_role; })[0] || '';
      var cls = 'member' + (done ? ' done' : '') + (role === 'boss' ? ' boss' : '') +
        (S.filterAuthor === k ? ' active' : '');
      html += '<div class="' + cls + '" data-author="' + esc(k) + '" title="' + esc(people[k]) + '">' +
        '<div class="avatar">' + esc(avatarText(people[k])) + '</div>' +
        '<small>' + esc(people[k]) + '</small></div>';
    });
    $('member-strip').innerHTML = html;
    Array.prototype.forEach.call($('member-strip').querySelectorAll('.member'), function (el) {
      el.addEventListener('click', function () {
        var k = el.getAttribute('data-author');
        if (k === '__all__') { S.filterAuthor = null; renderAll(); return; }
        S.filterAuthor = (S.filterAuthor === k) ? null : k;
        renderAll();
      });
    });
  }

  function planPercent(p) {
    if (p.status === 'done') return 100;
    if (!p.start_at || !p.due_at) return 0;
    // 只到「天」：从开始那天 0 点，到预计结束那天走完为止
    var a = parseDay(dayStr(new Date(p.start_at))).getTime();
    var b = parseDay(dayStr(new Date(p.due_at))).getTime() + 86400000;
    var now = Date.now();
    if (b <= a) return now >= b ? 100 : 0;
    return Math.max(0, Math.min(100, Math.round((now - a) / (b - a) * 100)));
  }

  // 项目每日进展
  function updatesOf(projectId) {
    return S.updates.filter(function (u) { return u.project_id === projectId; })
      .sort(function (a, b) { return String(b.day).localeCompare(String(a.day)); });
  }
  function updateOfDay(projectId, day) {
    return S.updates.filter(function (u) {
      return u.project_id === projectId && String(u.day).slice(0, 10) === day;
    })[0] || null;
  }
  function latestUpdateOf(projectId) { return updatesOf(projectId)[0] || null; }
  // 距预计结束还有几天（按自然日算：0=今天到期，负数=已超期）
  function dayGap(iso) {
    if (!iso) return null;
    var t = parseDay(dayStr(new Date(iso))).getTime();
    var n = parseDay(dayStr()).getTime();
    return Math.round((t - n) / 86400000);
  }
  // 预计结束那天的最后一刻，用来判断是否「还没到就提前结束」
  function dueEndMs(p) {
    if (!p || !p.due_at) return 0;
    return parseDay(dayStr(new Date(p.due_at))).getTime() + 86400000 - 1;
  }
  function daysLeft(p) {
    if (!p.due_at) return null;
    return dayGap(p.due_at);
  }
  // 剩余时间的人话表达（按天，不显示小时）
  function leftText(p) {
    if (!p.due_at || p.status === 'done') return '';
    var n = dayGap(p.due_at);
    if (n > 0) return '（剩 ' + n + ' 天）';
    if (n === 0) return '（今天到期）';
    return '（已超期 ' + (-n) + ' 天）';
  }
  /* 过往每日进展
     · 今天那条已经在上方「今日进展」单独展示，这里不再重复
     · opts.skipDay：上方「最近一更 / 最后一更」已经显示的那一天，也不再重复 */
  function timelineHtml(projectId, opts) {
    opts = opts || {};
    var today = dayStr();
    var skip = opts.skipDay || null;
    var list = updatesOf(projectId).filter(function (u) {
      var d = String(u.day).slice(0, 10);
      if (d === today) return false;
      if (skip && d === skip) return false;
      return true;
    });
    if (!list.length) return '';
    var open = list.length <= 2;
    var html = '<div class="proj-timeline">' +
      '<button type="button" class="pt-toggle' + (open ? ' open' : '') + '" data-ptoggle="1" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '过往进展 · ' + list.length + ' 天' +
      '<span class="pt-ico">▾</span></button>' +
      '<div class="pt-body"' + (open ? '' : ' hidden') + '>';
    list.forEach(function (u) {
      var d = parseDay(String(u.day).slice(0, 10));
      html += '<div class="tl-item">' +
        '<span class="tl-date">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
        '<span class="tl-text">' + esc(u.content) + '</span></div>';
    });
    html += '</div></div>';
    return html;
  }

  // 每日进展折叠（事件委托，今日流与我的填写共用）
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-ptoggle]') : null;
    if (!btn) return;
    var wrap = btn.parentNode;
    var body = wrap ? wrap.querySelector('.pt-body') : null;
    if (!body) return;
    var willOpen = body.hidden;
    body.hidden = !willOpen;
    btn.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });

  // 单条项目收起（贴在项目名称右侧，收起后只留名称）
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-pfold]') : null;
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    var id = btn.getAttribute('data-pfold');
    var card = btn.closest('.stream-proj, .proj-item');
    if (!card) return;
    var folded = !card.classList.contains('folded');
    card.classList.toggle('folded', folded);
    S.folded[id] = folded;
    // 收起时，卡片下方的建议区一起隐藏
    var next = card.nextElementSibling;
    if (next && next.classList.contains('proj-cmt')) next.hidden = folded;
    btn.classList.toggle('is-folded', folded);
    btn.setAttribute('aria-expanded', folded ? 'false' : 'true');
    btn.title = folded ? '展开该项目' : '收起该项目，只留项目名称';
    var t = btn.querySelector('.pf-txt');
    if (t) t.textContent = folded ? '展开' : '收起';
  });

  // 单条项目的收起按钮（贴右边缘，收起后只留项目名称）
  function foldBtnHtml(id) {
    var folded = !!S.folded[id];
    return '<button type="button" class="proj-fold' + (folded ? ' is-folded' : '') + '" data-pfold="' + id +
      '" aria-expanded="' + (folded ? 'false' : 'true') + '" title="' +
      (folded ? '展开该项目' : '收起该项目，只留项目名称') + '">' +
      '<span class="pf-txt">' + (folded ? '展开' : '收起') + '</span><span class="pf-ico">▾</span></button>';
  }

  function shortTime(v) {
    var t = new Date(v);
    return (t.getMonth() + 1) + '/' + t.getDate() + ' ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
  }
  function targetLabel(k) {
    if (isProjTarget(k)) {
      var pid = projIdOfTarget(k);
      var p = S.projects.filter(function (x) { return x.id === pid; })[0];
      return p ? p.title : '持续项目';
    }
    if (String(k || '').indexOf('item:') === 0) return '今日工作';
    return '其他工作';
  }
  // 一个建议下面的全部回复（扁平展开，带「回复 XX」）
  function threadReplies(c) {
    var acc = [];
    (function walk(id) {
      repliesOf(id).forEach(function (r) { acc.push(r); walk(r.id); });
    })(c.id);
    return acc.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
  }
  function isMineAuthor(k) {
    return !!(S.me && S.me.name && authorKey(S.me.name) === k);
  }
  // 这条事项是谁的（用于判断「不能给自己提建议」）
  function ownerOfTarget(k) {
    k = String(k || '');
    if (k.indexOf('proj:') === 0) {
      var p = S.projects.filter(function (x) { return x.id === +k.slice(5); })[0];
      return p ? p.author_key : null;
    }
    if (k.indexOf('item:') === 0) {
      var it = S.dailyItems.filter(function (x) { return x.id === +k.slice(5); })[0];
      return it ? it.author_key : null;
    }
    if (k.indexOf('entry:') === 0) return k.split(':')[1] || null;
    return null;
  }

  // 单条建议：紧凑一行（名字 + 内容 + 回复/赞 + 时间），避免占大块面积
  function commentLineHtml(c, opt) {
    opt = opt || {};
    var ls = likesFor(c.id);
    var liked = myLikeFor(c.id);
    var pre = opt.withTarget ? '<span class="cl-target">' + esc(targetLabel(c.target_key)) + '</span>' : '';
    var mine = isMineAuthor(c.author_key);
    var html = '<div class="cmt-line" data-cid="' + c.id + '">' +
      '<b class="cl-who">' + esc(c.author_name) + '</b>' + pre +
      '<span class="cl-body' + (isEmojiOnly(c.content) ? ' emo' : '') + '">' + esc(c.content) + '</span>' +
      (mine ? '' : '<button type="button" class="cl-reply" data-reply="' + c.id + '">回复</button>') +
      '<button type="button" class="cl-like' + (liked ? ' liked' : '') + '" data-like="' + c.id + '" title="这条建议有用">👍' +
      (ls.length ? ls.length : '') + '</button>' +
      '<time class="cl-time">' + shortTime(c.created_at) + '</time>' +
      '</div>';
    var reps = threadReplies(c);
    if (reps.length) {
      html += '<div class="cmt-replies">';
      reps.forEach(function (r) {
        var p = S.comments.filter(function (x) { return +x.id === +r.parent_id; })[0];
        html += '<div class="cmt-reply"><b>' + esc(r.author_name) + '</b>' +
          '<span class="rp-to">回复 ' + esc(p ? p.author_name : '') + '</span>' +
          '<span class="rp-body">' + esc(r.content) + '</span>' +
          '<time class="cl-time">' + shortTime(r.created_at) + '</time></div>';
      });
      html += '</div>';
    }
    return html;
  }

  // 事项底部：提建议 + 快捷符号（自己的事项不给提，但要显示收到的建议入口）
  function itemActionsHtml(targetKey, label, count, ownerKey) {
    var mine = !!(ownerKey && isMineAuthor(ownerKey));
    var html = '<div class="item-act' + (mine ? ' own' : '') + '">';
    if (mine) {
      html += '<button type="button" class="mini-suggest ghost' + (count ? ' has' : '') + '" data-suggest="' + esc(targetKey) +
        '" data-label="' + esc(label) + '">💬 ' + (count ? count + ' 条建议' : '建议') + '</button>';
      html += '<span class="act-hint">同事在这一条下给你的反馈</span>';
    } else {
      html += '<button type="button" class="mini-suggest' + (count ? ' has' : '') + '" data-suggest="' + esc(targetKey) +
        '" data-label="' + esc(label) + '">💬 ' + (count ? count + ' 条建议' : '提建议') + '</button>';
      html += '<div class="quick-bar">' + QUICK.map(function (q) {
        return '<button type="button" class="quick-btn" data-quick="' + q.e + '" data-qkey="' + esc(targetKey) +
          '" data-qlabel="' + esc(label) + '" title="' + esc(q.t) + '">' + q.e + '</button>';
      }).join('') + '</div>';
    }
    html += '</div>';
    return html;
  }

  // 事项下已提的建议（最多展示 limit 条，其余进弹层看）
  function itemCommentsHtml(targetKey, day, limit, label) {
    var list = commentsFor(targetKey, day);
    if (!list.length) return '';
    var shown = limit ? list.slice(0, limit) : list;
    var html = '<div class="cmt-wrap">';
    shown.forEach(function (c) { html += commentLineHtml(c); });
    if (limit && list.length > limit) {
      html += '<button type="button" class="cmt-more" data-suggest="' + esc(targetKey) + '" data-label="' + esc(label || '建议') + '">还有 ' +
        (list.length - limit) + ' 条，点开查看 ›</button>';
    }
    html += '</div>';
    return html;
  }

  // 项目 / 条目下方的「建议区」：在卡片外边，紧贴事项
  function extrasHtml(targetKey, label, ownerKey, folded) {
    var n = commentsFor(targetKey, dayStr()).length;
    var body = itemCommentsHtml(targetKey, dayStr(), 3, label);
    var act = itemActionsHtml(targetKey, label, n, ownerKey);
    if (!body && !act) return '';
    return '<div class="proj-cmt"' + (folded ? ' hidden' : '') + '>' + body + act + '</div>';
  }

  // 单条持续项目卡片：编号 + 彩色竖条，一眼看出这是第几个项目
  var PC_COLORS = ['#FF7A15', '#2F9E8F', '#6E77D8', '#C2557A', '#4E8DBF', '#A8770E'];
  // 每个项目一块淡淡的底色，颜色与竖条同源，方便一眼数清几个项目
  var PC_SOFT = ['#FFF3E8', '#EAF7F4', '#EEEFFB', '#FCEEF3', '#EDF4FA', '#FAF5E6'];
  function projectCardHtml(p, idx) {
    var pct = planPercent(p);
    var today = dayStr();
    var tu = updateOfDay(p.id, today);
    var i = (idx || 0);
    var pc = PC_COLORS[i % PC_COLORS.length];
    var html = '<div class="stream-proj' + (S.folded[p.id] ? ' folded' : '') + '" data-proj="' + p.id + '" style="--pc:' + pc + '">';
    html += '<div class="sp-top"><span class="sp-num">' + (i + 1) + '</span>' +
      '<span class="sp-title">' + esc(p.title) + '</span>' + foldBtnHtml(p.id) + '</div>';
    if (visibleKeysOf(p)) html += '<div class="sp-vis">' + visibleTagHtml(p) + '</div>';

    // 时间进度条（按开始 / 预计完成时间）
    if (p.start_at || p.due_at) {
      html += '<div class="sp-proj-progress"><div class="plan-track"><div class="plan-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="sp-pct">' + pct + '%</span></div>';
      html += '<div class="plan-dates"><span>开始 <b>' + esc(fmtDT(p.start_at)) + '</b></span>' +
        '<span>预计 <b>' + esc(fmtDT(p.due_at)) + '</b>' + esc(leftText(p)) + '</span></div>';
    }

    // 今日进展：主角卡片（白底实心 + 橙色左竖条），先看到它，再看过往
    if (tu) {
      var tuTime = tu.updated_at || tu.created_at;
      html += '<div class="sp-today">' +
        '<div class="sp-today-hd"><span class="sp-today-tag">今日进展</span>' +
        (tuTime ? '<span class="sp-today-time">' + esc(fmtTime(tuTime)) + ' 更新</span>' : '') +
        '</div>' +
        '<div class="sp-today-text">' + esc(tu.content) + '</div></div>';
    } else {
      html += '<div class="sp-today none">' +
        '<div class="sp-today-hd"><span class="sp-today-tag">今日进展</span></div>' +
        '<div class="sp-today-text">今天还没填写进展</div></div>';
    }
    // 过往每日进展：今天的那条已在上面「今日进展」显示，不重复列
    html += timelineHtml(p.id);
    if (S.me && p.author_key === authorKey(S.me.name) && p.status !== 'done') {
      html += '<div class="sp-tools"><button class="sp-update" data-pupdate="' + p.id + '">填写今日进展</button></div>';
    }
    html += '</div>';
    return html;
  }

  // 区块标识条：持续中的项目 / 今日其他工作，一眼分得开
  function secBandHtml(kind, label, n) {
    return '<div class="sec-band sec-band-' + kind + '">' +
      '<span class="sb-ico">' + (kind === 'proj' ? '①' : '②') + '</span>' +
      '<b>' + esc(label) + '</b>' +
      '<span class="sb-count">' + n + ' 条</span></div>';
  }

  // 分类行：单独一行，位于姓名条之下、项目之上（明确是「这个人名下的一类工作」）
  function catBoxHtml(kind, label, n) {
    return '<div class="cat-box cat-' + kind + '">' +
      '<b>' + esc(label) + '</b>' +
      '<span class="cb-n">共' + n + '项</span></div>';
  }

  // 今日其他工作：一条一个卡片，编号与文字同一行（提建议统一放到整个区块下方）
  function dailyItemCardHtml(it, idx) {
    return '<div class="daily-card" data-item="' + it.id + '">' +
      '<div class="dc-top"><span class="dc-num">' + ((idx || 0) + 1) + '</span>' +
      '<p class="dc-text">' + esc(it.content) + '</p>' +
      '<span class="card-time">' + fmtTime(it.created_at) + '</span>' + visibleTagHtml(it) + '</div>' +
      '</div>';
  }
  // 老数据（一人一天一整段）兼容展示
  function legacyDailyCardHtml(a) {
    return '<div class="daily-card">' +
      '<div class="sp-top"><span class="card-time">' + fmtTime(a.updated) + '</span></div>' +
      '<p class="dc-text">' + esc(a.entry.content) + '</p>' +
      '</div>';
  }

  function renderStream(todayEntries) {
    var today = dayStr();
    var box = $('stream');

    // 以「人」为单位：今天有填报的人 + 有未完成项目的人
    var authors = {};
    todayEntries.forEach(function (e) {
      authors[e.author_key] = authors[e.author_key] || { key: e.author_key, name: e.author_name, role: e.author_role, updated: e.updated_at, entry: e };
    });
    S.dailyItems.forEach(function (i) {
      if (String(i.day).slice(0, 10) !== today) return;
      if (!canSee(i)) return;
      if (!authors[i.author_key]) authors[i.author_key] = { key: i.author_key, name: i.author_name, role: i.author_role, updated: i.created_at, entry: null };
      else if (new Date(i.created_at) > new Date(authors[i.author_key].updated)) authors[i.author_key].updated = i.created_at;
    });
    S.projects.forEach(function (p) {
      if (p.status === 'done') return;
      if (!canSee(p)) return;
      if (!authors[p.author_key]) authors[p.author_key] = { key: p.author_key, name: p.author_name, role: p.author_role, updated: p.updated_at, entry: null };
      else if (new Date(p.updated_at) > new Date(authors[p.author_key].updated)) authors[p.author_key].updated = p.updated_at;
    });
    // 自己永远在第一位（即使今天还没填，也留一个位置提醒）
    var myKey = S.me ? authorKey(S.me.name) : null;
    if (myKey && !authors[myKey]) {
      var roleMine = S.entries.filter(function (e) { return e.author_key === myKey; })
        .map(function (e) { return e.author_role; })[0] || (S.me.role || 'member');
      authors[myKey] = { key: myKey, name: S.me.name, role: roleMine, updated: new Date(0).toISOString(), entry: null };
    }
    var list = Object.keys(authors).map(function (k) { return authors[k]; });
    if (S.filterAuthor) list = list.filter(function (a) { return a.key === S.filterAuthor; });
    // 自己永远排第一，其他人按提交时间倒序
    list.sort(function (a, b) {
      var am = myKey && a.key === myKey, bm = myKey && b.key === myKey;
      if (am !== bm) return am ? -1 : 1;
      return new Date(b.updated) - new Date(a.updated);
    });

    // 筛选提示条
    var chip = $('stream-filter');
    if (chip) {
      if (S.filterAuthor && list.length) {
        chip.hidden = false;
        chip.innerHTML = '<span class="filter-chip">只看 <b>' + esc(list[0].name) + '</b> 的今日内容' +
          '<button class="filter-x" data-clearfilter="1">✕</button></span>';
        var cb = chip.querySelector('[data-clearfilter]');
        if (cb) cb.addEventListener('click', function () {
          S.filterAuthor = null;
          renderAll();
        });
      } else {
        chip.hidden = true; chip.innerHTML = '';
      }
    }

    if (list.length === 0) {
      box.innerHTML = '';
      $('empty-today').hidden = false;
      return;
    }
    $('empty-today').hidden = true;

    box.innerHTML = list.map(function (a) {
      var isMine = S.me && a.key === authorKey(S.me.name);
      var cls = 'card' + (isMine ? ' mine' : '') + (a.role === 'boss' ? ' boss-author' : '');
      var projs = activeProjectsOf(a.key);
      var items = dailyItemsOf(a.key, today);
      var legacy = (!items.length && a.entry && (a.entry.content || '').trim()) ? a.entry : null;
      var hasDaily = items.length > 0 || !!legacy;
      var cnt = items.length + (legacy ? 1 : 0);
      var hasProj = projs.length > 0;
      // 头一行：左边是这一类工作的分类框（1 个分类时在头部），右边是这个人
      var firstKind = hasProj ? 'proj' : (hasDaily ? 'daily' : '');
      var firstN = hasProj ? projs.length : cnt;

      var html = '<div class="' + cls + '" data-author="' + esc(a.key) + '">';
      html += '<div class="card-head">';
      if (firstKind) html += catBoxHtml(firstKind, hasProj ? '持续中的项目' : '今日其他工作', firstN);
      html += '<span class="card-id"><span class="avatar">' + esc(avatarText(a.name)) + '</span>';
      html += '<span class="card-name">' + esc(a.name) + '</span>';
      if (isMine) html += '<span class="me-tag">我</span>';
      if (a.role === 'boss') html += '<span class="role-tag boss">管理者</span>';
      html += '<span class="card-time' + (firstKind ? ' ct-tight' : '') + '">' + (hasDaily || projs.length
        ? esc(fmtTime(a.updated)) + '<span class="ct-suf"> 更新</span>'
        : '今日还没填报') + '</span></span></div>';

      if (hasProj) {
        html += '<div class="proj-group rail rail-proj">';
        projs.forEach(function (p, pi) {
          var pc = PC_COLORS[pi % PC_COLORS.length];
          var soft = PC_SOFT[pi % PC_SOFT.length];
          html += '<div class="proj-unit" style="--pc:' + pc + ';--pcs:' + soft + '">';
          html += projectCardHtml(p, pi);
          html += extrasHtml(PROJ_TARGET(p.id), '给「' + p.title + '」的建议', p.author_key, !!S.folded[p.id]);
          html += '</div>';
        });
        html += '</div>';
      }
      // 第二类：今日其他工作（整块只有 1 个提建议入口）
      if (hasDaily) {
        var dayKey = ENTRY_TARGET(a.key, today);
        var dayLabel = '给「' + a.name + '」今日其他工作的建议';
        // 已有项目时，今日其他工作是同一人下面的第二个分类，单独一个分类框（在连线之外）；否则分类框已在头部
        if (hasProj) html += '<div class="cat-row">' + catBoxHtml('daily', '今日其他工作', cnt) + '</div>';
        html += '<div class="daily-group rail rail-daily">';
        items.forEach(function (it, di) {
          html += dailyItemCardHtml(it, di);
          // 兼容：之前挂在单条工作上的建议，只读显示，不再重复给按钮
          html += itemCommentsHtml(ITEM_TARGET(it.id), today, 2, dayLabel);
        });
        if (legacy) html += legacyDailyCardHtml(a);
        html += extrasHtml(dayKey, dayLabel, a.key, false);
        html += '</div>';
      } else if (!projs.length) {
        html += '<p class="card-progress empty">（今日暂无填报）</p>';
        if (isMine) html += '<button class="act-btn gofill-btn" data-gofill="1">去填写今日工作 →</button>';
      }
      html += '</div>';
      return html;
    }).join('');

    Array.prototype.forEach.call(box.querySelectorAll('[data-pupdate]'), function (btn) {
      btn.addEventListener('click', function () {
        var p = S.projects.filter(function (x) { return x.id === +btn.getAttribute('data-pupdate'); })[0];
        if (p) openProjectUpdate(p);
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-gofill]'), function (btn) {
      btn.addEventListener('click', function () { switchView('mine'); });
    });
  }

  // ---------- 我的填写 ----------
  function myEntry() {
    if (!S.me || !S.me.name) return null;
    var key = authorKey(S.me.name);
    return S.entries.filter(function (e) { return e.day === dayStr() && e.author_key === key; })[0] || null;
  }

  function renderMine() {
    renderMyProjects();
    renderMyDailyItems();
    if ($('item-vis')) renderVisPicker('item');
    if ($('proj-vis')) renderVisPicker('proj');
    refreshDtBtns();
    updateCount();
    $('mine-saved').hidden = true;
  }

  // 我的今日其他工作：一条一条列出来
  function renderMyDailyItems() {
    var box = $('my-day-items');
    if (!box) return;
    if (!S.me || !S.me.name) {
      box.innerHTML = '<div class="proj-empty">在上方填写名字后，就能一条条记录今天的工作</div>';
      return;
    }
    var items = dailyItemsOf(authorKey(S.me.name), dayStr());
    if (!items.length) {
      box.innerHTML = '<div class="proj-empty">今天还没有条目</div>';
      editingItemId = null;
      return;
    }
    box.innerHTML = items.map(function (it, i) {
      if (editingItemId === it.id) {
        return '<div class="day-item editing">' +
          '<span class="di-idx">' + (i + 1) + '</span>' +
          '<textarea class="di-input" rows="2" maxlength="200">' + esc(it.content) + '</textarea>' +
          '<div class="di-acts">' +
          '<button type="button" class="di-save" data-saveitem="' + it.id + '">保存</button>' +
          '<button type="button" class="di-cancel" data-cancelitem="1">取消</button>' +
          '</div></div>';
      }
      return '<div class="day-item"><span class="di-idx">' + (i + 1) + '</span>' +
        '<span class="di-text">' + esc(it.content) + '</span>' +
        '<span class="di-tools">' +
        '<button type="button" class="di-edit" data-edititem="' + it.id + '">修改</button>' +
        '<button type="button" class="di-del" data-delitem="' + it.id + '" title="删除这一条">✕</button>' +
        '</span></div>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-delitem]'), function (btn) {
      btn.addEventListener('click', function () {
        deleteItem(+btn.getAttribute('data-delitem'));
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-edititem]'), function (btn) {
      btn.addEventListener('click', function () {
        editingItemId = +btn.getAttribute('data-edititem');
        renderMyDailyItems();
        var ta = box.querySelector('.di-input');
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-cancelitem]'), function (btn) {
      btn.addEventListener('click', function () {
        editingItemId = null;
        renderMyDailyItems();
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-saveitem]'), function (btn) {
      btn.addEventListener('click', function () {
        var ta = box.querySelector('.di-input');
        saveItemEdit(+btn.getAttribute('data-saveitem'), ta ? ta.value : '');
      });
    });
    var ta2 = box.querySelector('.di-input');
    if (ta2) {
      ta2.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          saveItemEdit(editingItemId, ta2.value);
        } else if (ev.key === 'Escape') {
          editingItemId = null;
          renderMyDailyItems();
        }
      });
    }
  }

  async function saveItemEdit(id, text) {
    text = String(text || '').trim();
    if (!text) { toast('内容不能为空'); return; }
    var res = await cloud.database.from('progress_daily_items')
      .update({ content: text }).eq('id', id).select();
    if (res.error) { toast('修改失败：' + (res.error.message || '请重试')); return; }
    editingItemId = null;
    await loadAll();
    renderAll();
    toast('已修改');
  }

  async function deleteItem(id) {
    if (!confirm('删除这一条？这条下面收到的建议也会一起删除。')) return;
    await purgeComments(ITEM_TARGET(id));
    var res = await cloud.database.from('progress_daily_items').delete().eq('id', id);
    if (res.error) { toast('删除失败：' + res.error.message); return; }
    await loadAll();
    renderAll();
    toast('已删除');
  }

  // 删除某事项下的建议及其点赞
  async function purgeComments(targetKey) {
    var list = S.comments.filter(function (c) { return c.target_key === targetKey; });
    for (var i = 0; i < list.length; i++) {
      await cloud.database.from('progress_likes').delete().eq('comment_id', list[i].id);
      await cloud.database.from('progress_comments').delete().eq('id', list[i].id);
    }
  }

  function renderMyProjects() {
    var box = $('my-projects');
    if (!S.me || !S.me.name) {
      box.innerHTML = '<div class="proj-empty">在上方填写名字后，即可新增持续项目</div>';
      if ($('proj-count')) $('proj-count').textContent = '';
      return;
    }
    var key = authorKey(S.me.name);
    var active = activeProjectsOf(key);
    var done = doneProjectsOf(key);
    if ($('proj-count')) $('proj-count').textContent = active.length ? '进行中 ' + active.length + ' 条' : '';
    if (!active.length && !done.length) {
      box.innerHTML = '<div class="proj-empty">还没有持续项目。点下方「＋ 新增持续项目」添加一条重要工作。</div>';
      return;
    }
    var html = '';
    active.forEach(function (p, i) { html += myProjectItemHtml(p, i); });
    if (done.length) {
      html += '<div class="proj-done-divider">已完成项目（' + done.length + '）</div>';
      done.forEach(function (p, i) { html += myProjectItemHtml(p, i); });
    }
    box.innerHTML = html;
  }

  function myProjectItemHtml(p, idx) {
    var isDone = p.status === 'done';
    var left = Math.max(0, 3 - (p.deadline_edits || 0));
    var pct = planPercent(p);
    var today = dayStr();
    var tu = updateOfDay(p.id, today);
    var latest = latestUpdateOf(p.id);
    var i = (idx || 0);
    var pc = isDone ? '#B4A79A' : PC_COLORS[i % PC_COLORS.length];
    var html = '<div class="proj-item' + (isDone ? ' done' : '') + (S.folded[p.id] ? ' folded' : '') + '" data-pid="' + p.id + '" style="--pc:' + pc + '">';
    html += '<div class="proj-row"><span class="sp-num">' + (i + 1) + '</span><span class="proj-title"><span class="proj-status">' + (isDone ? '已结束' : '进行中') + '</span>' + esc(p.title) + '</span>' + foldBtnHtml(p.id) + '</div>';
    if (visibleKeysOf(p)) html += '<div class="sp-vis">' + visibleTagHtml(p) + '</div>';

    // 时间进度条
    if (p.start_at || p.due_at) {
      html += '<div class="proj-progress-row"><div class="plan-track"><div class="plan-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="proj-pct">' + pct + '%</span></div>';
      html += '<div class="proj-meta"><span>开始 <b>' + esc(fmtDT(p.start_at)) + '</b></span>' +
        '<span>预计 <b>' + esc(fmtDT(p.due_at)) + '</b>' + esc(leftText(p)) + '</span></div>';
    }

    // 今日进展（主角卡片：白底 + 橙色左竖条，一眼看清今天做了什么）
    if (!isDone) {
      if (tu) {
        var tuTime = tu.updated_at || tu.created_at;
        html += '<div class="pi-today">' +
          '<div class="pi-today-hd"><span class="pi-today-tag">今日进展</span>' +
          '<span class="proj-today ok">✓ 今日已更新</span>' +
          (tuTime ? '<span class="pi-today-time">' + esc(fmtTime(tuTime)) + ' 更新</span>' : '') +
          '</div>' +
          '<div class="pi-today-text">' + esc(tu.content) + '</div>' +
          '</div>';
      } else {
        var noneTxt = latest ? '最近（' + fmtDayStr(latest.day) + '）：' + latest.content
          : (p.note ? '当前进展：' + p.note : '还没有进展记录，点下方「填写今日进展」记一句');
        html += '<div class="pi-today none">' +
          '<div class="pi-today-hd"><span class="pi-today-tag">今日进展</span>' +
          '<span class="proj-today todo">· 今日还没更新</span></div>' +
          '<div class="pi-today-text">' + esc(noneTxt) + '</div>' +
          '</div>';
      }
      if (p.deadline_edits) {
        html += '<div class="proj-meta"><span class="proj-edit-badge">预计结束日期还可修改 ' + left + ' 次</span></div>';
      }
    } else {
      html += '<div class="proj-meta"><span>' + (p.ended_early ? '提前结束' : '已结束') +
        '：<b>' + esc(fmtDayStr(p.done_date)) + '</b></span></div>';
      if (latest) html += '<p class="proj-latest"><b>最后一更（' + esc(fmtDayStr(latest.day)) + '）</b>：' + esc(latest.content) + '</p>';
    }

    var histArr = histOf(p);
    if (histArr.length) {
      html += '<div class="plan-history" style="display:block"><b>结束日期修改留痕</b>' + histArr.map(function (h) {
        return '<div>· ' + esc(fmtDT(h.at)) + '　' + esc(h.from ? fmtDT(h.from) + ' → ' + fmtDT(h.to) : '首次设定') + '</div>';
      }).join('') + '</div>';
    }

    html += timelineHtml(p.id, { skipDay: (tu ? tu.day : (latest && latest.day)) || null });

    html += '<div class="proj-tools">';
    if (!isDone) {
      html += '<button class="today-btn" data-act="today" data-pid="' + p.id + '">填写今日进展</button>';
      html += '<button data-act="due" data-pid="' + p.id + '">改预计结束</button>';
      var earlyEnd = p.due_at && Date.now() < dueEndMs(p);
      html += '<button data-act="done" data-pid="' + p.id + '">' + (earlyEnd ? '✓ 提前结束' : '✓ 结束项目') + '</button>';
    } else {
      html += '<button class="restore" data-act="restore" data-pid="' + p.id + '">恢复进行中</button>';
    }
    html += '<button class="danger" data-act="del" data-pid="' + p.id + '">删除</button>';
    html += '</div></div>';
    // 同事在这个项目下提的建议：自己这里只读展示
    html += extrasHtml(PROJ_TARGET(p.id), '给「' + p.title + '」的建议', p.author_key, !!S.folded[p.id]);
    return html;
  }

  // 项目卡片上的按钮：统一走事件委托，卡片重绘多少次都不会失效
  function handleProjAct(btn) {
    var id = +btn.getAttribute('data-pid');
    var act = btn.getAttribute('data-act');
    var p = S.projects.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (act === 'today') {
      openProjectUpdate(p);
    } else if (act === 'done') {
      var early = p.due_at && Date.now() < dueEndMs(p);
      var msg = '确认结束「' + p.title + '」？' + (early ? '\n\n当前还没到预计结束日期（' + fmtDT(p.due_at) + '），将记为「提前结束」。' : '') +
        '\n结束后不再每天挂在你的名下，可随时恢复。';
      if (window.confirm(msg)) {
        updateProject(id, {
          status: 'done',
          done_date: dayStr(),
          ended_early: !!early,
          note: (latestUpdateOf(id) || {}).content || p.note || ''
        }, '项目已结束');
      }
    } else if (act === 'restore') {
      updateProject(id, { status: 'active', done_date: null, ended_early: false }, '已恢复进行中');
    } else if (act === 'del') {
      if (window.confirm('确认删除项目「' + p.title + '」？该项目的每日进展记录也会一并删除。')) deleteProject(id);
    } else if (act === 'due') {
      editDueDate(p);
    }
  }
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!btn) return;
    ev.preventDefault();
    handleProjAct(btn);
  });

  // ---------- 持续项目 CRUD ----------
  async function updateProject(id, patch, okMsg) {
    patch.updated_at = new Date().toISOString();
    var res = await cloud.database.from('progress_projects').update(patch).eq('id', id).select();
    if (res.error) { toast('操作失败：' + (res.error.message || '请重试')); return; }
    await loadAll(); renderAll();
    toast(okMsg || '已更新');
  }
  async function deleteProject(id) {
    await purgeComments(PROJ_TARGET(id));
    var res = await cloud.database.from('progress_projects').delete().eq('id', id);
    if (res.error) { toast('删除失败：' + res.error.message); return; }
    // 同时清理该项目的每日进展
    await cloud.database.from('progress_project_updates').delete().eq('project_id', id);
    await loadAll(); renderAll();
    toast('项目已删除');
  }

  // 修改预计结束时间（最多 3 次，留痕）
  var editingDueId = null;
  function editDueDate(p) {
    var used = p.deadline_edits || 0;
    if (used >= 3) { toast('预计结束日期最多修改 3 次，已用完'); return; }
    editingDueId = p.id;
    $('due-title').textContent = '修改预计结束日期';
    $('due-desc').textContent = '还可在「' + p.title + '」上修改 ' + (3 - used) + ' 次结束日期，每次修改都会留痕。';
    S.dt.dueEdit = p.due_at || null;
    refreshDtBtns();
    var hist = $('due-history');
    var hv = histOf(p);
    if (hv.length) {
      hist.hidden = false;
      hist.innerHTML = '<b>修改留痕</b>' + hv.map(function (h) {
        return '<div>· ' + esc(fmtDT(h.at)) + '　' + esc(h.from ? fmtDT(h.from) + ' → ' + fmtDT(h.to) : '首次设定') + '</div>';
      }).join('');
    } else {
      hist.hidden = true; hist.innerHTML = '';
    }
    $('due-modal').hidden = false;
  }
  $('due-save').addEventListener('click', function () {
    var p = S.projects.filter(function (x) { return x.id === editingDueId; })[0];
    if (!p) { $('due-modal').hidden = true; return; }
    var v = S.dt.dueEdit;
    if (!v) { toast('请先点「选择日期」设定新的结束日期'); return; }
    var d = new Date(v);
    if (isNaN(d.getTime())) { toast('日期格式不正确'); return; }
    if (p.start_at && dayStr(d) <= dayStr(new Date(p.start_at))) { toast('结束日期需晚于开始日期'); return; }
    var used = p.deadline_edits || 0;
    if (used >= 3) { toast('预计结束日期最多修改 3 次，已用完'); return; }
    var newDue = dayStartISO(d);
    var history = histOf(p).slice();
    history.push({ at: new Date().toISOString(), from: p.due_at || null, to: newDue });
    $('due-modal').hidden = true;
    S.dt.dueEdit = null;
    updateProject(p.id, {
      due_at: newDue,
      deadline_edits: used + 1,
      deadline_history: history,
      ended_early: false
    }, '预计结束日期已更新，还可修改 ' + (3 - used - 1) + ' 次');
  });

  // ---------- 每日进展 ----------
  var updatingProjectId = null;
  function openProjectUpdate(p) {
    if (!syncIdentityFromInline()) { toast('请先在上方填写你的名字'); $('me-name-inline').focus(); return; }
    if (p.author_key !== authorKey(S.me.name)) { toast('只有项目创建人可以更新这条项目'); return; }
    updatingProjectId = p.id;
    var tu = updateOfDay(p.id, dayStr());
    $('pu-title').textContent = p.title;
    $('pu-desc').textContent = tu ? '今天已经更新过，可以继续修改。' : '记录今天这条项目推进到哪一步，同事和老板都能看到。';
    $('pu-date').textContent = dayStr();
    $('pu-input').value = tu ? tu.content : '';
    updatePuCount();
    renderPuProgress(p);
    $('proj-update-modal').hidden = false;
    setTimeout(function () { $('pu-input').focus(); }, 60);
  }
  function renderPuProgress(p) {
    var pct = planPercent(p);
    var lt = leftText(p).replace(/[（）]/g, '');
    var html = '<div class="pu-row"><span>时间进度</span><span class="pu-big">' + pct + '%</span></div>' +
      '<div class="plan-track"><div class="plan-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="pu-row"><span>开始 <b>' + esc(fmtDT(p.start_at)) + '</b></span>' +
      '<span>预计结束 <b>' + esc(fmtDT(p.due_at)) + '</b></span></div>';
    if (lt) {
      html += '<div class="pu-hint">' + (lt.indexOf('剩') >= 0
        ? '距预计结束还有 ' + lt.replace('剩 ', '')
        : lt + '，可修改结束日期或直接结束项目') + '</div>';
    }
    $('pu-progress').innerHTML = html;
  }
  function updatePuCount() {
    var v = $('pu-input').value || '';
    $('pu-count').textContent = v.length + '/200';
  }
  $('pu-input').addEventListener('input', updatePuCount);

  $('pu-save').addEventListener('click', async function () {
    if (!syncIdentityFromInline()) { toast('请先填写你的名字'); return; }
    var p = S.projects.filter(function (x) { return x.id === updatingProjectId; })[0];
    if (!p) { $('proj-update-modal').hidden = true; return; }
    var content = $('pu-input').value.trim();
    if (!content) { toast('请写一句今日进展'); $('pu-input').focus(); return; }
    var today = dayStr();
    var exist = updateOfDay(p.id, today);
    var res;
    if (exist) {
      res = await cloud.database.from('progress_project_updates')
        .update({ content: content, updated_at: new Date().toISOString() }).eq('id', exist.id).select();
    } else {
      res = await cloud.database.from('progress_project_updates')
        .insert({
          project_id: p.id,
          author_key: authorKey(S.me.name),
          author_name: S.me.name,
          day: today,
          content: content
        }).select();
    }
    if (res.error) { toast('保存失败：' + (res.error.message || '请重试')); return; }
    // 同步一条最新的当前进展到项目本身，便于旧视图和搜索
    await cloud.database.from('progress_projects')
      .update({ note: content, updated_at: new Date().toISOString() }).eq('id', p.id);
    $('proj-update-modal').hidden = true;
    await loadAll();
    renderAll();
    toast(exist ? '今日进展已更新' : '今日进展已记录');
  });

  // ---------- 日期选择（自己画，选完点「确定」才生效，只到「哪一天」） ----------
  var dtPick = { y: 0, m: 0, d: 0, cb: null };
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDTLong(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var y = d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '年';
    return y + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function openDtPicker(iso, cb, title) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    dtPick.y = d.getFullYear(); dtPick.m = d.getMonth(); dtPick.d = d.getDate(); dtPick.cb = cb;
    $('dt-title').textContent = title || '选择日期';
    renderDtGrid();
    $('dt-modal').hidden = false;
  }
  function renderDtGrid() {
    $('dt-ym').textContent = dtPick.y + '年' + (dtPick.m + 1) + '月';
    var blank = new Date(dtPick.y, dtPick.m, 1).getDay();
    var days = new Date(dtPick.y, dtPick.m + 1, 0).getDate();
    var todayStr = dayStr();
    var html = '';
    for (var b = 0; b < blank; b++) html += '<button type="button" class="dt-day blank" tabindex="-1"></button>';
    for (var n = 1; n <= days; n++) {
      var ds = dtPick.y + '-' + pad2(dtPick.m + 1) + '-' + pad2(n);
      html += '<button type="button" class="dt-day' + (n === dtPick.d ? ' sel' : '') +
        (ds === todayStr ? ' today' : '') + '" data-dtd="' + n + '">' + n + '</button>';
    }
    $('dt-grid').innerHTML = html;
  }
  function shiftDtMonth(delta) {
    var m = dtPick.m + delta, y = dtPick.y;
    if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
    dtPick.y = y; dtPick.m = m;
    var max = new Date(y, m + 1, 0).getDate();
    if (dtPick.d > max) dtPick.d = max;
    renderDtGrid();
  }
  $('dt-prev').addEventListener('click', function () { shiftDtMonth(-1); });
  $('dt-next').addEventListener('click', function () { shiftDtMonth(1); });
  $('dt-grid').addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-dtd]') : null;
    if (!b) return;
    dtPick.d = +b.getAttribute('data-dtd');
    renderDtGrid();
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-dtq]'), function (b) {
    b.addEventListener('click', function () {
      var base = new Date();
      var k = b.getAttribute('data-dtq');
      if (k === 'tomorrow') base.setDate(base.getDate() + 1);
      else if (k === 'week') base.setDate(base.getDate() + 7);
      else if (k === 'month') base.setMonth(base.getMonth() + 1);
      dtPick.y = base.getFullYear(); dtPick.m = base.getMonth(); dtPick.d = base.getDate();
      renderDtGrid();
    });
  });
  $('dt-cancel').addEventListener('click', function () { $('dt-modal').hidden = true; });
  $('dt-ok').addEventListener('click', function () {
    var d = new Date(dtPick.y, dtPick.m, dtPick.d, 0, 0, 0, 0);
    $('dt-modal').hidden = true;
    if (dtPick.cb) dtPick.cb(d.toISOString());
  });

  function setDtLabel(btn, iso, ph) {
    if (!btn) return;
    if (iso) {
      btn.textContent = fmtDTLong(iso);
      btn.classList.add('set'); btn.classList.remove('unset');
    } else {
      btn.textContent = ph;
      btn.classList.remove('set'); btn.classList.add('unset');
    }
  }
  function refreshDtBtns() {
    setDtLabel($('proj-start-btn'), S.dt.start, '选择开始日期');
    setDtLabel($('proj-due-btn'), S.dt.due, '选择结束日期');
    setDtLabel($('due-btn'), S.dt.dueEdit, '选择日期');
  }
  $('proj-start-btn').addEventListener('click', function () {
    openDtPicker(S.dt.start || dayStartISO(), function (iso) {
      S.dt.start = iso; refreshDtBtns();
    }, '选择开始日期');
  });
  $('proj-due-btn').addEventListener('click', function () {
    openDtPicker(S.dt.due || S.dt.start || dayStartISO(), function (iso) {
      S.dt.due = iso; refreshDtBtns();
    }, '选择预计结束日期');
  });
  $('due-btn').addEventListener('click', function () {
    openDtPicker(S.dt.dueEdit || dayStartISO(), function (iso) {
      S.dt.dueEdit = iso; refreshDtBtns();
    }, '修改预计结束日期');
  });

  // ---------- 可见范围选择器 ----------
  function visPickerHtml(selected) {
    var list = knownPeople();
    var html = '<button type="button" class="vis-chip all' + (!selected.length ? ' on' : '') +
      '" data-visall="1">所有人都能看</button>';
    list.forEach(function (p) {
      if (S.me && p.key === authorKey(S.me.name)) return;   // 不用选自己，自己总是看得到
      html += '<button type="button" class="vis-chip' + (selected.indexOf(p.key) >= 0 ? ' on' : '') +
        '" data-viskey="' + esc(p.key) + '">' + esc(p.name) + '</button>';
    });
    if (!list.length) html += '<span class="vis-empty">同事还没在系统里填过名字，暂时只能选「所有人」</span>';
    return html;
  }
  function renderVisPicker(which) {
    var box = $(which === 'proj' ? 'proj-vis' : 'item-vis');
    if (!box) return;
    var sel = which === 'proj' ? S.projVisible : S.itemVisible;
    box.innerHTML = visPickerHtml(sel);
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var chip = t.closest('.vis-chip');
    if (!chip) return;
    var wrap = chip.parentNode;
    var which = wrap && wrap.id === 'proj-vis' ? 'proj' : 'item';
    var arr = which === 'proj' ? S.projVisible : S.itemVisible;
    if (chip.hasAttribute('data-visall')) {
      arr.length = 0;
    } else {
      var k = chip.getAttribute('data-viskey');
      var at = arr.indexOf(k);
      if (at >= 0) arr.splice(at, 1); else arr.push(k);
    }
    if (which === 'proj') S.projVisible = arr; else S.itemVisible = arr;
    renderVisPicker(which);
  });

  $('mine-progress').addEventListener('input', updateCount);
  function updateCount() {
    var v = $('mine-progress').value;
    $('progress-count').textContent = v.length + '/200';
  }

  // 项目表单显隐与提交
  $('btn-toggle-projects').addEventListener('click', function () {
    var body = $('projects-body');
    var collapsed = !body.classList.contains('collapsed');
    setProjectsCollapsed(collapsed);
  });
  function setProjectsCollapsed(collapsed) {
    var body = $('projects-body');
    var btn = $('btn-toggle-projects');
    if (!body || !btn) return;
    body.classList.toggle('collapsed', collapsed);
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    var t = btn.querySelector('.collapse-txt');
    if (t) t.textContent = collapsed ? '展开' : '收起';
    try { localStorage.setItem('pod_projects_collapsed', collapsed ? '1' : '0'); } catch (e) {}
  }
  function applyProjectsCollapse() {
    var c = false;
    try { c = localStorage.getItem('pod_projects_collapsed') === '1'; } catch (e) {}
    setProjectsCollapsed(c);
  }

  $('btn-toggle-project-form').addEventListener('click', function () {
    var f = $('project-form');
    if (f.hidden) setProjectsCollapsed(false);
    f.hidden = !f.hidden;
    if (!f.hidden) {
      $('proj-title').focus();
      // 默认开始日期设为今天
      if (!S.dt.start) S.dt.start = dayStartISO();
      refreshDtBtns();
      renderVisPicker('proj');
    }
  });
  $('btn-cancel-project').addEventListener('click', function () { $('project-form').hidden = true; });
  $('btn-add-project').addEventListener('click', addProject);

  async function addProject() {
    if (!syncIdentityFromInline()) { toast('请先填写你的名字'); $('me-name-inline').focus(); return; }
    var title = $('proj-title').value.trim();
    if (!title) { toast('请填写项目名称'); $('proj-title').focus(); return; }
    var startISO = S.dt.start;
    var dueISO = S.dt.due;
    if (!dueISO) { toast('请点「选择结束日期」设置预计结束日期'); $('proj-due-btn').focus(); return; }
    if (startISO && dayStr(new Date(dueISO)) <= dayStr(new Date(startISO))) { toast('结束日期要晚于开始日期'); return; }
    var payload = {
      author_key: authorKey(S.me.name),
      author_name: S.me.name,
      author_role: S.me.role,
      title: title,
      note: $('proj-note').value.trim(),
      status: 'active',
      start_at: dayStartISO(startISO),
      due_at: dayStartISO(dueISO),
      visible_to: S.projVisible.length ? S.projVisible.join(',') : 'all',
      deadline_edits: 0,
      deadline_history: [],
      ended_early: false,
      updated_at: new Date().toISOString()
    };
    var res = await cloud.database.from('progress_projects').insert(payload).select();
    if (res.error) { toast('添加失败：' + res.error.message); return; }
    // 若填写了当前进展，同步记为今日进展
    var created = (res.data && res.data[0]) || null;
    if (created && payload.note) {
      await cloud.database.from('progress_project_updates').insert({
        project_id: created.id,
        author_key: payload.author_key,
        author_name: payload.author_name,
        day: dayStr(),
        content: payload.note
      });
    }
    $('proj-title').value = ''; $('proj-note').value = '';
    S.dt.start = null; S.dt.due = null; S.projVisible = [];
    refreshDtBtns();
    $('project-form').hidden = true;
    await loadAll(); renderAll();
    toast('持续项目已添加，每天记得点「填写今日进展」');
  }

  $('btn-add-item').addEventListener('click', addMineItem);

  async function addMineItem() {
    if (!syncIdentityFromInline()) { toast('请先填写你的名字'); $('me-name-inline').focus(); return; }
    var content = $('mine-progress').value.trim();
    if (!content) { toast('先写下这一条，再点添加'); $('mine-progress').focus(); return; }

    var res = await cloud.database.from('progress_daily_items').insert({
      author_key: authorKey(S.me.name),
      author_name: S.me.name,
      author_role: S.me.role,
      day: dayStr(),
      content: content,
      visible_to: S.itemVisible.length ? S.itemVisible.join(',') : 'all'
    }).select();
    if (res.error) { toast('添加失败：' + (res.error.message || '请重试')); return; }

    $('mine-progress').value = '';
    S.itemVisible = [];
    renderVisPicker('item');
    updateCount();
    await loadAll();
    renderAll();
    $('mine-saved').hidden = false;
    setTimeout(function () { $('mine-saved').hidden = true; }, 2600);
    toast('已添加，接着写下一条');
    $('mine-progress').focus();
  }
  // 输入框里按 Enter 直接提交这一条（Shift+Enter 换行）
  $('mine-progress').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      addMineItem();
    }
  });

  // ---------- 建议（针对具体项目 / 具体工作，可点赞，也可直接点符号） ----------
  // 纯符号内容（如 👍）单独放大展示
  function isEmojiOnly(text) {
    var t = String(text || '').replace(/\s/g, '');
    return t.length > 0 && t.length <= 4 && !/[0-9a-zA-Z\u4e00-\u9fa5]/.test(t);
  }

  function openComment(targetKey, label) {
    var isInbox = String(targetKey || '').indexOf('inbox:') === 0;
    // 自己的事项只能看建议，不能自己给自己提
    var isSelf = !isInbox && isMineAuthor(ownerOfTarget(targetKey));
    var readOnly = isInbox || isSelf;
    S.commentTarget = { key: targetKey, day: dayStr(), label: isInbox ? '给我的建议' : (label || '建议') };
    $('comment-title').textContent = isInbox ? '给我的建议' : (label || '建议');
    $('quick-row').hidden = readOnly;
    var compose = document.querySelector('.comment-compose');
    if (compose) compose.hidden = readOnly;
    var desc = $('comment-desc');
    if (desc) desc.textContent = isInbox
      ? '同事在你负责的项目和今天的工作下面提的建议，都会汇总到这里。'
      : (isSelf ? '这些是同事给你的反馈；自己的事项不能自己给自己提建议。'
                : '任何人都可以提建议；不想打字时，直接点下面的符号也能表达。');
    if (!readOnly) renderQuickRow();
    renderCommentList();
    $('comment-modal').hidden = false;
  }
  function renderQuickRow() {
    var box = $('quick-row');
    if (!box || !S.commentTarget) return;
    box.innerHTML = QUICK.map(function (q) {
      return '<button type="button" class="quick-pill" data-quick="' + q.e + '" data-qkey="' + esc(S.commentTarget.key) +
        '" data-qlabel="' + esc(S.commentTarget.label) + '" title="直接发送「' + esc(q.t) + '」">' +
        '<span>' + q.e + '</span>' + esc(q.t) + '</button>';
    }).join('');
  }

  // 快捷符号 -> 直接生成一条建议
  async function sendQuick(emoji, key, label) {
    if (!S.me || !S.me.name) { toast('请先写下你的名字，才能给同事反馈'); switchView('mine'); $('me-name-inline').focus(); return; }
    if (!key) return;
    if (isMineAuthor(ownerOfTarget(key))) { toast('自己的事项不能自己给自己提建议'); return; }
    var myKey = authorKey(S.me.name);
    var day = dayStr();
    var dup = S.comments.filter(function (c) {
      if (c.target_key !== key || c.author_key !== myKey) return false;
      if (String(c.content || '').trim() !== emoji) return false;
      // 项目建议不限当天；其他工作的建议只算当天
      if (isProjTarget(key)) return true;
      return String(c.target_day || '').slice(0, 10) === day;
    })[0];
    if (dup) { toast('你已经送过 ' + emoji + ' 了'); return; }
    var res = await cloud.database.from('progress_comments').insert({
      entry_id: null, target_key: key, target_day: day,
      author_key: myKey, author_name: S.me.name + (S.me.role === 'boss' ? '（管理者）' : ''),
      content: emoji
    }).select();
    if (res.error) { toast('发送失败：' + res.error.message); return; }
    await loadAll();
    renderAll();
    if (!$('comment-modal').hidden) renderCommentList();
    toast('已送出 ' + emoji);
  }

  // 给我的建议：汇总别人针对我的项目 / 我的今日工作提的建议
  function inboxComments() {
    if (!S.me || !S.me.name) return [];
    var myKey = authorKey(S.me.name);
    var keys = S.projects.filter(function (p) { return p.author_key === myKey; })
      .map(function (p) { return PROJ_TARGET(p.id); });
    S.dailyItems.forEach(function (i) {
      if (i.author_key === myKey) keys.push(ITEM_TARGET(i.id));
    });
    var ek = ENTRY_TARGET(myKey, dayStr());
    return S.comments.filter(function (c) {
      if (c.author_key === myKey || c.parent_id) return false;
      return keys.indexOf(c.target_key) >= 0 || c.target_key === ek;
    });
  }

  function renderCommentList() {
    if (!S.commentTarget) return;
    var isInbox = String(S.commentTarget.key).indexOf('inbox:') === 0;
    var isSelf = !isInbox && isMineAuthor(ownerOfTarget(S.commentTarget.key));
    var list = isInbox ? inboxComments() : commentsFor(S.commentTarget.key, S.commentTarget.day);
    $('comment-list').innerHTML = list.length ? list.map(function (c) {
      return commentLineHtml(c, { withTarget: isInbox });
    }).join('') : '<p class="h-empty">' + (isInbox
      ? '暂时还没有人给你提建议。'
      : isSelf
        ? '这一条还没有同事提建议。同事在进度流里看到后，可以直接在这条下面反馈。'
        : '还没有建议，写下第一条吧，也可以直接点上面的符号。') + '</p>';
  }
  $('comment-send').addEventListener('click', async function () {
    if (!S.me || !S.me.name) { toast('请先在「我的填写」写下你的名字'); switchView('mine'); $('me-name-inline').focus(); return; }
    if (!S.commentTarget) return;
    var text = $('comment-input').value.trim();
    if (!text) { toast('请输入建议内容'); return; }
    var res = await cloud.database.from('progress_comments').insert({
      entry_id: null,
      target_key: S.commentTarget.key,
      target_day: S.commentTarget.day,
      author_key: authorKey(S.me.name),
      author_name: S.me.name + (S.me.role === 'boss' ? '（管理者）' : ''),
      content: text
    }).select();
    if (res.error) { toast('发送失败：' + res.error.message); return; }
    $('comment-input').value = '';
    await loadAll();
    renderCommentList();
    renderAll();
    toast('建议已发送');
  });

  // 点赞 / 取消点赞（一人一赞）
  async function toggleLike(commentId) {
    if (!S.me || !S.me.name) { toast('请先写下你的名字再点赞'); switchView('mine'); $('me-name-inline').focus(); return; }
    var key = authorKey(S.me.name);
    var mine = S.likes.filter(function (l) { return l.comment_id === commentId && l.author_key === key; })[0];
    var res;
    if (mine) {
      res = await cloud.database.from('progress_likes').delete().eq('id', mine.id);
    } else {
      res = await cloud.database.from('progress_likes').insert({
        comment_id: commentId, author_key: key, author_name: S.me.name
      }).select();
    }
    if (res.error) { toast('操作失败：' + res.error.message); return; }
    await loadAll();
    renderAll();
    if (!$('comment-modal').hidden) renderCommentList();
  }

  // 建议相关的统一事件委托：回复 / 提建议 / 点符号 / 点赞
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var rep = t.closest('[data-reply]');
    if (rep) { ev.preventDefault(); openReplyBox(rep); return; }
    var like = t.closest('[data-like]');
    if (like) { ev.preventDefault(); toggleLike(+like.getAttribute('data-like')); return; }
    var quick = t.closest('[data-quick]');
    if (quick) {
      ev.preventDefault();
      sendQuick(quick.getAttribute('data-quick'), quick.getAttribute('data-qkey'), quick.getAttribute('data-qlabel'));
      return;
    }
    var sug = t.closest('[data-suggest]');
    if (sug) {
      ev.preventDefault();
      openComment(sug.getAttribute('data-suggest'), sug.getAttribute('data-label'));
    }
  });

  // 就地展开回复框
  function openReplyBox(btn) {
    var line = btn.closest('.cmt-line');
    if (!line) return;
    var id = +btn.getAttribute('data-reply');
    var next = line.nextElementSibling;
    if (next && next.classList.contains('reply-box')) { next.parentNode.removeChild(next); return; }
    var c = S.comments.filter(function (x) { return +x.id === id; })[0];
    if (!c) return;
    if (!S.me || !S.me.name) { toast('请先写下你的名字再回复'); switchView('mine'); $('me-name-inline').focus(); return; }
    var box = document.createElement('div');
    box.className = 'reply-box';
    box.innerHTML = '<textarea rows="1" placeholder="回复 ' + esc(c.author_name) + '…"></textarea>' +
      '<button type="button" class="btn btn-primary btn-sm">发送</button>';
    line.parentNode.insertBefore(box, line.nextSibling);
    var ta = box.querySelector('textarea');
    var sb = box.querySelector('button');
    ta.focus();
    function go() { sendReply(id, ta.value); }
    sb.addEventListener('click', go);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); }
    });
  }

  async function sendReply(parentId, text) {
    text = String(text || '').trim();
    if (!text) { toast('写点内容再发送'); return; }
    if (!S.me || !S.me.name) { toast('请先写下你的名字'); switchView('mine'); $('me-name-inline').focus(); return; }
    var parent = S.comments.filter(function (x) { return +x.id === +parentId; })[0];
    if (!parent) return;
    var res = await cloud.database.from('progress_comments').insert({
      entry_id: null,
      target_key: parent.target_key,
      target_day: parent.target_day,
      parent_id: parent.id,
      author_key: authorKey(S.me.name),
      author_name: S.me.name + (S.me.role === 'boss' ? '（管理者）' : ''),
      content: text
    }).select();
    if (res.error) { toast('回复失败：' + res.error.message); return; }
    await loadAll();
    renderAll();
    if (!$('comment-modal').hidden) renderCommentList();
    toast('已回复');
  }

  // ---------- 历史 ----------
  function renderCalendar() {
    var d = new Date();
    $('cal-month').textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月';
    var first = new Date(d.getFullYear(), d.getMonth(), 1);
    var blank = first.getDay();
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var dataDays = {};
    S.entries.forEach(function (e) { dataDays[e.day] = true; });
    S.updates.forEach(function (u) {
      var pj = S.projects.filter(function (x) { return x.id === u.project_id; })[0];
      if (pj && !canSee(pj)) return;
      dataDays[String(u.day).slice(0, 10)] = true;
    });
    S.projects.forEach(function (p) {
      if (!canSee(p)) return;
      if (p.created_at) dataDays[String(p.created_at).slice(0, 10)] = true;
      if (p.done_date) dataDays[String(p.done_date).slice(0, 10)] = true;
    });
    var html = ['日', '一', '二', '三', '四', '五', '六'].map(function (w) {
      return '<div class="cal-head">' + w + '</div>';
    }).join('');
    for (var i = 0; i < blank; i++) html += '<div class="cal-day blank"></div>';
    for (var n = 1; n <= days; n++) {
      var ds = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(n);
      var cls = 'cal-day' + (dataDays[ds] ? ' has-data' : '') + (ds === dayStr() ? ' today' : '') + (ds === S.selectedDay ? ' selected' : '');
      html += '<div class="' + cls + '" data-day="' + ds + '">' + n + '</div>';
    }
    $('calendar').innerHTML = html;
    Array.prototype.forEach.call($('calendar').querySelectorAll('[data-day]'), function (el) {
      el.addEventListener('click', function () {
        S.selectedDay = el.getAttribute('data-day');
        renderCalendar(); renderHistory();
      });
    });
  }

  function renderHistory() {
    var q = ($('history-search').value || '').trim().toLowerCase();
    var day = S.selectedDay;
    var box = $('history-list');
    var dd = parseDay(day);

    // 以人为单位聚合当天记录
    var authors = {};
    S.entries.filter(function (e) { return e.day === day; }).forEach(function (e) {
      authors[e.author_key] = { key: e.author_key, name: e.author_name, entry: e, updated: e.updated_at };
    });
    // 当天一条条的「其他工作」
    S.dailyItems.filter(function (i) { return String(i.day).slice(0, 10) === day && canSee(i); }).forEach(function (i) {
      if (!authors[i.author_key]) authors[i.author_key] = { key: i.author_key, name: i.author_name, entry: null, updated: i.created_at };
      var a = authors[i.author_key];
      a.items = a.items || [];
      a.items.push(i);
      if (new Date(i.created_at) > new Date(a.updated)) a.updated = i.created_at;
    });
    // 当天有项目每日进展的人（看不到的项目不算）
    S.updates.filter(function (u) {
      if (String(u.day).slice(0, 10) !== day) return false;
      var pj = S.projects.filter(function (x) { return x.id === u.project_id; })[0];
      return !pj || canSee(pj);
    }).forEach(function (u) {
      if (!authors[u.author_key]) authors[u.author_key] = { key: u.author_key, name: u.author_name, entry: null, updated: u.updated_at };
      var a = authors[u.author_key];
      a.updates = a.updates || [];
      a.updates.push(u);
      if (new Date(u.updated_at) > new Date(a.updated)) a.updated = u.updated_at;
    });
    // 当天创建或结束的项目
    S.projects.forEach(function (p) {
      if (!canSee(p)) return;
      var createdDay = p.created_at ? String(p.created_at).slice(0, 10) : '';
      var doneDay = p.done_date ? String(p.done_date).slice(0, 10) : '';
      if (createdDay === day || doneDay === day) {
        if (!authors[p.author_key]) authors[p.author_key] = { key: p.author_key, name: p.author_name, entry: null, updated: p.updated_at };
        authors[p.author_key].projects = authors[p.author_key].projects || [];
        authors[p.author_key].projects.push(p);
      }
    });
    var list = Object.keys(authors).map(function (k) { return authors[k]; });

    if (q) list = list.filter(function (a) {
      var txt = a.name + ' ' + (a.entry ? a.entry.content : '') + ' ' +
        (a.items || []).map(function (i) { return i.content; }).join(' ') + ' ' +
        (a.updates || []).map(function (u) { return u.content; }).join(' ') + ' ' +
        (a.projects || []).map(function (p) { return p.title + ' ' + (p.note || ''); }).join(' ');
      return txt.toLowerCase().indexOf(q) >= 0;
    });
    list.sort(function (a, b) { return new Date(b.updated) - new Date(a.updated); });

    if (!list.length) { box.innerHTML = '<div class="h-empty">这一天还没有记录</div>'; return; }
    box.innerHTML = list.map(function (a) {
      var h = '<div class="h-item"><div class="h-date"><b>' + dd.getDate() + '</b>' + (dd.getMonth() + 1) + '月</div><div class="h-body">';
      h += '<b>' + esc(a.name) + '</b> <span class="tip">' + esc(fmtTime(a.updated)) + '</span>';
      (a.updates || []).forEach(function (u) {
        var pj = S.projects.filter(function (x) { return x.id === u.project_id; })[0];
        h += '<p class="tip">◆ ' + esc(pj ? pj.title : '持续项目') + ' · 进展：' + esc(u.content) + '</p>';
      });
      (a.projects || []).forEach(function (p) {
        h += '<p class="tip">' + (p.status === 'done' ? '✓ ' : '＋ ') + esc(p.title) +
          (p.status === 'done' ? (p.ended_early ? '（提前结束）' : '（已结束）') : '（新建项目）') + '</p>';
      });
      (a.items || []).forEach(function (i) {
        h += '<p>· ' + esc(i.content) + '</p>';
      });
      if (!(a.items || []).length && a.entry && a.entry.content) h += '<p>' + esc(a.entry.content) + '</p>';
      // 建议：当天发生进展的项目 + 当天其他工作条目，各自挂的建议
      var seen = {};
      function pushComment(c) {
        if (seen[c.id]) return;
        seen[c.id] = 1;
        var ls = likesFor(c.id);
        h += '<p class="h-comment">└ ' + esc(c.author_name) + '：' + esc(c.content) +
          (ls.length ? ' <span class="tip">👍' + ls.length + '</span>' : '') + '</p>';
      }
      (a.updates || []).forEach(function (u) {
        commentsFor(PROJ_TARGET(u.project_id), day).forEach(function (c) {
          if (String(c.created_at).slice(0, 10) === day) pushComment(c);
        });
      });
      (a.items || []).forEach(function (i) {
        commentsFor(ITEM_TARGET(i.id), day).forEach(pushComment);
      });
      commentsFor(ENTRY_TARGET(a.key, day), day).forEach(pushComment);
      h += '</div></div>';
      return h;
    }).join('');
  }
  $('history-search').addEventListener('input', renderHistory);

  // ---------- AI 助手 ----------
  async function ensureModel() {
    if (S.model) return S.model;
    var models = await cloud.llm.models.list();
    if (!models || !models.length) throw new Error('暂无可用模型');
    var m = models.filter(function (x) { return x.disabled !== true; })[0];
    if (!m) throw new Error('暂无可用模型');
    S.model = m;
    return m;
  }

  async function callAI(systemPrompt, userPrompt) {
    var model = await ensureModel();
    var answer = '';
    var stream = cloud.llm.chat.completions.create({
      model: model.id,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      stream: true,
      temperature: 0.4
    });
    for await (var chunk of stream) {
      var delta = chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
      if (delta && delta.content) answer += delta.content;
    }
    return answer.trim();
  }

  var _b = CFG.brand || {};
  var AI_SYSTEM = '你是「' + (_b.name || '团队') + '」的进展同步写作助手。成员用一两句话汇报当天工作或项目进展。'
    + '你的输出必须是纯文本，不要解释、不要加引号、不要加前缀，直接给出可用的一句话。不得编造具体数字或事实。';

  function setAiBusy(busy, label) {
    S.aiBusy = busy;
    Array.prototype.forEach.call(document.querySelectorAll('.ai-btn'), function (b) {
      b.disabled = busy; b.style.opacity = busy ? '.5' : '1';
    });
    if (busy) showAiTip((label || 'AI 正在处理') + '…');
  }
  function showAiTip(text) {
    $('ai-tip').hidden = false;
    $('ai-tip').textContent = text;
  }
  function hideAiTip() { $('ai-tip').hidden = true; }

  function safeOutput(text) {
    return String(text || '').replace(/^["'“”「」\s]+|["'“”「」\s]+$/g, '').slice(0, 300);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.ai-btn'), function (btn) {
    btn.addEventListener('click', async function () {
      if (S.aiBusy) return;
      var action = btn.getAttribute('data-ai');
      var current = $('mine-progress').value.trim();
      var prompt;
      if (action === 'correct') {
        if (!current) { toast('先写点内容再校正'); return; }
        prompt = '校正并润色下面这句工作汇报：修正错别字、标点和语病，保持原意与事实，不超过 100 字。\n原文：' + current;
      } else if (action === 'distill') {
        if (!current) { toast('先写点内容再提炼'); return; }
        prompt = '把下面这段工作汇报提炼成一句简明扼要的话，突出完成的事项与结果，不超过 60 字。\n原文：' + current;
      } else {
        prompt = '请给出一句生物科技公司员工“当日工作进展”的示范写法作为帮填参考，包含完成的事项和结果，不超过 60 字。不要编造具体数字。' +
          (current ? '\n我已写的内容（供参考，不要照抄）：' + current : '');
      }
      setAiBusy(true, action === 'correct' ? '校正中' : action === 'distill' ? '提炼中' : '生成示范中');
      try {
        var out = safeOutput(await callAI(AI_SYSTEM, prompt));
        if (!out) throw new Error('空结果');
        if (action === 'fill') {
          showAiTip('示范：' + out + '　（可复制修改，不会覆盖你已写的内容）');
        } else {
          $('mine-progress').value = out;
          updateCount();
          hideAiTip();
          toast('已' + (action === 'correct' ? '校正' : '提炼') + '，请确认后保存');
        }
      } catch (err) {
        var code = err && err.error && err.error.code;
        var msg = code && code.indexOf('quota') === 0 ? 'AI 额度不足，请稍后再试'
          : code && code.indexOf('auth') === 0 ? 'AI 服务暂不可用，请稍后重试'
          : 'AI 暂时不可用，可手动填写';
        showAiTip(msg + (err && err.message ? '（' + err.message.slice(0, 60) + '）' : ''));
      } finally {
        setAiBusy(false);
      }
    });
  });

  // ---------- 分享 ----------
  function shareUrl() {
    var url = location.href.split('#')[0];
    if (!/[?&]sharecode=/.test(url)) {
      var seed = location.search.match(/[?&]sharecode=([^&]+)/);
      url += (url.indexOf('?') >= 0 ? '&' : '?') + 'sharecode=' + (seed ? seed[1] : (W.shareCode || ''));
    }
    return url;
  }
  function copyShareLink() {
    var url = shareUrl();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast('链接已复制'); },
        function () { prompt('复制链接：', url); });
    } else {
      prompt('复制链接：', url);
    }
  }

  // 「拉人进群」：入口二维码 + 可保存的海报图
  $('btn-share-link').addEventListener('click', function () {
    $('share-modal').hidden = false;
  });
  var btnCopy = $('btn-copy-link');
  if (btnCopy) btnCopy.addEventListener('click', copyShareLink);

  var btnReload = $('btn-reload');
  if (btnReload) btnReload.addEventListener('click', function () {
    toast('正在重新同步…');
    loadAll().then(function (ok) { renderAll(); toast(ok ? '已同步最新数据' : '云端暂时没响应，稍后自动再试'); });
  });

  function loadImg(src) {
    // 静态资源需要带 sharecode，否则 403
    if (src.indexOf('://') < 0 && src.indexOf('?') < 0) {
      var sc = location.search.match(/[?&]sharecode=([^&]+)/);
      if (sc) src += '?sharecode=' + encodeURIComponent(sc[1]);
    }
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('图片加载失败')); };
      im.src = src;
    });
  }

  // 生成「入口海报」：logo + 标题 + 二维码 + 三步说明
  async function buildEntryImage() {
    var W = 900, H = 1300, pad = 64;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var c = cv.getContext('2d');

    // 背景
    var g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#241a12'); g.addColorStop(.55, '#4a2c12'); g.addColorStop(1, '#1a1a18');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalAlpha = .08; c.fillStyle = '#FF8922';
    for (var dot = 0; dot < 900; dot++) {
      c.beginPath(); c.arc(Math.random() * W, Math.random() * H, 1.6, 0, 6.284); c.fill();
    }
    c.globalAlpha = 1;

    // logo
    try {
      var mk = await loadImg('assets/mark.png');
      c.drawImage(mk, pad, 66, 76, 76);
    } catch (e) { /* 无 logo 不影响 */ }

    c.fillStyle = '#FFB26B'; c.font = '600 26px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText((_b.name || '团队') + ' · 进展同步', pad + 96, 100);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '500 22px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('每天一句，团队同频', pad + 96, 138);

    c.fillStyle = '#fff'; c.font = '700 62px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText(_b.appName || '工作日记', pad, 268);
    c.fillStyle = '#FFC08A'; c.font = '500 27px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('持续项目挂到底 · 今日其他工作当天清 · 建议随时提', pad, 318);

    // 白卡 + 二维码
    var cy = 380;
    c.fillStyle = '#fff';
    roundRect(c, pad, cy, W - pad * 2, 640, 32); c.fill();

    c.fillStyle = '#231d18'; c.font = '700 34px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('微信长按识别 · 直接进入', pad + 44, cy + 74);

    try {
      var qr = await loadImg('assets/qr.png');
      var qs = 400;
      c.drawImage(qr, pad + 44, cy + 108, qs, qs);
      // 右侧说明
      var tx = pad + 44 + qs + 40;
      var ty = cy + 150;
      c.fillStyle = '#8a7f75'; c.font = '500 24px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('不用注册', tx, ty);
      c.fillStyle = '#231d18'; c.font = '700 30px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('打开就能用', tx, ty + 44);
      c.fillStyle = '#8a7f75'; c.font = '500 24px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('第一次进入', tx, ty + 110);
      c.fillStyle = '#231d18'; c.font = '700 30px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('添加到桌面', tx, ty + 154);
      c.fillStyle = '#8a7f75'; c.font = '500 24px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('以后像 App', tx, ty + 220);
      c.fillStyle = '#231d18'; c.font = '700 30px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      c.fillText('点图标就进', tx, ty + 264);
    } catch (e) {
      c.fillStyle = '#c25b5b'; c.font = '500 26px sans-serif';
      c.fillText('二维码图片缺失，请用链接方式分享', pad + 44, cy + 200);
    }

    // 底部说明
    c.fillStyle = 'rgba(255,255,255,.86)'; c.font = '500 26px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('① 持续项目：设开始 / 预计结束，每天记一句进展', pad, cy + 720);
    c.fillText('② 今日其他工作：一条一条写，当天展示', pad, cy + 768);
    c.fillText('③ 每条工作下都能收到建议，点符号 3 秒反馈', pad, cy + 816);

    c.fillStyle = 'rgba(255,255,255,.4)'; c.font = '500 21px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText(shareUrl().replace(/^https?:\/\//, ''), pad, H - 56);

    return cv.toDataURL('image/png');
  }

  var btnEntry = $('btn-build-entry');
  if (btnEntry) btnEntry.addEventListener('click', async function () {
    btnEntry.disabled = true;
    var old = btnEntry.textContent;
    btnEntry.textContent = '正在生成…';
    try {
      var url = await buildEntryImage();
      $('image-title').textContent = '入口图 · 发到群里，长按识别即可进入';
      $('share-img').src = url;
      $('img-download').onclick = function () {
        var a = document.createElement('a');
        a.href = url; a.download = (_b.shortName || '进展同步') + '-入口图.png'; a.click();
      };
      $('share-modal').hidden = true;
      $('image-modal').hidden = false;
      if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) toast('图片已生成，长按图片即可保存到相册');
    } catch (e) {
      toast('生成失败：' + (e && e.message ? e.message : '请重试'));
    } finally {
      btnEntry.disabled = false;
      btnEntry.textContent = old;
    }
  });

  $('btn-share-image').addEventListener('click', function () { buildShareImage(); });

  function wrapText(ctx, text, maxWidth) {
    var lines = [], line = '';
    String(text).split('').forEach(function (ch) {
      var test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = ch; }
      else line = test;
    });
    if (line) lines.push(line);
    return lines;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function buildShareImage() {
    var W = 750, pad = 44, y = 0;
    var today = dayStr();

    // 以人为单位：今日填报者 + 有进行中项目者
    var authors = {};
    S.entries.filter(function (e) { return e.day === today; }).forEach(function (e) {
      authors[e.author_key] = { key: e.author_key, name: e.author_name, role: e.author_role, updated: e.updated_at, entry: e };
    });
    S.projects.forEach(function (p) {
      if (p.status === 'done' || !canSee(p)) return;
      if (!authors[p.author_key]) authors[p.author_key] = { key: p.author_key, name: p.author_name, role: p.author_role, updated: p.updated_at, entry: null };
    });
    S.dailyItems.forEach(function (i) {
      if (String(i.day).slice(0, 10) !== today || !canSee(i)) return;
      if (!authors[i.author_key]) authors[i.author_key] = { key: i.author_key, name: i.author_name, role: i.author_role, updated: i.created_at, entry: null };
    });
    var list = Object.keys(authors).map(function (k) { return authors[k]; });
    var myKey = S.me ? authorKey(S.me.name) : null;
    list.sort(function (a, b) {
      var am = myKey && a.key === myKey, bm = myKey && b.key === myKey;
      if (am !== bm) return am ? -1 : 1;
      return (b.role === 'boss') - (a.role === 'boss') || new Date(b.updated) - new Date(a.updated);
    });

    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var tmp = document.createElement('canvas').getContext('2d');
    tmp.font = '28px sans-serif';
    var height = 300;
    var blocks = [];
    list.forEach(function (a) {
      var projs = activeProjectsOf(a.key);
      var its = dailyItemsOf(a.key, today);
      var texts = its.length ? its.map(function (i) { return '· ' + i.content; })
        : (a.entry && a.entry.content ? [a.entry.content] : []);
      var lines = [];
      texts.forEach(function (t) { lines = lines.concat(wrapText(tmp, t, W - pad * 2 - 20)); });
      var cmts = [];
      projs.forEach(function (p) {
        cmts = cmts.concat(commentsFor(PROJ_TARGET(p.id), today).filter(function (c) {
          return String(c.created_at).slice(0, 10) === today;
        }));
      });
      its.forEach(function (i) { cmts = cmts.concat(commentsFor(ITEM_TARGET(i.id), today)); });
      if (!its.length) cmts = cmts.concat(commentsFor(ENTRY_TARGET(a.key, today), today));
      var h = 70 + projs.length * 112 + lines.length * 40 + cmts.length * 52;
      blocks.push({ a: a, projs: projs, lines: lines, cmts: cmts, h: h });
      height += h + 20;
    });
    height += 90;
    canvas.width = W; canvas.height = height;

    // 背景
    var g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#241a12'); g.addColorStop(0.22, '#5a3310'); g.addColorStop(0.23, '#f7f6f4'); g.addColorStop(1, '#f7f6f4');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, height);

    // 右上角：绘制品牌圆环标识（开口环）
    (function () {
      var cx = W - pad - 34, cy = 62, r = 30;
      var lg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      lg.addColorStop(0, '#FF6200'); lg.addColorStop(1, '#FF8922');
      ctx.strokeStyle = lg; ctx.lineWidth = 11; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2 + 0.22, Math.PI / 2 - 0.22); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI / 2 + 0.22, Math.PI * 1.5 - 0.22); ctx.stroke();
    })();

    ctx.fillStyle = '#ff9a4d'; ctx.font = 'bold 22px sans-serif';
    ctx.fillText(_b.appName || '工作日记', pad, 62);
    ctx.fillStyle = '#ffc08a'; ctx.font = '18px sans-serif';
    ctx.fillText((_b.name || '团队') + ' · 进展同步', pad, 92);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 38px sans-serif';
    ctx.fillText(new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }), pad, 152);
    ctx.fillStyle = '#e8cdb6'; ctx.font = '20px sans-serif';
    ctx.fillText('今日 ' + list.length + ' 人 · 持续项目优先展示 · 让每一步进展都被看见', pad, 196);

    y = 270;
    blocks.forEach(function (b) {
      var a = b.a;
      ctx.fillStyle = '#fff';
      roundRect(ctx, pad - 8, y - 30, W - (pad - 8) * 2, b.h, 14);
      ctx.fill();
      ctx.fillStyle = a.role === 'boss' ? '#FF6200' : '#FF8922';
      ctx.beginPath(); ctx.arc(pad + 14, y, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(avatarText(a.name), pad + 14, y + 7);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#231d18'; ctx.font = 'bold 24px sans-serif';
      ctx.fillText(a.name + (a.role === 'boss' ? ' · 管理者' : ''), pad + 46, y + 8);
      ctx.fillStyle = '#a89b90'; ctx.font = '16px sans-serif';
      ctx.textAlign = 'right'; ctx.fillText(fmtTime(a.updated), W - pad, y + 6); ctx.textAlign = 'left';

      var ty = y + 48;
      // 第一类：持续项目（优先）
      b.projs.forEach(function (p) {
        var pct = planPercent(p);
        ctx.fillStyle = '#E86300'; ctx.font = 'bold 21px sans-serif';
        ctx.fillText('◆ ' + p.title.slice(0, 22) + '　' + pct + '%', pad + 4, ty + 8);
        ty += 32;
        if (p.due_at) {
          ctx.fillStyle = '#b59a84'; ctx.font = '16px sans-serif';
          ctx.fillText('   时间进度 ' + pct + '% · 预计结束 ' + fmtDT(p.due_at), pad + 4, ty + 6);
          ty += 28;
        }
        var tu = updateOfDay(p.id, today);
        ctx.fillStyle = tu ? '#6d5137' : '#b0a094';
        ctx.font = '18px sans-serif';
        ctx.fillText('   ' + (tu ? '今日：' + tu.content.slice(0, 26) : '今日暂无更新'), pad + 4, ty + 6);
        ty += 32;
      });
      // 第二类：今日其他工作
      if (b.lines.length) {
        ctx.fillStyle = '#3d322a'; ctx.font = '26px sans-serif';
        b.lines.forEach(function (ln) { ctx.fillText(ln, pad + 4, ty); ty += 40; });
      }
      // 建议（含点赞）
      b.cmts.forEach(function (c) {
        var n = likesFor(c.id).length;
        ctx.fillStyle = '#FF6200'; ctx.font = '20px sans-serif';
        ctx.fillText('└ ' + c.author_name + '：' + c.content.slice(0, 30) + (n ? ' 👍' + n : ''), pad + 12, ty + 6);
        ty += 40;
      });
      y += b.h + 20;
    });

    ctx.fillStyle = '#a89b90'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((_b.name || '团队') + ' · ' + (_b.slogan || '让每一步进展都被看见'), W / 2, height - 40);
    ctx.textAlign = 'left';

    var url = canvas.toDataURL('image/png');
    $('share-img').src = url;
    $('img-download').onclick = function () {
      var a = document.createElement('a');
      a.href = url; a.download = (_b.shortName || '进展同步') + '-日报-' + today + '.png'; a.click();
    };
    $('image-modal').hidden = false;
  }

  // ---------- 弹层 / 导航 ----------
  Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (el) {
    el.addEventListener('click', function () { $(el.getAttribute('data-close')).hidden = true; });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.modal'), function (m) {
    m.addEventListener('click', function (ev) { if (ev.target === m) m.hidden = true; });
  });

  function switchView(view) {
    ['today', 'history', 'mine'].forEach(function (v) {
      var el = $('view-' + v); if (el) el.hidden = (v !== view);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === view);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.bn'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === view);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function (el) {
    el.addEventListener('click', function () { switchView(el.getAttribute('data-view')); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-jump]'), function (el) {
    el.addEventListener('click', function () { switchView(el.getAttribute('data-jump')); });
  });
  // 提醒面板里的「去填写 / 去更新」按钮（动态生成，走委托）
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-rm]') : null;
    if (!b) return;
    switchView('mine');
    if (!S.me || !S.me.name) $('me-name-inline').focus();
  });
  var fabBtn = $('fab');
  if (fabBtn) fabBtn.addEventListener('click', function () { switchView('mine'); });

  // 身份切换
  $('btn-me').addEventListener('click', function () {
    $('me-name').value = S.me ? S.me.name : '';
    $('me-role').value = S.me ? S.me.role : 'member';
    $('me-modal').hidden = false;
  });
  $('me-save').addEventListener('click', function () {
    var name = $('me-name').value.trim();
    if (!name) { toast('姓名不能为空'); return; }
    S.me = { name: name, role: $('me-role').value };
    saveMe(S.me);
    $('me-name-inline').value = name;
    $('me-role-inline').value = S.me.role;
    identityEditing = false;
    renderIdentity();
    updateMeAvatar();
    $('me-modal').hidden = true;
    renderAll();
    toast('身份已更新');
  });
  $('me-reset').addEventListener('click', async function () {
    if (!window.confirm('确定清空本机身份？云端已保存的进度不会被删除。')) return;
    localStorage.removeItem('pod_me');
    location.reload();
  });

  // ---------- PWA 安装引导 ----------
  var deferredPrompt = null;
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function initPWA() {
    var banner = $('install-banner');
    var state = $('install-state');
    var panelBtn = $('btn-install-panel');
    var installBtn = $('btn-install');

    if (isStandalone()) {
      // 已经是安装态，不显示引导
      if (state) state.textContent = '✓ 已安装到桌面，可直接使用';
      return;
    }
    // 记住用户关闭
    var dismissed = false;
    try { dismissed = localStorage.getItem('pod_install_dismissed') === '1'; } catch (e) {}

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      if (!dismissed && banner) banner.hidden = false;
      if (panelBtn) panelBtn.hidden = false;
      var tip = $('install-banner-tip');
      if (tip) tip.textContent = '点「安装」，像 App 一样一键打开';
    });

    function doInstall() {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function (r) {
          if (r.outcome === 'accepted') toast('正在安装到桌面…');
          deferredPrompt = null;
          if (banner) banner.hidden = true;
        });
      } else {
        // iOS Safari 等不支持 beforeinstallprompt 的浏览器：给出手动指引
        var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        if (isIOS) {
          toast('点底部「分享」→「添加到主屏幕」');
        } else {
          toast('请点浏览器菜单 →「安装应用 / 添加到主屏幕」');
        }
        switchView('mine');
      }
    }
    if (installBtn) installBtn.addEventListener('click', doInstall);
    if (panelBtn) panelBtn.addEventListener('click', doInstall);
    var closeBtn = $('install-banner-close');
    if (closeBtn) closeBtn.addEventListener('click', function () {
      if (banner) banner.hidden = true;
      try { localStorage.setItem('pod_install_dismissed', '1'); } catch (e) {}
    });

    window.addEventListener('appinstalled', function () {
      if (banner) banner.hidden = true;
      if (state) state.textContent = '✓ 已安装到桌面，可直接使用';
      toast('安装成功，下次从桌面图标打开即可');
    });
  }

  // ---------- 启动 ----------
  async function boot() {
    var me = loadMe();
    if (me && me.name) {
      S.me = me;
      $('me-name-inline').value = me.name;
      $('me-role-inline').value = me.role || 'member';
    }
    renderIdentity();
    showShell(); // 打开即进入，无需登录
    initPWA();
    try {
      await loadAll();
      // 预热模型列表（失败不影响主流程）
      cloud.llm.models.list().then(function (m) { S.model = (m || []).filter(function (x) { return x.disabled !== true; })[0] || null; }).catch(function () {});
      renderAll();
      renderIdPick();
      if (S.me && S.me.name) upsertPeople();
    } catch (err) {
      toast('云端数据加载失败，请刷新重试');
    }
  }
  boot();
})();
