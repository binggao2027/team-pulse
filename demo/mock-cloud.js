/* 演示用云数据库模拟器 —— 让预览页不依赖任何后端即可运行。
   仅用于 GitHub Pages 演示；正式部署请使用真实 WorkBuddy 云 SDK。 */
(function () {
  'use strict';

  var KEY = 'team_pulse_demo_db_v2';
  var day = function (offset) {
    var d = new Date();
    d.setDate(d.getDate() + (offset || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  var iso = function (h, m) {
    var d = new Date();
    d.setHours(h || 10, m || 0, 0, 0);
    return d.toISOString();
  };

  function seed() {
    return {
      progress_people: [
        { id: 'p1', author_key: '陈思远', name: '陈思远', role: '负责人', updated_at: iso(9, 0) },
        { id: 'p2', author_key: '林悦', name: '林悦', role: '产品', updated_at: iso(9, 1) },
        { id: 'p3', author_key: '赵启明', name: '赵启明', role: '研发', updated_at: iso(9, 2) },
        { id: 'p4', author_key: '周然', name: '周然', role: '市场', updated_at: iso(9, 3) },
        { id: 'p5', author_key: '吴桐', name: '吴桐', role: '客户成功', updated_at: iso(9, 4) }
      ],
      progress_projects: [
        { id: 'j1', author_key: '陈思远', author_name: '陈思远', title: 'Q4 重点客户续约方案',
          note: '已完成客户分层，正在推进前 3 家的续约沟通', start_at: day(-18) + 'T00:00:00.000Z',
          due_at: day(6) + 'T00:00:00.000Z', status: 'active', deadline_edits: 0, updated_at: iso(17, 12) },
        { id: 'j2', author_key: '林悦', author_name: '林悦', title: '新版本上线前用户调研',
          note: '访谈完成 8 位，正在整理共性反馈', start_at: day(-10) + 'T00:00:00.000Z',
          due_at: day(2) + 'T00:00:00.000Z', status: 'active', deadline_edits: 1, updated_at: iso(16, 40) },
        { id: 'j3', author_key: '赵启明', author_name: '赵启明', title: '数据看板性能优化',
          note: '首屏加载从 3.2s 降到 1.4s，继续处理大数据量场景', start_at: day(-25) + 'T00:00:00.000Z',
          due_at: day(-1) + 'T00:00:00.000Z', status: 'active', deadline_edits: 0, updated_at: iso(15, 20) },
        { id: 'j4', author_key: '周然', author_name: '周然', title: '行业峰会展示材料',
          note: '主视觉与演讲稿已定稿', start_at: day(-30) + 'T00:00:00.000Z',
          due_at: day(-12) + 'T00:00:00.000Z', status: 'done', ended_early: true,
          done_date: day(-13), updated_at: iso(11, 0) }
      ],
      progress_project_updates: [
        { id: 'u1', project_id: 'j1', author_key: '陈思远', author_name: '陈思远', day: day(0),
          content: '今天和 A 客户确认了续约条款，法务明天出合同。', created_at: iso(17, 12), updated_at: iso(17, 12) },
        { id: 'u2', project_id: 'j2', author_key: '林悦', author_name: '林悦', day: day(0),
          content: '完成第 8 位用户访谈，发现「导出报表」是被提及最多的需求。', created_at: iso(16, 40), updated_at: iso(16, 40) },
        { id: 'u3', project_id: 'j3', author_key: '赵启明', author_name: '赵启明', day: day(-1),
          content: '缓存策略调整完成，大数据量下仍有卡顿。', created_at: iso(15, 20), updated_at: iso(15, 20) },
        { id: 'u4', project_id: 'j1', author_key: '陈思远', author_name: '陈思远', day: day(-1),
          content: '完成三家重点客户的分层与联系人梳理。', created_at: iso(17, 5), updated_at: iso(17, 5) }
      ],
      progress_daily_items: [
        { id: 'd1', author_key: '陈思远', author_name: '陈思远', day: day(0), content: '跟进 A 客户合同，对齐法务与销售节奏', created_at: iso(17, 15) },
        { id: 'd2', author_key: '林悦', author_name: '林悦', day: day(0), content: '整理用户访谈结论，输出需求优先级草案', created_at: iso(16, 45) },
        { id: 'd3', author_key: '赵启明', author_name: '赵启明', day: day(0), content: '修复看板导出时的字段错位问题', created_at: iso(15, 30) },
        { id: 'd4', author_key: '周然', author_name: '周然', day: day(0), content: '对接峰会场地物料，确认搭建时间', created_at: iso(14, 10) },
        { id: 'd5', author_key: '吴桐', author_name: '吴桐', day: day(-1), content: '汇总本周客户反馈并同步给产品', created_at: iso(17, 0) }
      ],
      progress_entries: [
        { id: 'e1', author_key: '陈思远', author_name: '陈思远', day: day(0), updated_at: iso(17, 15) },
        { id: 'e2', author_key: '林悦', author_name: '林悦', day: day(0), updated_at: iso(16, 45) },
        { id: 'e3', author_key: '赵启明', author_name: '赵启明', day: day(0), updated_at: iso(15, 30) },
        { id: 'e4', author_key: '周然', author_name: '周然', day: day(0), updated_at: iso(14, 10) },
        { id: 'e5', author_key: '吴桐', author_name: '吴桐', day: day(-1), updated_at: iso(17, 0) }
      ],
      progress_comments: [
        { id: 'c1', author_key: '林悦', author_name: '林悦', target_type: 'daily', target_id: 'd3',
          content: '这个修复很及时，导出报表受影响的用户挺多。', created_at: iso(16, 0) },
        { id: 'c2', author_key: '陈思远', author_name: '陈思远', target_type: 'project', target_id: 'j2',
          content: '建议把「导出报表」放进下个迭代的候选清单。', created_at: iso(17, 0) }
      ],
      progress_likes: [
        { id: 'l1', author_key: '林悦', comment_id: 'c1' },
        { id: 'l2', author_key: '赵启明', comment_id: 'c2' },
        { id: 'l3', author_key: '周然', comment_id: 'c2' }
      ]
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  var db = load() || seed();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {}
  }

  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function Query(table) {
    this._t = table; this._f = []; this._o = []; this._n = null;
    this._ins = null; this._upd = null; this._del = false;
  }
  Query.prototype.select = function () { return this; };
  Query.prototype.eq = function (k, v) { this._f.push([k, v]); return this; };
  Query.prototype.order = function (k, opt) { this._o.push([k, opt && opt.ascending !== false]); return this; };
  Query.prototype.limit = function (n) { this._n = n; return this; };
  Query.prototype.insert = function (payload) {
    this._ins = (Array.isArray(payload) ? payload : [payload]).map(function (r) {
      return Object.assign({ id: uid() }, r);
    });
    return this;
  };
  Query.prototype.update = function (patch) { this._upd = patch; return this; };
  Query.prototype.delete = function () { this._del = true; return this; };

  Query.prototype.then = function (resolve, reject) {
    try {
      var name = this._t;
      var rows = (db[name] || (db[name] = [])).slice();
      var self = this;
      var match = function (r) {
        return self._f.every(function (f) { return String(r[f[0]]) === String(f[1]); });
      };
      if (this._ins) {
        this._ins.forEach(function (r) { rows.push(r); });
        db[name] = rows;
      } else if (this._upd || this._del) {
        var target = rows.filter(match);
        if (this._del) db[name] = rows.filter(function (r) { return !match(r); });
        else target.forEach(function (r) { Object.assign(r, self._upd); });
        save();
        resolve({ data: target, error: null });
        return;
      }
      rows = rows.filter(match);
      this._o.forEach(function (o) {
        rows.sort(function (a, b) {
          var av = a[o[0]] == null ? '' : String(a[o[0]]);
          var bv = b[o[0]] == null ? '' : String(b[o[0]]);
          return av === bv ? 0 : (av > bv ? 1 : -1) * (o[1] ? 1 : -1);
        });
      });
      if (this._n) rows = rows.slice(0, this._n);
      db[name] = rows;
      save();
      resolve({ data: rows, error: null });
    } catch (e) {
      resolve({ data: [], error: { message: e.message } });
    }
  };
  Query.prototype.catch = function (fn) { return this.then(function () {}, fn); };

  window.WorkBuddyCloud = {
    createWorkBuddyCloud: function () {
      return {
        database: { from: function (t) { return new Query(t); } },
        llm: {
          models: { list: function () { return Promise.resolve([]); } },
          chat: { completions: { create: function () { return (async function* () {})(); } } }
        },
        __resetDemo: function () { localStorage.removeItem(KEY); db = seed(); save(); }
      };
    }
  };
})();
