/* ============================================================
   Supabase 데이터 계층 (REST) — 실패하면 앱은 localStorage로 계속 동작
   · 본 데이터: rentcar_staff / rentcar_todos / rentcar_vehicles / rentcar_insurance_list
   · AI 인식 함수 · 롯데·SK 빠른 계약(rentcar_quick_contracts): 지선님 계정 프로젝트
     (HR_CONFIG.AI_URL / AI_KEY — 비밀 키가 아닌 공개(publishable) 키만 들어갑니다)
   ============================================================ */
window.HR_DB = (function () {
  var cfg = window.HR_CONFIG || {};
  var base = String(cfg.SUPABASE_URL || '').replace(/\/+$/, '');
  var key = cfg.SUPABASE_KEY || '';
  var aiBase = String(cfg.AI_URL || cfg.SUPABASE_URL || '').replace(/\/+$/, '');
  var aiKey = cfg.AI_KEY || cfg.SUPABASE_KEY || '';
  var enabled = !!(base && key);
  var aiEnabled = !!(aiBase && aiKey);
  var lastError = null;

  function headers(k, extra) {
    var o = {
      apikey: k,
      Authorization: 'Bearer ' + k,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };
    Object.keys(extra || {}).forEach(function (name) { o[name] = extra[name]; });
    return o;
  }

  function request(root, authKey, path, opts) {
    if (!root || !authKey) return Promise.reject(new Error('DB 미설정'));
    opts = opts || {};
    return fetch(root + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: headers(authKey, opts.headers),
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          lastError = res.status + ' ' + t;
          var err = new Error(lastError);
          err.status = res.status;
          err.body = t;
          throw err;
        });
      }
      if (res.status === 204) return null;
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      lastError = null;
      return data;
    });
  }

  function call(path, opts) { return request(base, key, path, opts); }
  function aiCall(path, opts) { return request(aiBase, aiKey, path, opts); }

  function q(v) { return encodeURIComponent(v); }

  var API = {
    enabled: enabled,
    aiEnabled: aiEnabled,
    error: function () { return lastError; },

    /* ---- 직원 ---- */
    staffList: function () {
      return call('rentcar_staff?select=*&active=eq.true&order=created_at.asc');
    },
    staffAll: function () {
      return call('rentcar_staff?select=*&order=created_at.asc');
    },
    staffAdd: function (name, role, inviteCode) {
      var admin = (role === '대표님' || role === '팀장');
      return call('rentcar_staff', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: [{ name: name, role: role, is_admin: admin, invite_code: inviteCode, active: true }]
      }).then(function (rows) { return rows && rows[0]; });
    },
    staffUpdate: function (id, patch) {
      return call('rentcar_staff?id=eq.' + q(id), {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: patch
      });
    },
    staffDeactivate: function (id) {
      return API.staffUpdate(id, { active: false });
    },
    staffDelete: function (id) {
      return call('rentcar_staff?id=eq.' + q(id), { method: 'DELETE' });
    },
    staffByInvite: function (code) {
      return call('rentcar_staff?select=*&invite_code=eq.' + q(code) + '&active=eq.true&limit=1')
        .then(function (rows) { return rows && rows[0]; });
    },

    /* ---- 할 일 ---- */
    todosList: function () {
      return call('rentcar_todos?select=*&order=created_at.desc');
    },
    todoAdd: function (text, createdBy) {
      return call('rentcar_todos', {
        method: 'POST', headers: { Prefer: 'return=representation' },
        body: [{ text: text, checks: {}, created_by: createdBy || '' }]
      }).then(function (rows) { return rows && rows[0]; });
    },
    todoUpdateChecks: function (id, checks) {
      return call('rentcar_todos?id=eq.' + q(id), {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { checks: checks }
      });
    },
    todoDelete: function (id) {
      return call('rentcar_todos?id=eq.' + q(id), { method: 'DELETE' });
    },

    /* ---- 차량 ---- */
    vehiclesList: function () {
      return call('rentcar_vehicles?select=*&order=sort_order.asc');
    },
    vehicleUpdate: function (id, statusCode, memo, by) {
      return call('rentcar_vehicles?id=eq.' + q(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: {
          status_code: statusCode || '',
          memo: memo || '',
          updated_by: by || '',
          updated_at: new Date().toISOString()
        }
      });
    },

    /* ---- 보험보증 리스트 ---- */
    insuranceList: function (monthKey) {
      var f = monthKey ? '&month_key=eq.' + q(monthKey) : '';
      return call('rentcar_insurance_list?select=*' + f + '&order=row_no.asc');
    },
    insuranceAdd: function (row) {
      return call('rentcar_insurance_list', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: [row]
      }).then(function (rows) { return rows && rows[0]; });
    },
    insuranceUpdate: function (id, patch) {
      return call('rentcar_insurance_list?id=eq.' + q(id), {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: patch
      }).then(function (rows) { return rows && rows[0]; });
    },
    insuranceDelete: function (id) {
      return call('rentcar_insurance_list?id=eq.' + q(id), { method: 'DELETE' });
    },
    insuranceMaxNo: function (monthKey) {
      return call('rentcar_insurance_list?select=row_no&month_key=eq.' + q(monthKey) + '&order=row_no.desc&limit=1')
        .then(function (rows) { return rows && rows[0] ? rows[0].row_no : 0; });
    },

    /* ---- 롯데·SK 빠른 계약 (rentcar_quick_contracts) ---- */
    quickList: function () {
      return aiCall('rentcar_quick_contracts?select=*&order=created_at.desc&limit=120');
    },
    quickAdd: function (rec) {
      return aiCall('rentcar_quick_contracts', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: [rec]
      }).then(function (rows) { return rows && rows[0]; });
    },
    quickDelete: function (id) {
      return aiCall('rentcar_quick_contracts?id=eq.' + q(id), { method: 'DELETE' });
    }
  };

  return API;
})();
