/* ============================================================
   화성렌트카 통합 업무 — 앱 로직
   탭: 화성(계약서·청구서·보험보증) / 롯데 / SK / 차량현황 / To Do + 관리자
   ============================================================ */
(function () {
  'use strict';

  var D = window.HR_DATA;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var STORE = {
    claim: 'hr_claim_v4',
    rows: 'hr_rows_v4',
    veh: 'hr_vehicles_v4',
    todo: 'hr_todo_v4',
    staff: 'hr_staff_v4',
    quickLocal: 'hr_quick_local_v1',
    vehRows: 'hr_veh_rows_v1'
  };

  var S = {
    claim: {}, claimSourceNo: null, rows: [],
    filters: { q: '', month: '', insurer: '', unpaid: false },
    tab: 'vehicles', company: 'hwaseong', subview: 'ai',
    daysEdited: false, flashNo: null,
    veh: {}, vehFilter: { q: '', g: '', st: '' },
    todos: [], staff: [],
    vehRows: [],
    quick: {},                        // 롯데·SK 작성 중인 입력값
    quickRows: { lotte: [], sk: [] }, // 최근 저장 내역
    quickDb: null,                    // null 확인중 / true 서버 / false 기기
    ai: { images: [], fields: null, note: '', conf: 0, busy: false, ready: null }
  };

  /* ---------------- 유틸 ---------------- */
  /* ---------------- 유틸 ---------------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function num(v) {
    if (v == null) return 0;
    var n = String(v).replace(/[^0-9.\-]/g, '');
    var f = parseFloat(n);
    return isNaN(f) ? 0 : f;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDateHuman(iso) {
    if (!iso) return '';
    var p = String(iso).split('-');
    if (p.length < 3) return iso;
    return p[0] + '. ' + Number(p[1]) + '. ' + Number(p[2]) + '.';
  }
  function last4(v) {
    var s = String(v || '').replace(/\s+/g, '');
    return s.length > 4 ? s.slice(-4) : s;
  }
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 실패 무시 */ }
  }
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  /* ---------------- 사업체 정의 ---------------- */
  var COMPANIES = {
    hwaseong: { label: '화성 본사', short: '화성', panel: 'panel-hwaseong', branch: '화성' },
    lotte: { label: '롯데렌터카', short: '롯데', panel: 'panel-lotte', branch: '롯데' },
    sk: { label: 'SK렌터카', short: 'SK', panel: 'panel-sk', branch: 'SK' }
  };

  function conf(key) { return COMPANIES[key || S.company] || COMPANIES.hwaseong; }
  /* ---------------- 탭 ---------------- */
  function fitSheets() {
    $$('.sheet').forEach(function (s) {
      if (s.classList.contains('capture')) { s.style.zoom = ''; return; }
      var wrap = s.parentElement;
      if (!wrap) return;
      var w = wrap.clientWidth;
      var sw = s.offsetWidth || 794;
      if (w > 0 && w < sw) s.style.zoom = (w / sw).toFixed(4);
      else s.style.zoom = '';
    });
  }

  function setTab(name, push) {
    S.tab = name;
    $$('.panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + name); });
    $$('#tabsTop [data-tab], #tabsBottom [data-tab]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    if (COMPANIES[name]) {
      S.company = name;
      if (name === 'hwaseong') refreshClaimTools();
      else renderQuick(name);
    }
    if (name === 'vehicles') renderVehicles();
    if (name === 'todo') renderTodo();
    fitSheets();
    if (push !== false) {
      var h = '#' + name + (name === 'hwaseong' && S.subview !== 'contract' ? '/' + S.subview : '');
      if (location.hash !== h) { try { history.replaceState(null, '', h); } catch (e) { location.hash = h; } }
    }
    window.scrollTo(0, 0);
  }

  function setSubView(view) {
    S.subview = view;
    $$('.subview').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + view); });
    $$('#hwSubTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === view); });
    if (view === 'list') renderAll();
    if (view === 'claim') aiFlowStep(3);
    fitSheets();
    if (location.hash.indexOf('#hwaseong') === 0 && S.tab === 'hwaseong') {
      try { history.replaceState(null, '', '#hwaseong/' + view); } catch (e) { }
    }
    window.scrollTo(0, 0);
  }

  /* ---------------- 공통 바인딩 ---------------- */
  function bindScope(root, state, storeKey, onChange) {
    if (!root) return;
    $$('[data-key]', root).forEach(function (el) {
      var k = el.dataset.key;
      var v = state[k];
      if (v !== undefined && v !== null && v !== '') {
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = v;
      }
      var ev = (el.type === 'checkbox') ? 'change' : 'input';
      el.addEventListener(ev, function () {
        state[k] = (el.type === 'checkbox') ? el.checked : el.value;
        save(storeKey, state);
        if (onChange) onChange(k, el);
      });
      if (el.type === 'date' || el.type === 'time') {
        el.addEventListener('change', function () {
          state[k] = el.value;
          save(storeKey, state);
          if (onChange) onChange(k, el);
        });
      }
    });
  }
  function readScope(root, state) {
    $$('[data-key]', root).forEach(function (el) {
      state[el.dataset.key] = (el.type === 'checkbox') ? el.checked : el.value;
    });
  }
  function writeField(root, k, v) {
    var el = $('[data-key="' + k + '"]', root);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = (v == null ? '' : v);
  }

  /* ============================================================
     차량 목록 — rentcar_vehicles(DB) → 없으면 기준 데이터(data.js)
     ============================================================ */
  function fuelOfPlate(plate) {
    var hit = (D.vehicles || []).find(function (v) { return v.plate === plate; });
    return hit ? (hit.fuel || '') : '';
  }
  function fuelLabelOf(f) { return f ? (D.fuelLabels[f] || f) : ''; }

  function vehicleList(branch) {
    var fromDb = (S.vehRows || []).filter(function (r) { return r.branch === branch; });
    var list = fromDb.length
      ? fromDb.map(function (r) {
          var plate = r.plate || r.id || '';
          return { model: r.model || '', plate: plate, fuel: fuelOfPlate(plate) };
        })
      : (D.vehicles || []).filter(function (v) { return v.g === branch; }).map(function (v) {
          return { model: v.model, plate: v.plate, fuel: v.fuel || '' };
        });
    return list.slice().sort(function (a, b) {
      return String(a.model || '').localeCompare(String(b.model || ''), 'ko', { numeric: true });
    });
  }

  function fillVehicleSelect(sel, branch, placeholder) {
    if (!sel) return;
    var keep = sel.value;
    var list = vehicleList(branch);
    var html = ['<option value="">' + esc(placeholder || '차량을 선택하세요') + '</option>'];
    list.forEach(function (v) {
      var label = (v.model ? v.model + ' · ' : '') + v.plate + (v.fuel ? ' (' + fuelLabelOf(v.fuel) + ')' : '');
      html.push('<option value="' + esc(v.plate) + '">' + esc(label) + '</option>');
    });
    html.push('<option value="__direct">✎ 직접 입력</option>');
    sel.innerHTML = html.join('');
    if (keep && Array.prototype.some.call(sel.options, function (o) { return o.value === keep; })) sel.value = keep;
  }

  function findVehicle(branch, plate) {
    return vehicleList(branch).find(function (v) { return v.plate === plate; }) || null;
  }

  function diffParts(aDate, aTime, bDate, bTime) {
    if (!aDate || !bDate) return null;
    var a = new Date(aDate + 'T' + (aTime || '00:00') + ':00');
    var b = new Date(bDate + 'T' + (bTime || '00:00') + ':00');
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    var raw = Math.round((b.getTime() - a.getTime()) / 60000);
    var m = Math.abs(raw);
    return { days: Math.floor(m / 1440), hours: Math.floor((m % 1440) / 60), minutes: m % 60, negative: raw < 0 };
  }
  function periodText(p) {
    if (!p) return '';
    var s = p.days + '일';
    if (p.hours) s += ' ' + p.hours + '시간';
    return (p.negative ? '-' : '') + s;
  }
  function fmtPhone(v) {
    var d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if (d.length > 7) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length > 3) return d.slice(0, 3) + '-' + d.slice(3);
    return d;
  }
  function fmtWhen(date, time) {
    if (!date) return '—';
    var p = String(date).split('-');
    var s = p.length === 3 ? Number(p[1]) + '. ' + Number(p[2]) + '.' : date;
    return time ? s + ' ' + time : s;
  }

  /* ============================================================
     ① 화성 — 계약서 사진 AI 인식 (보험청구서 자동 채움)
     ============================================================ */
  var AI_MAX_IMAGES = 3;

  var AI_STEPS = {
    renter_name: '임차인', renter_rrn: '주민번호', renter_phone: '연락처', renter_addr: '주소',
    renter_lic: '면허번호', car_model: '차종', car_no: '차량번호',
    out_date: '출발 날짜', out_time: '출발 시간', in_date: '반납 날짜', in_time: '반납 시간',
    total_period: '사용기간', acc_no: '사고접수', acc_date: '사고 날짜', acc_time: '사고 시간',
    ins_company: '보험사', ins_staff: '보험 담당', ins_staff_tel: '담당 연락처',
    damage_model: '피해차종', damage_no: '피해차량', garage: '정비공장',
    garage_staff: '정비 담당', garage_tel: '정비 연락처', daily_rate: '적용요금', memo: '메모'
  };

  function aiFunctionUrl() {
    var cfg = window.HR_CONFIG || {};
    var root = String(cfg.AI_URL || cfg.SUPABASE_URL || '').replace(/\/+$/, '');
    return root + '/functions/v1/ocr-rentcar-contract';
  }
  function aiKey() {
    var cfg = window.HR_CONFIG || {};
    return cfg.AI_KEY || cfg.SUPABASE_KEY || '';
  }

  function aiFlowStep(step) {
    var host = $('#aiFlow');
    if (!host) return;
    $$('.fc', host).forEach(function (c) {
      var n = Number(c.dataset.step);
      c.classList.toggle('on', n === step);
      c.classList.toggle('done', n < step);
    });
  }

  function aiBadge(ok) {
    var el = $('#aiServerState');
    if (!el) return;
    el.classList.remove('ok', 'warn');
    if (ok === null) { el.textContent = '연결 확인 중'; return; }
    if (ok) { el.classList.add('ok'); el.textContent = 'AI 인식 준비됨'; }
    else { el.classList.add('warn'); el.textContent = 'AI 연결 안 됨'; }
  }

  function aiSetStatus(kind, text) {
    var el = $('#aiStatus');
    if (!el) return;
    el.hidden = !text;
    el.className = 'scan-status' + (kind ? ' ' + kind : '');
    el.textContent = text || '';
  }

  function aiSetBusy(busy) {
    var run = $('#btnAiRun');
    var cam = $('#btnAiCamera');
    var alb = $('#btnAiAlbum');
    [run, cam, alb].forEach(function (b) { if (b) b.disabled = !!busy; });
    if (run && !busy) run.disabled = !S.ai.images.length;
  }

  function aiProbe() {
    if (!aiKey()) { S.ai.ready = false; aiBadge(false); return; }
    fetch(aiFunctionUrl(), { method: 'OPTIONS', headers: { apikey: aiKey(), Authorization: 'Bearer ' + aiKey() } }).then(function (res) {
      S.ai.ready = res.ok || res.status === 204 || res.status === 200;
      aiBadge(S.ai.ready);
    }).catch(function () {
      S.ai.ready = false;
      aiBadge(false);
    });
  }

  function aiRenderThumbs() {
    var box = $('#aiThumbs');
    var empty = $('#aiEmpty');
    if (!box) return;
    var imgs = S.ai.images;
    if (empty) empty.hidden = imgs.length > 0;
    box.hidden = !imgs.length;
    box.innerHTML = imgs.map(function (im, i) {
      return '<div class="thumb">' +
        '<span class="tno">' + (i + 1) + '</span>' +
        '<button type="button" class="del" data-ai-del="' + i + '" aria-label="사진 빼기">✕</button>' +
        '<img src="' + im.dataUrl + '" alt="계약서 사진 ' + (i + 1) + '" />' +
        '<div class="tinfo">' + esc(im.name || '사진') + '</div>' +
        '</div>';
    }).join('');
    var run = $('#btnAiRun');
    if (run) run.disabled = !imgs.length || S.ai.busy;
    aiBadge(S.ai.ready);
  }

  function aiReadFile(file) {
    return new Promise(function (resolve) {
      try {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          var max = 1500;
          var scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try { URL.revokeObjectURL(url); } catch (e) { }
          resolve({ dataUrl: cv.toDataURL('image/jpeg', 0.86), name: file.name || '사진', w: w, h: h });
        };
        img.onerror = function () {
          try { URL.revokeObjectURL(url); } catch (e) { }
          resolve(null);
        };
        img.src = url;
      } catch (e) { resolve(null); }
    });
  }

  function aiAddFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var room = AI_MAX_IMAGES - S.ai.images.length;
    if (room <= 0) { toast('사진은 최대 ' + AI_MAX_IMAGES + '장까지 올릴 수 있어요'); return; }
    list = list.slice(0, room);
    if (!S.ai.images.length) {
      resetClaimDraft();
      aiFlowStep(1);
      var card0 = $('#aiResult');
      if (card0) card0.hidden = true;
    }
    aiSetStatus('busy', '사진을 준비하고 있어요…');
    Promise.all(list.map(aiReadFile)).then(function (imgs) {
      imgs.forEach(function (im) { if (im) S.ai.images.push(im); });
      aiRenderThumbs();
      if (!S.ai.images.length) { aiSetStatus('err', '사진을 읽지 못했습니다. 다시 찍어 주세요.'); return; }
      aiRun();
    });
  }

  function aiRun() {
    if (S.ai.busy) return;
    if (!S.ai.images.length) { toast('사진을 먼저 올려 주세요'); return; }
    S.ai.busy = true;
    aiSetBusy(true);
    aiFlowStep(2);
    aiSetStatus('busy', 'AI가 계약서를 읽고 있어요… (5~15초)');
    fetch(aiFunctionUrl(), {
      method: 'POST',
      headers: {
        apikey: aiKey(),
        Authorization: 'Bearer ' + aiKey(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        images: S.ai.images.map(function (im) { return { dataUrl: im.dataUrl, mimeType: 'image/jpeg' }; }),
        branch: '화성'
      })
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = JSON.parse(t); } catch (e) { }
        if (!res.ok || !data || data.ok !== true) {
          var msg = (data && (data.error || data.message)) || ('HTTP ' + res.status);
          if (res.status === 404) msg = 'AI 인식 서버가 아직 연결되지 않았습니다.';
          else if (res.status === 401 || res.status === 403) msg = 'AI 인식 서버 연결 키가 맞지 않습니다.';
          var err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).then(function (data) {
      S.ai.ready = true;
      aiBadge(true);
      S.ai.fields = data.fields || {};
      S.ai.note = data.note || '';
      S.ai.conf = Number(data.confidence) || 0;
      aiRenderResult();
      aiSetStatus('ok', '인식 완료 — 아래 결과를 확인하고 청구서로 보내 주세요.');
    }).catch(function (err) {
      console.error('AI 인식 실패', err);
      var msg = err && err.message ? err.message : '알 수 없는 오류';
      if (err && (err.status === 404 || err.name === 'TypeError')) {
        S.ai.ready = false;
        aiBadge(false);
      }
      aiSetStatus('err', '인식하지 못했습니다 — ' + msg);
    }).then(function () {
      S.ai.busy = false;
      aiSetBusy(false);
    });
  }

  function aiDays() {
    var f = S.ai.fields || {};
    return diffParts(f.out_date, f.out_time, f.in_date, f.in_time);
  }

  function aiRatePreview() {
    var hint = $('#aiRateHint');
    if (!hint) return;
    var rate = num($('#aiRate') ? $('#aiRate').value : 0) || num((S.ai.fields || {}).daily_rate);
    var p = aiDays();
    var days = p ? p.days : 0;
    if (!rate || !days) {
      hint.textContent = '청구금액 = (적용요금 × 일수 + 시간추가요금) × 적용비율(70%)';
      return;
    }
    var hours = p.hours || 0;
    var extra = hours ? Math.round(rate / 24 * hours) : 0;
    var gross = rate * days + extra;
    hint.textContent = days + '일' + (hours ? ' ' + hours + '시간' : '') + ' · ' + won(gross) + '원의 70% = '
      + won(Math.round(gross * 0.7)) + '원 (시간추가요금은 청구서에서 조정)';
  }

  function aiRenderResult() {
    var card = $('#aiResult');
    if (!card) return;
    var f = S.ai.fields || {};
    card.hidden = false;
    $('#aiConf').textContent = S.ai.conf ? Math.round(S.ai.conf * 100) + '% 일치' : '';
    var note = $('#aiNote');
    if (note) {
      note.hidden = !S.ai.note;
      note.textContent = S.ai.note || '';
    }
    var order = Object.keys(AI_STEPS);
    var items = order.filter(function (k) { return f[k]; }).map(function (k) {
      var v = f[k];
      if (k === 'daily_rate') v = won(v) + '원';
      return '<div class="ar-item"><div class="k">' + esc(AI_STEPS[k]) + '</div>' +
        '<div class="v">' + esc(v) + '</div></div>';
    });
    $('#aiFields').innerHTML = items.length
      ? items.join('')
      : '<div class="ar-item"><div class="k">인식 결과</div><div class="v">읽어낸 값이 없습니다 — 사진을 다시 찍어 주세요</div></div>';
    var miss = order.filter(function (k) { return !f[k] && AI_STEPS[k]; }).map(function (k) { return AI_STEPS[k]; });
    var mEl = $('#aiMissing');
    if (mEl) {
      mEl.hidden = !miss.length;
      mEl.textContent = miss.length ? '사진에서 못 읽은 항목(청구서에서 직접 채우세요): ' + miss.join(' · ') : '';
    }
    var rate = $('#aiRate');
    if (rate) rate.value = f.daily_rate ? String(f.daily_rate) : '';
    aiRatePreview();
    card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** 인식·수정한 값을 보험청구서로 옮깁니다. (빈 값은 기존 입력을 지우지 않음) */
  function aiFieldsToClaim() {
    var f = S.ai.fields;
    if (!f) { toast('먼저 계약서 사진을 인식해 주세요'); return; }
    var rateInput = $('#aiRate');
    var rate = num(rateInput ? rateInput.value : 0) || num(f.daily_rate);
    var map = {
      cl_ins: f.ins_company, cl_staff: f.ins_staff, cl_staff_tel: f.ins_staff_tel,
      cl_acc_no: f.acc_no,
      cl_acc_date: f.acc_date, cl_acc_time: f.acc_time,
      cl_from_date: f.out_date, cl_from_time: f.out_time,
      cl_to_date: f.in_date, cl_to_time: f.in_time,
      cl_damage_model: f.damage_model || f.car_model, cl_damage_no: f.damage_no,
      cl_garage: f.garage, cl_car_model: f.car_model, cl_car_no: f.car_no,
      cl_rate_label: f.car_model,
      cl_buyer_name: f.renter_name, cl_buyer_no: f.renter_rrn, cl_buyer_rrn: f.renter_rrn,
      cl_buyer_addr: f.renter_addr, cl_buyer_rep: f.renter_name,
      cl_buyer_note: last4(f.damage_no || f.car_no)
    };
    Object.keys(map).forEach(function (k) {
      var v = map[k];
      if (v === '' || v == null) return;
      S.claim[k] = v;
      writeField(clSheet, k, v);
    });
    if (rate) {
      S.claim.cl_base_fee = rate;
      writeField(clSheet, 'cl_base_fee', rate);
    }
    if (f.renter_phone) {
      S.claim.cl_phone = f.renter_phone;
      var ph = $('#claimPhone');
      if (ph) ph.value = f.renter_phone;
    }
    if (!S.claim.cl_pct) { S.claim.cl_pct = '70'; writeField(clSheet, 'cl_pct', '70'); }
    S.claim.cl_invoice_date = todayISO();
    writeField(clSheet, 'cl_invoice_date', S.claim.cl_invoice_date);
    S.claimSourceNo = null;
    S.daysEdited = false;
    save(STORE.claim, S.claim);
    syncClaimPeriod();
    calcClaim();
    refreshClaimTools();
    setSubView('claim');
    aiFlowStep(3);
    toast('보험청구서에 채웠습니다 — 확인·수정 후 저장하세요');
  }

  /* ============================================================
     ② 롯데 · SK 빠른 계약 (차량 → 고객 → 날짜·시간 → 서명 → 저장)
     ============================================================ */
  var QUICK_HOST = { lotte: 'quickLotte', sk: 'quickSk' };
  var PADS = {};

  function quickState(k) {
    if (!S.quick[k]) {
      S.quick[k] = {
        customer: '', phone: '', plate: '', model: '', fuel: '',
        out_date: todayISO(), out_time: '', in_date: '', in_time: ''
      };
    }
    return S.quick[k];
  }

  function quickHTML(k) {
    var c = conf(k);
    return '' +
      '<div class="card quick-card no-print">' +
        '<div class="q-head"><strong>' + esc(c.short) + ' 빠른 계약</strong>' +
          '<span class="q-steps">차량 → 고객 → 날짜·시간 → 서명 → 저장</span></div>' +
        '<div class="q-grid">' +
          '<div class="q-field wide"><label>차량</label>' +
            '<select class="picker" data-q="car" aria-label="' + esc(c.short) + ' 차량 선택"></select>' +
            '<span class="sub" data-q="carinfo"></span></div>' +
          '<div class="q-field"><label>고객 이름</label>' +
            '<input type="text" data-q="customer" placeholder="홍길동" autocomplete="off" /></div>' +
          '<div class="q-field"><label>연락처 <span class="sub">선택</span></label>' +
            '<input type="tel" inputmode="tel" data-q="phone" placeholder="010-0000-0000" /></div>' +
          '<div class="q-field"><label>인수 날짜</label><input type="date" data-q="out_date" /></div>' +
          '<div class="q-field"><label>인수 시간</label><input type="time" data-q="out_time" /></div>' +
          '<div class="q-field"><label>반납 날짜</label><input type="date" data-q="in_date" /></div>' +
          '<div class="q-field"><label>반납 시간</label><input type="time" data-q="in_time" /></div>' +
        '</div>' +
        '<div class="q-sign">' +
          '<div class="q-sign-head"><b>고객 서명</b><span class="sub">손가락으로 크게</span>' +
            '<button type="button" class="btn sm ghost" data-q="clear">↺ 지우기</button></div>' +
          '<div class="q-canvas-wrap" data-q="wrap"><canvas data-q="canvas"></canvas>' +
            '<span class="sig-placeholder">여기에 서명</span></div>' +
        '</div>' +
        '<div class="q-actions">' +
          '<button type="button" class="btn primary big" data-q="save">저장하기</button>' +
          '<span class="q-state" data-q="state"></span>' +
        '</div>' +
      '</div>' +
      '<div class="card q-recent no-print">' +
        '<div class="q-recent-head"><strong>최근 저장</strong><span class="big-count" data-q="count"></span>' +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn sm ghost" data-q="reload" title="서버에서 새로고침">🔄</button></div>' +
        '<div class="q-list" data-q="list"></div>' +
      '</div>';
  }

  function quickSetState(k, text) {
    var host = document.getElementById(QUICK_HOST[k]);
    if (!host) return;
    var el = $('[data-q="state"]', host);
    if (el) el.textContent = text || '';
  }

  function syncQuickCar(k, host) {
    host = host || document.getElementById(QUICK_HOST[k]);
    if (!host) return;
    var st = quickState(k);
    var sel = $('[data-q="car"]', host);
    var info = $('[data-q="carinfo"]', host);
    if (sel && !sel.value) {
      st.plate = '';
      st.model = '';
      st.fuel = '';
    } else if (sel && sel.value && sel.value !== '__direct') {
      var v = findVehicle(conf(k).branch, sel.value);
      st.plate = sel.value;
      st.model = v ? v.model : '';
      st.fuel = v ? v.fuel : fuelOfPlate(sel.value);
    } else if (sel && sel.value === '__direct') {
      st.plate = st.plate || '';
      st.model = st.model || '';
    }
    if (info) {
      info.textContent = st.plate
        ? [st.model, st.plate, st.fuel ? fuelLabelOf(st.fuel) : ''].filter(Boolean).join(' · ')
        : '목록에 없으면 [✎ 직접 입력] 후 차량번호를 적어 주세요';
    }
  }

  function bindQuick(k, host) {
    var car = $('[data-q="car"]', host);
    car.addEventListener('change', function () {
      if (this.value === '__direct') {
        var plate = prompt('차량번호를 입력하세요 (예: 146하4139)', quickState(k).plate || '');
        if (plate) {
          var model = prompt('차종을 입력하세요 (예: 쏘나타)', quickState(k).model || '') || '';
          var st = quickState(k);
          st.plate = String(plate).replace(/\s+/g, '');
          st.model = model;
          st.fuel = fuelOfPlate(st.plate);
          var o = document.createElement('option');
          o.value = st.plate;
          o.textContent = (model ? model + ' · ' : '') + st.plate;
          car.insertBefore(o, car.querySelector('option[value="__direct"]'));
          car.value = st.plate;
        } else {
          car.value = quickState(k).plate || '';
        }
      }
      syncQuickCar(k, host);
    });

    var phone = $('[data-q="phone"]', host);
    phone.addEventListener('input', function () {
      var f = fmtPhone(this.value);
      if (f !== this.value) this.value = f;
    });

    var wrap = $('[data-q="wrap"]', host);
    var canvas = $('[data-q="canvas"]', host);
    PADS[k] = makePad(canvas, wrap);

    $('[data-q="clear"]', host).addEventListener('click', function () {
      PADS[k].clear();
      toast('서명을 지웠습니다');
    });
    $('[data-q="save"]', host).addEventListener('click', function () { quickSave(k); });
    $('[data-q="reload"]', host).addEventListener('click', function () {
      syncQuickFromDB(true);
    });

    $('[data-q="list"]', host).addEventListener('click', function (e) {
      var item = e.target.closest('[data-qid]');
      if (item) openQuickDetail(k, item.dataset.qid);
    });

    // 입력하는 즉시 상태에 저장 — 주기적 동기화(20초)가 화면을 다시 그려도 값이 남습니다.
    ['customer', 'phone', 'out_date', 'out_time', 'in_date', 'in_time'].forEach(function (f) {
      var el = $('[data-q="' + f + '"]', host);
      if (!el) return;
      var remember = function () {
        var st = quickState(k);
        st[f] = (f === 'phone') ? fmtPhone(el.value) : el.value;
      };
      el.addEventListener('input', remember);
      el.addEventListener('change', remember);
    });

    var nameInput = $('[data-q="customer"]', host);
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); phone.focus(); }
    });
  }

  function makePad(canvas, wrap) {
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var drawing = false, dirty = false;

    function size(keep) {
      var prev = (keep && dirty) ? canvas.toDataURL('image/png') : '';
      var w = wrap.clientWidth || canvas.clientWidth || 320;
      var h = parseInt(getComputedStyle(canvas).height, 10) || 190;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111827';
      if (!keep) {
        dirty = false;
        wrap.classList.remove('has-sig');
      } else if (prev) {
        var im = new Image();
        im.onload = function () { ctx.drawImage(im, 0, 0, w, h); };
        im.src = prev;
      }
    }

    function pt(e) {
      var r = canvas.getBoundingClientRect();
      var src = (e.touches && e.touches[0]) || e;
      return { x: src.clientX - r.left, y: src.clientY - r.top };
    }
    function start(e) {
      if (e.cancelable) e.preventDefault();
      drawing = true;
      var p = pt(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.15, p.y + 0.15);
      ctx.stroke();
      dirty = true;
      wrap.classList.add('has-sig');
    }
    function move(e) {
      if (!drawing) return;
      if (e.cancelable) e.preventDefault();
      var p = pt(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    function end() { drawing = false; }

    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    if (!window.PointerEvent) {
      canvas.addEventListener('touchstart', start, { passive: false });
      canvas.addEventListener('touchmove', move, { passive: false });
      canvas.addEventListener('touchend', end);
    }
    window.addEventListener('resize', function () {
      if (canvas.offsetParent !== null) size(true);
    });
    size(false);

    return {
      clear: function () { size(false); },
      resize: function () { size(true); },
      has: function () { return dirty; },
      data: function () { return dirty ? trimSignature(canvas) : ''; }
    };
  }

  function mapQuickRow(r) {
    return {
      id: r.id,
      branch: r.branch || '',
      plate: r.plate || '',
      model: r.model || '',
      fuel: r.fuel || '',
      customer: r.customer || '',
      phone: r.phone || '',
      out_date: r.out_date || '',
      out_time: r.out_time || '',
      in_date: r.in_date || '',
      in_time: r.in_time || '',
      signature: r.signature || '',
      created_by: r.created_by || '',
      created_at: r.created_at || ''
    };
  }

  function saveQuickLocal() {
    try {
      var dump = { lotte: S.quickRows.lotte || [], sk: S.quickRows.sk || [] };
      save(STORE.quickLocal, dump);
    } catch (e) { /* 저장 실패 무시 */ }
  }

  function loadQuickLocal() {
    var dump = load(STORE.quickLocal, null);
    if (dump && dump.lotte) S.quickRows.lotte = dump.lotte;
    if (dump && dump.sk) S.quickRows.sk = dump.sk;
  }

  function renderQuick(k) {
    var host = document.getElementById(QUICK_HOST[k]);
    if (!host) return;
    if (!host.dataset.built) {
      host.innerHTML = quickHTML(k);
      host.dataset.built = '1';
      bindQuick(k, host);
    }
    var st = quickState(k);
    var car = $('[data-q="car"]', host);
    fillVehicleSelect(car, conf(k).branch, conf(k).short + ' 차량 선택');
    if (st.plate) {
      if (!Array.prototype.some.call(car.options, function (o) { return o.value === st.plate; }) && st.plate) {
        var o = document.createElement('option');
        o.value = st.plate;
        o.textContent = (st.model ? st.model + ' · ' : '') + st.plate;
        car.insertBefore(o, car.querySelector('option[value="__direct"]'));
      }
      car.value = st.plate;
    }
    var setVal = function (f, v) {
      var el = $('[data-q="' + f + '"]', host);
      if (!el || document.activeElement === el) return;
      if (el.value !== (v || '')) el.value = v || '';
    };
    setVal('customer', st.customer);
    setVal('phone', st.phone);
    setVal('out_date', st.out_date);
    setVal('out_time', st.out_time);
    setVal('in_date', st.in_date);
    setVal('in_time', st.in_time);
    syncQuickCar(k, host);
    renderQuickList(k);
    if (PADS[k] && host.offsetParent !== null) PADS[k].resize();
    var hint = S.quickDb === false
      ? '서버 연결 전 — 이 기기에 저장됩니다'
      : (S.quickDb ? '서버에 연결됨 ✓' : '연결 확인 중');
    quickSetState(k, hint);
  }

  function renderQuickList(k) {
    var host = document.getElementById(QUICK_HOST[k]);
    if (!host) return;
    var box = $('[data-q="list"]', host);
    var cnt = $('[data-q="count"]', host);
    if (!box) return;
    var rows = (S.quickRows[k] || []).slice(0, 30);
    if (cnt) cnt.textContent = rows.length ? rows.length + '건' : '';
    if (!rows.length) {
      box.innerHTML = '<div class="q-empty">아직 저장한 계약이 없습니다.</div>';
      return;
    }
    box.innerHTML = rows.map(function (r) {
      var when = fmtWhen(r.out_date, r.out_time) + ' → ' + fmtWhen(r.in_date, r.in_time);
      return '<button type="button" class="q-item" data-qid="' + esc(r.id) + '">' +
        '<span class="qi-main">' +
          '<span class="qi-name">' + esc(r.customer || '이름없음') +
            '<span class="qi-plate">' + esc([r.model, r.plate].filter(Boolean).join(' ')) + '</span></span>' +
          '<span class="qi-when">' + esc(when) + '</span>' +
        '</span>' +
        '<span class="qi-sig">' + (r.signature
          ? '<img src="' + r.signature + '" alt="서명" />'
          : '<span>서명없음</span>') + '</span>' +
        '</button>';
    }).join('');
  }

  function quickSave(k) {
    var host = document.getElementById(QUICK_HOST[k]);
    if (!host) return;
    var st = quickState(k);
    st.customer = ($('[data-q="customer"]', host).value || '').trim();
    st.phone = fmtPhone($('[data-q="phone"]', host).value);
    st.out_date = $('[data-q="out_date"]', host).value;
    st.out_time = $('[data-q="out_time"]', host).value;
    st.in_date = $('[data-q="in_date"]', host).value;
    st.in_time = $('[data-q="in_time"]', host).value;
    syncQuickCar(k, host);

    if (!st.plate) { toast('차량을 선택해 주세요'); return; }
    if (!st.customer) { toast('고객 이름을 입력해 주세요'); $('[data-q="customer"]', host).focus(); return; }
    if (!st.out_date) { toast('인수 날짜를 선택해 주세요'); return; }
    var pad = PADS[k];
    var sig = pad && pad.has() ? pad.data() : '';
    if (!sig && !confirm('서명 없이 저장할까요?\\n(나중에 고객 서명을 받으려면 [저장하기] 전에 서명해 주세요)')) return;

    var rec = {
      branch: conf(k).branch, plate: st.plate, model: st.model || '', fuel: st.fuel || '',
      customer: st.customer, phone: st.phone,
      out_date: st.out_date, out_time: st.out_time || '',
      in_date: st.in_date || null, in_time: st.in_time || '',
      signature: sig, created_by: myName() || ''
    };
    var local = Object.assign({ id: 'local-' + uid(), created_at: new Date().toISOString() }, rec);
    S.quickRows[k].unshift(local);
    saveQuickLocal();
    renderQuickList(k);

    if (window.HR_DB && HR_DB.aiEnabled) {
      quickSetState(k, '서버에 저장 중…');
      HR_DB.quickAdd(rec).then(function (saved) {
        S.quickDb = true;
        if (saved && saved.id) {
          var i = S.quickRows[k].findIndex(function (r) { return r.id === local.id; });
          if (i >= 0) S.quickRows[k][i] = mapQuickRow(saved);
          saveQuickLocal();
          renderQuickList(k);
        }
        quickSetState(k, '서버에 저장했습니다 ✓ (다른 기기에도 보입니다)');
      }).catch(function (err) {
        console.warn('빠른 계약 서버 저장 실패', err);
        S.quickDb = false;
        quickSetState(k, '서버 연결 전 — 이 기기에 저장했습니다');
        toast('서버 저장 실패 — 이 기기에만 저장했습니다');
      });
    } else {
      quickSetState(k, '이 기기에 저장했습니다');
    }

    var plate = st.plate, who = st.customer;
    st.customer = '';
    st.phone = '';
    $('[data-q="customer"]', host).value = '';
    $('[data-q="phone"]', host).value = '';
    if (pad) pad.clear();
    toast(conf(k).short + ' 계약 저장 — ' + who + ' · ' + plate, 3200);
  }

  function quickFind(k, id) {
    return (S.quickRows[k] || []).find(function (r) { return String(r.id) === String(id); });
  }

  function openQuickDetail(k, id) {
    var r = quickFind(k, id);
    if (!r) return;
    var m = openModal({
      title: (r.customer || '고객') + ' · ' + (r.plate || ''),
      className: 'center',
      bodyHTML:
        '<div class="q-detail-rows">' +
          '<div class="k">구분</div><div>' + esc(conf(k).label) + '</div>' +
          '<div class="k">차량</div><div>' + esc([r.model, r.plate, r.fuel ? fuelLabelOf(r.fuel) : ''].filter(Boolean).join(' · ') || '—') + '</div>' +
          '<div class="k">고객</div><div>' + esc(r.customer || '—') + '</div>' +
          '<div class="k">연락처</div><div>' + esc(r.phone || '—') + '</div>' +
          '<div class="k">인수</div><div>' + esc(fmtWhen(r.out_date, r.out_time)) + '</div>' +
          '<div class="k">반납</div><div>' + esc(fmtWhen(r.in_date, r.in_time)) + '</div>' +
          '<div class="k">저장</div><div>' + esc((r.created_at || '').replace('T', ' ').slice(0, 16)) +
            (r.created_by ? ' · ' + esc(r.created_by) : '') + '</div>' +
        '</div>' +
        '<div class="q-detail-sig">' + (r.signature
          ? '<img src="' + r.signature + '" alt="고객 서명" />'
          : '<span class="hint">서명 없이 저장된 계약입니다</span>') + '</div>',
      footerHTML: '<button type="button" class="btn danger" data-act="del">삭제</button>' +
        '<span class="spacer"></span><button type="button" class="btn primary" data-act="ok">닫기</button>'
    });
    $('[data-act="ok"]', m.el).addEventListener('click', m.close);
    $('[data-act="del"]', m.el).addEventListener('click', function () {
      if (!confirm('이 계약 기록을 삭제할까요?')) return;
      S.quickRows[k] = (S.quickRows[k] || []).filter(function (x) { return String(x.id) !== String(r.id); });
      saveQuickLocal();
      renderQuickList(k);
      m.close();
      if (window.HR_DB && HR_DB.aiEnabled && String(r.id).indexOf('local-') !== 0) {
        HR_DB.quickDelete(r.id).catch(function (err) { console.warn('빠른 계약 삭제 실패', err); });
      }
      toast('삭제했습니다');
    });
  }

  /** 서버(rentcar_quick_contracts)에서 롯데·SK 최근 저장을 다시 읽습니다. */
  function syncQuickFromDB(manual) {
    if (!window.HR_DB || !HR_DB.aiEnabled) { S.quickDb = false; return Promise.resolve(); }
    return HR_DB.quickList().then(function (rows) {
      if (!Array.isArray(rows)) return;
      S.quickDb = true;
      ['lotte', 'sk'].forEach(function (k) {
        var branch = conf(k).branch;
        var localOnly = (S.quickRows[k] || []).filter(function (r) {
          return String(r.id).indexOf('local-') === 0;
        });
        var fromDb = rows.filter(function (r) { return r.branch === branch; }).map(mapQuickRow);
        S.quickRows[k] = fromDb.concat(localOnly);
        renderQuickList(k);
        quickSetState(k, '서버에 연결됨 ✓');
      });
      saveQuickLocal();
      if (manual) toast('최근 저장을 새로 불러왔습니다');
    }).catch(function (err) {
      console.warn('빠른 계약 동기화 실패', err);
      S.quickDb = false;
      quickSetState('lotte', '서버 연결 전 — 이 기기에 저장됩니다');
      quickSetState('sk', '서버 연결 전 — 이 기기에 저장됩니다');
    });
  }

  /* ============================================================
     보험청구서 · 세금계산서
     ============================================================ */
  var clSheet = $('#claimSheet');

  function syncClaimPeriod() {
    var p = diffParts(
      $('[data-key="cl_from_date"]', clSheet).value, $('[data-key="cl_from_time"]', clSheet).value,
      $('[data-key="cl_to_date"]', clSheet).value, $('[data-key="cl_to_time"]', clSheet).value
    );
    if (!p) return;
    if (!S.daysEdited) {
      writeField(clSheet, 'cl_days', p.days);
      writeField(clSheet, 'cl_hours', p.hours);
      S.claim.cl_days = p.days;
      S.claim.cl_hours = p.hours;
    }
  }

  function calcClaim() {
    var base = num(S.claim.cl_base_fee);
    var extra = num(S.claim.cl_extra_fee);
    var pct = num(S.claim.cl_pct) || 70;
    var days = num(S.claim.cl_days);
    var amount = Math.round(((base * days) + extra) * pct / 100);
    writeField(clSheet, 'cl_amount', amount);
    S.claim.cl_amount = amount;

    var supply = Math.round(amount / 1.1);
    var tax = amount - supply;

    $('#cBase').textContent = won(base);
    $('#cDays').textContent = won(days);
    $('#cExtra').textContent = won(extra);
    $('#cAmount').textContent = won(amount);
    $('#supplyAmt').textContent = won(supply);
    $('#supplyAmt2').textContent = won(supply);
    $('#taxAmt').textContent = won(tax);
    $('#taxAmt2').textContent = won(tax);
    $('#totalAmt').textContent = won(amount);

    var d = S.claim.cl_invoice_date || todayISO();
    $('#invMonth').textContent = String(Number(d.split('-')[1] || 0));
    $('#invDay').textContent = String(Number(d.split('-')[2] || 0));

    var p = diffParts(
      $('[data-key="cl_from_date"]', clSheet).value, $('[data-key="cl_from_time"]', clSheet).value,
      $('[data-key="cl_to_date"]', clSheet).value, $('[data-key="cl_to_time"]', clSheet).value
    );
    $('#claimPeriodChip').textContent = '대여기간 ' + (p ? periodText(p) : '—');
    $('#claimAmountChip').textContent = '청구금액 ' + won(amount) + '원';
    var pctPick = $('#pctPick');
    if (pctPick && String(pct) !== pctPick.value) {
      var has = $$('option', pctPick).some(function (o) { return o.value === String(pct); });
      if (has) pctPick.value = String(pct);
    }
    save(STORE.claim, S.claim);
  }

  function onClaimChange(k) {
    if (k === 'cl_days' || k === 'cl_hours') S.daysEdited = true;
    if (['cl_from_date', 'cl_from_time', 'cl_to_date', 'cl_to_time'].indexOf(k) >= 0) {
      S.daysEdited = false;
      syncClaimPeriod();
    }
    calcClaim();
  }

  /** 청구서를 빈 상태로 되돌립니다. (새 사진 인식 / 새로 작성 공용) */
  function resetClaimDraft() {
    S.claim = {
      cl_invoice_date: todayISO(), cl_pct: '70', cl_item: '렌트카 사용료', cl_rate_label: '소나타'
    };
    S.daysEdited = false;
    S.claimSourceNo = null;
    $$('[data-key]', clSheet).forEach(function (el) {
      if (el.type === 'checkbox') el.checked = false;
      else el.value = '';
    });
    writeField(clSheet, 'cl_invoice_date', S.claim.cl_invoice_date);
    writeField(clSheet, 'cl_pct', '70');
    writeField(clSheet, 'cl_item', '렌트카 사용료');
    writeField(clSheet, 'cl_rate_label', '소나타');
    S.claim.cl_phone = '';
    var ph = $('#claimPhone');
    if (ph) ph.value = '';
    save(STORE.claim, S.claim);
    calcClaim();
    refreshClaimTools();
  }

  function initClaim() {
    S.claim = load(STORE.claim, {});
    bindScope(clSheet, S.claim, STORE.claim, onClaimChange);
    if (!S.claim.cl_invoice_date) { S.claim.cl_invoice_date = todayISO(); writeField(clSheet, 'cl_invoice_date', S.claim.cl_invoice_date); }
    if (!S.claim.cl_pct) { S.claim.cl_pct = '70'; writeField(clSheet, 'cl_pct', '70'); }
    if (!S.claim.cl_item) { S.claim.cl_item = '렌트카 사용료'; writeField(clSheet, 'cl_item', '렌트카 사용료'); }
    if (!S.claim.cl_rate_label) { S.claim.cl_rate_label = '소나타'; writeField(clSheet, 'cl_rate_label', '소나타'); }
    $('#pctPick').addEventListener('change', function () {
      S.claim.cl_pct = this.value;
      writeField(clSheet, 'cl_pct', S.claim.cl_pct);
      calcClaim();
    });
    syncClaimPeriod();
    calcClaim();
    refreshClaimTools();

    $('#btnClaimReset').addEventListener('click', function () {
      if (!confirm('보험청구서 입력값을 모두 지우고 새로 작성할까요?')) return;
      resetClaimDraft();
      toast('보험청구서를 새로 작성합니다');
    });
  }

  /* ---------------- 청구서 툴바 (차량 · 연락처 · AI 인식) ---------------- */
  function refreshClaimTools() {
    var sel = $('#claimCarPicker');
    fillVehicleSelect(sel, '화성', '화성 차량 선택');
    if (sel && S.claim.cl_car_no) {
      if (!Array.prototype.some.call(sel.options, function (o) { return o.value === S.claim.cl_car_no; })) {
        var o = document.createElement('option');
        o.value = S.claim.cl_car_no;
        o.textContent = [S.claim.cl_car_model, S.claim.cl_car_no].filter(Boolean).join(' · ');
        sel.insertBefore(o, sel.querySelector('option[value="__direct"]'));
      }
      sel.value = S.claim.cl_car_no;
    }
    var ph = $('#claimPhone');
    if (ph) ph.value = S.claim.cl_phone || '';
  }

  function applyClaimVehicle(plate) {
    if (!plate || plate === '__direct') return;
    var v = findVehicle('화성', plate);
    var model = v && v.model ? v.model : (S.claim.cl_car_model || '');
    S.claim.cl_car_model = model;
    S.claim.cl_car_no = plate;
    writeField(clSheet, 'cl_car_model', model);
    writeField(clSheet, 'cl_car_no', plate);
    if (!S.claim.cl_rate_label) {
      S.claim.cl_rate_label = model;
      writeField(clSheet, 'cl_rate_label', model);
    }
    save(STORE.claim, S.claim);
    calcClaim();
    toast([model, plate].filter(Boolean).join(' ') + ' 선택');
  }

  function claimToRow() {
    readScope(clSheet, S.claim);
    var c = S.claim;
    var row = {
      no: '', date: c.cl_from_date || '', outTime: c.cl_from_time || '',
      rentalCar: c.cl_car_model || '', carNo: c.cl_car_no || '',
      inDate: c.cl_to_date || '', inTime: c.cl_to_time || '',
      renter: c.cl_buyer_name || '', phone: '', damageCar: c.cl_damage_model || '',
      damageNo: c.cl_damage_no || '', insurer: c.cl_ins || '', claimNo: c.cl_acc_no || '',
      insStaff: c.cl_staff || '', garage: c.cl_garage || '',
      claimAmt: num(c.cl_amount) || '', paidAmt: '', claimDate: c.cl_invoice_date || todayISO(),
      ref: '', note: ''
    };
    var phEl = $('#claimPhone');
    if (phEl) S.claim.cl_phone = phEl.value;
    if (S.claim.cl_phone) row.phone = S.claim.cl_phone;
    return row;
  }

  function flashRow(no) {
    S.flashNo = String(no);
    setTimeout(function () { S.flashNo = null; }, 2600);
    var tr = $('#listBody tr[data-no="' + no + '"]');
    var card = $('#listCards .row-card[data-no="' + no + '"]');
    [tr, card].forEach(function (el) { if (el) el.classList.add('flash'); });
    var target = card || tr;
    if (target && target.scrollIntoView) {
      try { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { target.scrollIntoView(); }
    }
  }

  function saveClaimToList() {
    var row = claimToRow();
    if (!row.renter && !row.carNo && !row.claimNo) {
      toast('임차인·차량번호·접수번호 중 하나는 입력해야 저장할 수 있습니다');
      return;
    }
    var isUpdate = false;
    var dbId = null;
    if (S.claimSourceNo != null) {
      var idx = S.rows.findIndex(function (r) { return String(r.no) === String(S.claimSourceNo); });
      if (idx >= 0) {
        var old = S.rows[idx];
        dbId = old._dbId || null;
        row.no = old.no;
        row.paidAmt = old.paidAmt;
        row.ref = row.ref || old.ref;
        row.note = row.note || old.note;
        row._dbId = dbId;
        S.rows[idx] = row;
        isUpdate = true;
      }
    }
    if (!isUpdate) {
      var maxNo = S.rows.reduce(function (m, r) { return Math.max(m, Number(r.no) || 0); }, 0);
      row.no = String(maxNo + 1);
      S.rows.push(row);
      S.claimSourceNo = row.no;
    }
    save(STORE.rows, S.rows);
    renderAll();
    setSubView('list');
    flashRow(row.no);
    toast(isUpdate ? (row.no + '번 항목을 수정했습니다') : ('보험보증 리스트 ' + row.no + '번으로 저장했습니다'), 3000);

    if (!window.HR_DB || !HR_DB.enabled) return;
    var payload = dbInsurancePayload(row);
    var job = (isUpdate && dbId)
      ? HR_DB.insuranceUpdate(dbId, payload)
      : HR_DB.insuranceAdd(payload);
    job.then(function (saved) {
      if (saved && saved.id) {
        var i = S.rows.findIndex(function (x) { return String(x.no) === String(row.no); });
        if (i >= 0) {
          S.rows[i]._dbId = saved.id;
          save(STORE.rows, S.rows);
        }
      }
      toast(isUpdate ? '서버에 수정했습니다 ✓' : '서버에 저장했습니다 ✓ (다른 기기에도 보입니다)', 2600);
    }).catch(function (err) {
      console.warn('보험보증 리스트 서버 저장 실패', err);
      toast('서버 저장 실패 — 이 기기에만 저장했습니다', 3600);
    });
  }

  function rowToClaim(row) {
    // 저장된 건을 불러올 때 이전 청구서의 이름·주민번호가 남지 않도록 먼저 비웁니다.
    resetClaimDraft();
    var map = {
      cl_ins: row.insurer || '', cl_staff: row.insStaff || '', cl_acc_no: row.claimNo || '',
      cl_from_date: row.date || '', cl_from_time: row.outTime || '',
      cl_to_date: row.inDate || '', cl_to_time: row.inTime || '',
      cl_damage_model: row.damageCar || '', cl_damage_no: row.damageNo || '',
      cl_garage: row.garage || '', cl_car_model: row.rentalCar || '', cl_car_no: row.carNo || '',
      cl_rate_label: row.rentalCar || '', cl_buyer_name: row.renter || '',
      cl_buyer_note: last4(row.damageNo), cl_invoice_date: row.claimDate || todayISO()
    };
    Object.keys(map).forEach(function (k) {
      S.claim[k] = map[k];
      writeField(clSheet, k, map[k]);
    });
    if (row.phone) {
      S.claim.cl_phone = row.phone;
      var phEl = $('#claimPhone');
      if (phEl) phEl.value = row.phone;
    }
    save(STORE.claim, S.claim);
    S.daysEdited = false;
    syncClaimPeriod();
    refreshClaimTools();
    if (num(row.claimAmt)) {
      S.claim.cl_amount = num(row.claimAmt);
      writeField(clSheet, 'cl_amount', num(row.claimAmt));
    } else {
      calcClaim();
    }
    S.claimSourceNo = row.no;
  }

  /* ============================================================
     보험보증 리스트
     ============================================================ */
  var COLS = [
    { k: 'no', l: 'NO', t: 'num' }, { k: 'date', l: '일자', t: 'date' }, { k: 'outTime', l: '출고시간', t: 'text' },
    { k: 'rentalCar', l: '대차차종', t: 'text' }, { k: 'carNo', l: '차량번호', t: 'text' },
    { k: 'inDate', l: '입고일자', t: 'date' }, { k: 'inTime', l: '입고시간', t: 'text' },
    { k: 'renter', l: '임차인', t: 'text' }, { k: 'phone', l: '연락처', t: 'text' },
    { k: 'damageCar', l: '피해차종', t: 'text' }, { k: 'damageNo', l: '피해차량번호', t: 'text' },
    { k: 'insurer', l: '보험사', t: 'text' }, { k: 'claimNo', l: '접수번호', t: 'text' },
    { k: 'insStaff', l: '보험담당자', t: 'text' }, { k: 'garage', l: '공업사', t: 'text' },
    { k: 'claimAmt', l: '청구금액', t: 'money' }, { k: 'paidAmt', l: '지급금액', t: 'money' },
    { k: 'claimDate', l: '청구일자', t: 'date' }, { k: 'ref', l: '소개처', t: 'text' }, { k: 'note', l: '비고', t: 'text' }
  ];

  function seedRows() { return JSON.parse(JSON.stringify(D.seed || [])); }
  function isUnpaid(r) { return num(r.claimAmt) > 0 && !num(r.paidAmt); }

  function filteredRows() {
    var f = S.filters;
    var q = (f.q || '').trim().toLowerCase();
    return S.rows.filter(function (r) {
      if (f.month && String(r.date || '').slice(0, 7) !== f.month) return false;
      if (f.insurer && (r.insurer || '') !== f.insurer) return false;
      if (f.unpaid && !isUnpaid(r)) return false;
      if (q) {
        var hay = [r.renter, r.carNo, r.claimNo, r.garage, r.damageNo, r.rentalCar, r.insurer, r.phone, r.note, r.ref]
          .join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function renderSummary() {
    var sumClaim = 0, sumPaid = 0, unpaid = 0;
    S.rows.forEach(function (r) {
      sumClaim += num(r.claimAmt);
      sumPaid += num(r.paidAmt);
      if (isUnpaid(r)) unpaid++;
    });
    $('#summaryGrid').innerHTML =
      '<div class="sum-card navy"><div class="k">총 건수</div><div class="v">' + S.rows.length + '건</div><div class="s">화성 보험보증 전체</div></div>' +
      '<div class="sum-card"><div class="k">총 청구금액</div><div class="v">' + won(sumClaim) + '</div><div class="s">원</div></div>' +
      '<div class="sum-card ok"><div class="k">총 지급금액</div><div class="v">' + won(sumPaid) + '</div><div class="s">원</div></div>' +
      '<div class="sum-card warn"><div class="k">미수 · 확인 필요</div><div class="v">' + unpaid + '건</div><div class="s">청구 후 지급 미확인</div></div>';
  }

  function renderFilters() {
    var months = {}, insurers = {};
    S.rows.forEach(function (r) {
      var m = String(r.date || '').slice(0, 7);
      if (m) months[m] = (months[m] || 0) + 1;
      if (r.insurer) insurers[r.insurer] = (insurers[r.insurer] || 0) + 1;
    });
    var mSel = $('#fMonth');
    mSel.innerHTML = '<option value="">전체 월</option>' + Object.keys(months).sort().reverse().map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m.replace('-', '년 ') + '월') + ' (' + months[m] + ')</option>';
    }).join('');
    mSel.value = S.filters.month || '';
    var iSel = $('#fInsurer');
    iSel.innerHTML = '<option value="">전체 보험사</option>' + Object.keys(insurers).sort().map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(k) + ' (' + insurers[k] + ')</option>';
    }).join('');
    iSel.value = S.filters.insurer || '';
  }

  function renderList() {
    var rows = filteredRows();
    $('#listBody').innerHTML = rows.map(function (r) {
      return '<tr data-no="' + esc(r.no) + '"' + (String(r.no) === String(S.flashNo) ? ' class="flash"' : '') + '>' + COLS.map(function (c) {
        var v = r[c.k];
        var cls = (c.t === 'num' || c.t === 'money') ? ' class="num"' : '';
        var text = c.t === 'money' ? (v === '' || v == null ? '' : won(v)) : esc(v);
        if (c.k === 'claimAmt' && isUnpaid(r)) text += ' <span class="badge wait">미수</span>';
        if (c.k === 'paidAmt' && num(v) > 0) text = '<span class="badge done">' + won(v) + '</span>';
        return '<td' + cls + '>' + text + '</td>';
      }).join('') + '</tr>';
    }).join('');

    $('#listCards').innerHTML = rows.map(function (r) {
      var badge = isUnpaid(r) ? '<span class="badge wait">미수</span>'
        : num(r.paidAmt) > 0 ? '<span class="badge done">지급완료</span>' : '<span class="badge none">대차</span>';
      return '<div class="row-card' + (String(r.no) === String(S.flashNo) ? ' flash' : '') + '" data-no="' + esc(r.no) + '">'
        + '<div class="rc-top"><div><span class="rc-no">' + esc(r.no) + '</span> <span class="rc-name">' + esc(r.renter || '이름없음') + '</span></div>' + badge + '</div>'
        + '<div class="rc-sub">' + esc(r.rentalCar || '') + ' ' + esc(r.carNo || '') + ' · ' + esc(r.date || '') + ' ' + esc(r.outTime || '') + '</div>'
        + '<div class="rc-meta">'
        + (r.insurer ? '<span>🏢 ' + esc(r.insurer) + '</span>' : '')
        + (r.claimNo ? '<span># ' + esc(r.claimNo) + '</span>' : '')
        + (r.damageNo ? '<span>🚗 ' + esc(r.damageCar || '') + ' ' + esc(r.damageNo) + '</span>' : '')
        + (r.garage ? '<span>🔧 ' + esc(r.garage) + '</span>' : '')
        + '</div>'
        + '<div class="rc-money"><span>청구 ' + (num(r.claimAmt) ? won(r.claimAmt) + '원' : '—') + '</span>'
        + '<span>지급 ' + (num(r.paidAmt) ? won(r.paidAmt) + '원' : '—') + '</span></div></div>';
    }).join('');

    var empty = $('#listEmpty');
    empty.hidden = rows.length > 0;
    if (!rows.length) {
      empty.textContent = S.rows.length
        ? '조건에 맞는 건이 없습니다.'
        : '저장된 건이 없습니다. [＋ 새 건] 또는 청구서의 [보험보증 리스트에 저장]으로 추가하세요.';
    }
  }

  function renderAll() { renderFilters(); renderList(); renderSummary(); }

  function findRow(no) { return S.rows.find(function (r) { return String(r.no) === String(no); }); }

  function openRowDetail(no) {
    var r = findRow(no);
    if (!r) return;
    var pairs = COLS.map(function (c) {
      var v = r[c.k];
      var text = c.t === 'money' ? (v === '' || v == null || v === 0 ? '—' : won(v) + '원') : (v || '—');
      return '<div class="dk">' + esc(c.l) + '</div><div class="dv">' + esc(text) + '</div>';
    }).join('');
    var m = openModal({
      title: (r.renter || '건') + ' · ' + (r.carNo || '') + (isUnpaid(r) ? '  (미수)' : ''),
      bodyHTML: '<div class="detail-grid">' + pairs + '</div>',
      footerHTML:
        '<button type="button" class="btn primary" data-act="toClaim">🧾 청구서로 불러오기</button>' +
        '<button type="button" class="btn" data-act="edit">✏️ 수정</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn danger" data-act="del">삭제</button>'
    });
    $('[data-act="toClaim"]', m.el).addEventListener('click', function () {
      rowToClaim(r); m.close(); setTab('hwaseong'); setSubView('claim'); toast('청구서로 불러왔습니다');
    });
    $('[data-act="edit"]', m.el).addEventListener('click', function () { m.close(); openRowEditor(r); });
    $('[data-act="del"]', m.el).addEventListener('click', function () {
      if (!confirm(r.no + '번 항목을 삭제할까요?')) return;
      var dbId = r._dbId;
      S.rows = S.rows.filter(function (x) { return String(x.no) !== String(r.no); });
      save(STORE.rows, S.rows);
      m.close(); renderAll();
      if (dbId && window.HR_DB && HR_DB.enabled) {
        HR_DB.insuranceDelete(dbId).catch(function (err) {
          console.warn('보험보증 서버 삭제 실패', err);
          toast('서버에서 지우지 못했습니다 — 새로고침하면 다시 나타날 수 있습니다');
        });
      }
      toast('삭제했습니다');
    });
  }

  function openRowEditor(row) {
    var isNew = !row;
    var data = row ? Object.assign({}, row) : { claimDate: todayISO(), date: todayISO() };
    var fields = COLS.filter(function (c) { return c.k !== 'no'; }).map(function (c) {
      var type = c.t === 'date' ? 'date' : (c.t === 'money' ? 'number' : 'text');
      var wide = (c.k === 'note' || c.k === 'garage' || c.k === 'ref') ? ' wide' : '';
      return '<div class="field' + wide + '"><label>' + esc(c.l) + '</label>'
        + '<input data-f="' + c.k + '" type="' + type + '" value="' + esc(data[c.k] == null ? '' : data[c.k]) + '"'
        + (type === 'number' ? ' inputmode="numeric"' : '') + ' /></div>';
    }).join('');
    var m = openModal({
      title: isNew ? '새 건 추가' : (row.no + '번 수정'),
      bodyHTML: '<div class="field-grid">' + fields + '</div>',
      footerHTML: '<span class="spacer"></span><button type="button" class="btn" data-act="cancel">취소</button>' +
        '<button type="button" class="btn primary" data-act="save">저장</button>'
    });
    $('[data-act="cancel"]', m.el).addEventListener('click', m.close);
    $('[data-act="save"]', m.el).addEventListener('click', function () {
      var out = {};
      COLS.forEach(function (c) {
        if (c.k === 'no') return;
        var el = $('[data-f="' + c.k + '"]', m.el);
        var v = el ? el.value : '';
        out[c.k] = (c.t === 'money' && v !== '') ? num(v) : v;
      });
      if (isNew) {
        var maxNo = S.rows.reduce(function (mx, r) { return Math.max(mx, Number(r.no) || 0); }, 0);
        out.no = String(maxNo + 1);
        S.rows.push(out);
      } else {
        out.no = row.no;
        out._dbId = row._dbId;
        var i = S.rows.findIndex(function (r) { return String(r.no) === String(row.no); });
        if (i >= 0) S.rows[i] = out;
      }
      save(STORE.rows, S.rows);
      m.close(); renderAll();
      toast(isNew ? '추가했습니다' : '수정했습니다');
      if (window.HR_DB && HR_DB.enabled) {
        var payload = dbInsurancePayload(out);
        var job2 = (!isNew && row && row._dbId)
          ? HR_DB.insuranceUpdate(row._dbId, payload)
          : HR_DB.insuranceAdd(payload);
        job2.then(function (saved) {
          if (saved && saved.id) {
            var j = S.rows.findIndex(function (x) { return String(x.no) === String(out.no); });
            if (j >= 0) { S.rows[j]._dbId = saved.id; save(STORE.rows, S.rows); }
          }
        }).catch(function (err) {
          console.warn('보험보증 서버 저장 실패', err);
          toast('서버 저장 실패 — 이 기기에만 저장했습니다');
        });
      }
    });
  }

  function exportExcel() {
    if (!window.XLSX) { toast('엑셀 라이브러리를 불러오지 못했습니다'); return; }
    var aoa = [COLS.map(function (c) { return c.l; })];
    S.rows.forEach(function (r) {
      aoa.push(COLS.map(function (c) {
        var v = r[c.k];
        if (c.t === 'money') return (v === '' || v == null) ? '' : num(v);
        return v == null ? '' : v;
      }));
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    var widths = { no: 5, date: 11, outTime: 8, rentalCar: 9, carNo: 11, inDate: 11, inTime: 8, renter: 9, phone: 13,
      damageCar: 9, damageNo: 11, insurer: 7, claimNo: 15, insStaff: 9, garage: 14, claimAmt: 11, paidAmt: 11,
      claimDate: 11, ref: 10, note: 40 };
    ws['!cols'] = COLS.map(function (c) { return { wch: widths[c.k] || 10 }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '보험보증리스트');
    var name = '화성_보험보증_리스트_' + todayISO() + '.xlsx';
    XLSX.writeFile(wb, name);
    toast(name + ' 내보냈습니다');
  }

  function excelSerialToISO(n) {
    try {
      var d = XLSX.SSF.parse_date_code(n);
      return d ? d.y + '-' + pad2(d.m) + '-' + pad2(d.d) : '';
    } catch (e) { return ''; }
  }
  function normalizeDate(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) return v.getFullYear() + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
    if (typeof v === 'number') return excelSerialToISO(v);
    var s = String(v).trim();
    var m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (m) return m[1] + '-' + pad2(Number(m[2])) + '-' + pad2(Number(m[3]));
    return s;
  }
  function normalizeTime(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) return pad2(v.getHours()) + ':' + pad2(v.getMinutes());
    if (typeof v === 'number') {
      if (v > 0 && v < 1) {
        var total = Math.round(v * 1440);
        return pad2(Math.floor(total / 60) % 24) + ':' + pad2(total % 60);
      }
      var s0 = String(v).padStart(4, '0');
      return s0.slice(0, 2) + ':' + s0.slice(2, 4);
    }
    var t = String(v).trim();
    var m = t.match(/^(\d{1,2}):(\d{2})/);
    if (m) return pad2(Number(m[1])) + ':' + m[2];
    if (/^\d{3,4}$/.test(t)) { var s2 = t.padStart(4, '0'); return s2.slice(0, 2) + ':' + s2.slice(2); }
    return t;
  }

  function importExcel(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true });
        var ws = wb.Sheets[wb.SheetNames[0]];
        var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false });
        var headerIdx = -1;
        for (var i = 0; i < Math.min(aoa.length, 10); i++) {
          if ((aoa[i] || []).some(function (c) { return String(c || '').replace(/\s/g, '') === '임차인'; })) { headerIdx = i; break; }
        }
        if (headerIdx < 0) { toast('엑셀에서 "임차인" 머리글 행을 찾지 못했습니다'); return; }
        var header = aoa[headerIdx].map(function (c) { return String(c || '').replace(/\s/g, ''); });
        var alias = {
          'NO': 'no', '일자': 'date', '출고시간': 'outTime', '대차차종': 'rentalCar', '차량번호': 'carNo',
          '입고일자': 'inDate', '입고시간': 'inTime', '임차인': 'renter', '연락처': 'phone',
          '피해차종': 'damageCar', '피해차량번호': 'damageNo', '보험사': 'insurer', '접수번호': 'claimNo',
          '보험담당자': 'insStaff', '공업사': 'garage', '청구금액': 'claimAmt', '지급금액': 'paidAmt',
          '청구일자': 'claimDate', '소개처': 'ref', '비고': 'note'
        };
        var seenCarNo = false;
        var map = header.map(function (h) {
          if (h === '차량번호') {
            if (!seenCarNo) { seenCarNo = true; return 'carNo'; }
            return 'damageNo';
          }
          return alias[h] || null;
        });
        var rows = [];
        for (var r = headerIdx + 1; r < aoa.length; r++) {
          var line = aoa[r] || [];
          var o = {};
          map.forEach(function (key, ci) {
            if (!key) return;
            var v = line[ci];
            if (key === 'date' || key === 'inDate' || key === 'claimDate') v = normalizeDate(v);
            else if (key === 'outTime' || key === 'inTime') v = normalizeTime(v);
            else if (key === 'claimAmt' || key === 'paidAmt') v = (v == null || v === '') ? '' : num(v);
            else v = (v == null) ? '' : String(v).trim();
            o[key] = v;
          });
          if (!o.renter && !o.carNo && !o.claimNo) continue;
          rows.push(o);
        }
        if (!rows.length) { toast('불러올 데이터가 없습니다'); return; }
        var ok = confirm('엑셀에서 ' + rows.length + '건을 읽었습니다.\n기존 ' + S.rows.length + '건을 지우고 이 내용으로 바꿀까요?\n(취소를 누르면 뒤에 이어 붙입니다)');
        if (ok) S.rows = [];
        var baseNo = S.rows.reduce(function (mx, x) { return Math.max(mx, Number(x.no) || 0); }, 0);
        rows.forEach(function (o, i) { if (!o.no) o.no = String(baseNo + i + 1); S.rows.push(o); });
        save(STORE.rows, S.rows);
        renderAll();
        toast(rows.length + '건을 불러왔습니다');
      } catch (err) {
        console.error(err);
        toast('엑셀을 읽지 못했습니다: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function mapInsuranceRow(r) {
    return {
      no: r.row_no, date: r.out_date || '', outTime: r.out_time || '',
      rentalCar: r.rent_car || '', carNo: r.rent_plate || '',
      inDate: r.in_date || '', inTime: r.in_time || '',
      renter: r.renter_name || '', phone: r.renter_phone || '',
      damageCar: r.damage_car || '', damageNo: r.damage_plate || '',
      insurer: r.insurer || '', claimNo: r.claim_no || '', insStaff: r.adjuster || '',
      garage: r.garage || '',
      claimAmt: (r.claim_amount == null ? '' : r.claim_amount),
      paidAmt: (r.paid_amount == null ? '' : r.paid_amount),
      claimDate: r.claim_date || '', ref: r.referrer || '', note: r.memo || '',
      _dbId: r.id
    };
  }
  function dbInsurancePayload(row) {
    return {
      month_key: (row.date || todayISO()).slice(0, 7),
      row_no: Number(row.no) || 0,
      out_date: row.date || '', out_time: row.outTime || '',
      rent_car: row.rentalCar || '', rent_plate: row.carNo || '',
      in_date: row.inDate || '', in_time: row.inTime || '',
      renter_name: row.renter || '', renter_phone: row.phone || '',
      damage_car: row.damageCar || '', damage_plate: row.damageNo || '',
      insurer: row.insurer || '', claim_no: row.claimNo || '', adjuster: row.insStaff || '',
      garage: row.garage || '',
      claim_amount: num(row.claimAmt) || null,
      paid_amount: num(row.paidAmt) || null,
      claim_date: row.claimDate || '', referrer: row.ref || '', memo: row.note || ''
    };
  }

  function initList() {
    var stored = load(STORE.rows, null);
    S.rows = Array.isArray(stored) ? stored : seedRows();
    if (!Array.isArray(stored)) save(STORE.rows, S.rows);
    renderFilters(); renderList(); renderSummary();

    $('#fSearch').addEventListener('input', function () { S.filters.q = this.value; renderList(); });
    $('#fMonth').addEventListener('change', function () { S.filters.month = this.value; renderList(); });
    $('#fInsurer').addEventListener('change', function () { S.filters.insurer = this.value; renderList(); });
    $('#fUnpaid').addEventListener('change', function () { S.filters.unpaid = this.checked; renderList(); });
    $('#listBody').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-no]');
      if (tr) openRowDetail(tr.dataset.no);
    });
    $('#listCards').addEventListener('click', function (e) {
      var card = e.target.closest('.row-card[data-no]');
      if (card) openRowDetail(card.dataset.no);
    });
    $('#btnRowAdd').addEventListener('click', function () { openRowEditor(null); });
    $('#btnExport').addEventListener('click', exportExcel);
    $('#btnImport').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) importExcel(f);
      this.value = '';
    });
    $('#btnSeedReset').addEventListener('click', function () {
      if (!confirm('리스트를 12월 원본(엑셀) 데이터 ' + (D.seed || []).length + '건으로 되돌릴까요?\n지금까지 저장한 내용은 사라집니다.')) return;
      S.rows = seedRows();
      save(STORE.rows, S.rows);
      renderAll();
      toast('원본 데이터로 되돌렸습니다');
    });
  }

  /* ============================================================
     차량보유현황 (사무실 클립보드)
     ============================================================ */
  var BRANCH_MAIN = ['화성', '롯데', 'SK'];
  var BRANCH_EXTRA = ['SOS', '장기렌트'];
  var STATUS_CODES = [
    { code: '', label: '대여중', short: '', cls: '' },
    { code: 'office', label: '● 사무실', short: '●', cls: 'mk-office' },
    { code: 'gravel', label: '● 자갈', short: '●', cls: 'mk-gravel' },
    { code: 'team', label: '▲ 팀장', short: '▲', cls: 'mk-team' },
    { code: 'ceo', label: '★ 대표님', short: '★', cls: 'mk-ceo' },
    { code: 'memo', label: '직접입력', short: '', cls: '' }
  ];

  function me() { return load('hr_me_v4', null); }
  function myName() { var m = me(); return m ? m.name : ''; }

  function vehRec(plate) {
    var r = S.veh[plate] || {};
    return { code: r.code || '', memo: r.memo || '' };
  }
  function vehMark(rec) {
    if (!rec.code) return '';
    if (rec.code === 'memo') return rec.memo || '';
    var c = STATUS_CODES.find(function (x) { return x.code === rec.code; });
    return c ? c.short : '';
  }
  function vehCls(rec) {
    var c = STATUS_CODES.find(function (x) { return x.code === rec.code; });
    return c ? c.cls : '';
  }
  function isAvail(rec) { return !!rec.code; }

  function branchList(group) {
    return D.vehicles.filter(function (v) { return v.g === group; });
  }
  function availCount(group) {
    return branchList(group).filter(function (v) { return isAvail(vehRec(v.plate)); }).length;
  }

  function cellHTML(v) {
    if (!v) return '<td class="clip-cell is-empty"></td>';
    var rec = vehRec(v.plate);
    var mark = vehMark(rec);
    return '<td class="clip-cell"><button type="button" class="clip-cell-btn" data-plate="' + esc(v.plate) + '" data-group="' + esc(v.g) + '">' +
      '<span class="ce-model">' + esc(v.model) + '</span>' +
      (v.fuel ? '<span class="ce-fuel">' + esc(v.fuel) + '</span>' : '') +
      '<span class="ce-plate">' + esc(v.plate) + '</span>' +
      '<span class="ce-mark ' + vehCls(rec) + (rec.code === 'memo' ? ' memo' : '') + '">' + esc(mark) + '</span>' +
      '</button></td>';
  }

  function clipboardTable(groups, withHeaderCount) {
    var lists = groups.map(branchList);
    var rows = lists.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    var head = '<thead><tr>' + groups.map(function (g, i) {
      return '<th class="clip-th"><span class="ct-name">' + esc(g) + '</span>' +
        (withHeaderCount ? '<span class="ct-count">' + lists[i].length + '</span>' : '') + '</th>';
    }).join('') + '</tr></thead>';
    var body = '<tbody>';
    for (var r = 0; r < rows; r++) {
      body += '<tr>';
      for (var c = 0; c < groups.length; c++) body += cellHTML(lists[c][r]);
      body += '</tr>';
    }
    body += '</tbody>';
    var foot = '<tfoot><tr>' + groups.map(function (g) {
      return '<td class="clip-td"><span class="cf-num">' + availCount(g) + '</span></td>';
    }).join('') + '</tr></tfoot>';
    return '<table class="clip-tbl">' + head + body + foot + '</table>';
  }

  function renderVehicles() {
    $('#clipGrid').innerHTML = clipboardTable(BRANCH_MAIN, true);
    $('#clipExtra').innerHTML = clipboardTable(BRANCH_EXTRA, true);
    var dot = $('#vehSync');
    if (dot) {
      if (window.HR_DB && HR_DB.enabled) {
        dot.textContent = HR_DB.error() ? '오프라인(이 기기에만 저장)' : '실시간 연결됨';
        dot.className = 'sync-dot ' + (HR_DB.error() ? 'off' : 'on');
      } else {
        dot.textContent = '이 기기에만 저장';
        dot.className = 'sync-dot off';
      }
    }
  }

  function setVehicleStatus(plate, code, memo) {
    var rec = { code: code, memo: memo || '' };
    S.veh[plate] = rec;
    save(STORE.veh, S.veh);
    renderVehicles();
    if (HR_DB && HR_DB.enabled) {
      HR_DB.vehicleUpdate(plate, code, memo || '', myName()).catch(function (err) {
        console.warn('차량 상태 저장 실패', err);
        toast('서버 저장 실패 — 이 기기에만 저장했습니다');
      });
    }
  }

  function openStatusPicker(plate) {
    var v = D.vehicles.find(function (x) { return x.plate === plate; });
    if (!v) return;
    var rec = vehRec(plate);
    var pending = { code: rec.code, memo: rec.memo };
    var m = openModal({
      title: v.model + ' · ' + plate,
      className: 'center status-sheet',
      bodyHTML:
        '<div class="share-hint" style="margin-bottom:10px">' + esc(v.g) + ' · ' + esc(D.fuelLabels[v.fuel] || '유종 미지정') +
        ' · 지금 상태 <b>' + esc(rec.code ? (STATUS_CODES.find(function (x) { return x.code === rec.code; }) || {}).label || rec.memo : '대여중(빈칸)') + '</b></div>' +
        '<div class="status-opts">' + STATUS_CODES.map(function (c) {
          return '<button type="button" class="status-opt' + (c.code === rec.code ? ' on' : '') + '" data-code="' + c.code + '">' +
            '<span class="s-ico ' + c.cls + '">' + (c.short || '·') + '</span><span>' + esc(c.label) + '</span></button>';
        }).join('') + '</div>' +
        '<div id="statusMemoWrap"' + (rec.code === 'memo' ? '' : ' hidden') + '>' +
          '<div class="quick-chips">' + (D.locations || []).map(function (loc) {
            return '<button type="button" class="chip" data-loc="' + esc(loc) + '">' + esc(loc) + '</button>';
          }).join('') + '</div>' +
          '<div class="status-memo-row"><input class="ui-input" id="statusMemo" placeholder="직접입력 (예: 능동, 오산, 현마)" value="' + esc(rec.memo) + '" autocomplete="off" /></div>' +
        '</div>',
      footerHTML: '<span class="spacer"></span><button type="button" class="btn" data-act="cancel">취소</button>' +
        '<button type="button" class="btn primary" data-act="save">저장</button>'
    });

    $$('.status-opt', m.el).forEach(function (b) {
      b.addEventListener('click', function () {
        pending.code = b.dataset.code;
        $$('.status-opt', m.el).forEach(function (x) { x.classList.toggle('on', x === b); });
        var wrap = $('#statusMemoWrap', m.el);
        if (wrap) wrap.hidden = (b.dataset.code !== 'memo');
        if (b.dataset.code === 'memo') $('#statusMemo', m.el).focus();
      });
    });
    $$('.quick-chips .chip', m.el).forEach(function (chip) {
      chip.addEventListener('click', function () {
        $('#statusMemo', m.el).value = chip.dataset.loc;
        pending.code = 'memo';
        $$('.status-opt', m.el).forEach(function (x) { x.classList.toggle('on', x.dataset.code === 'memo'); });
        $$('.quick-chips .chip', m.el).forEach(function (c) { c.classList.toggle('on', c === chip); });
      });
    });
    $$('.quick-chips .chip', m.el).forEach(function (c) {
      if (rec.code === 'memo' && rec.memo === c.dataset.loc) c.classList.add('on');
    });
    $('[data-act="cancel"]', m.el).addEventListener('click', m.close);
    $('[data-act="save"]', m.el).addEventListener('click', function () {
      var memo = ($('#statusMemo', m.el).value || '').trim();
      if (pending.code === 'memo' && !memo) { toast('표시할 내용을 입력해 주세요'); return; }
      setVehicleStatus(plate, pending.code, pending.code === 'memo' ? memo : '');
      m.close();
      toast(v.model + ' ' + plate + ' 상태를 저장했습니다');
    });
  }

  function initVehicles() {
    S.veh = load(STORE.veh, {}) || {};
    document.addEventListener('click', function (e) {
      var row = e.target.closest('.clip-cell-btn');
      if (row) { openStatusPicker(row.dataset.plate); return; }
    });
    var btn = $('#btnVehRefresh');
    if (btn) btn.addEventListener('click', function () { syncFromDB(true); toast('새로고침했습니다'); });
    renderVehicles();
  }

  /* ============================================================
     To Do List
     ============================================================ */
  var DEFAULT_STAFF = [
    { id: 'ceo', name: '대표님', role: '대표님' },
    { id: 'lead', name: '팀장', role: '팀장' },
    { id: 'office', name: '사무실', role: '사무실' }
  ];

  function todoChecks(t) { return t.checks || {}; }

  function todoDoneNames(t) {
    var checks = todoChecks(t);
    var names = [];
    Object.keys(checks).forEach(function (k) {
      if (!checks[k]) return;
      var st = S.staff.find(function (s) { return s.id === k; });
      names.push(st ? st.name : (typeof checks[k] === 'string' ? checks[k] : k));
    });
    return names;
  }

  function renderTodo() {
    $('#todoHead').innerHTML = '<tr><th class="td-task">할 일</th><th class="td-chk">완료</th><th class="td-del"></th></tr>';

    $('#todoBody').innerHTML = S.todos.map(function (t) {
      var doneNames = todoDoneNames(t);
      var isDone = doneNames.length > 0;
      var btnLabel = isDone ? ('✓ ' + doneNames.join(', ')) : '';
      return '<tr data-id="' + esc(t.id) + '" class="' + (isDone ? 'todo-done' : '') + '">' +
        '<td class="td-task"><div class="todo-line"><span class="todo-text">' + esc(t.text) + '</span>' +
        (t.created_by ? '<span class="todo-author">' + esc(t.created_by) + '</span>' : '') + '</div></td>' +
        '<td class="td-chk"><button type="button" class="todo-chk-btn' + (isDone ? ' on' : '') + '" data-toggle-todo="' + esc(t.id) + '" aria-label="완료 체크">' + esc(btnLabel) + '</button></td>' +
        '<td class="td-del"><button type="button" class="todo-del" data-del="' + esc(t.id) + '" aria-label="삭제">✕</button></td>' +
        '</tr>';
    }).join('') || '';

    $('#todoEmpty').hidden = S.todos.length > 0;
  }

  function renderTodoSuggest() {
    var box = $('#todoSuggest');
    var input = $('#todoInput');
    if (!box || !input) return;
    var val = (input.value || '').trim();
    var m = val.match(/([0-9가-힣A-Za-z]+)$/);
    var q = m ? m[1].toLowerCase() : '';
    if (!q || q.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
    var matches = D.vehicles.filter(function (v) {
      return v.plate.toLowerCase().indexOf(q) >= 0 || v.model.toLowerCase().indexOf(q) >= 0;
    }).slice(0, 6);
    if (!matches.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = matches.map(function (v) {
      return '<button type="button" class="todo-sug-chip" data-pick-plate="' + esc(v.plate) + '">' +
        esc(v.plate) + ' <span class="muted">' + esc(v.model) + '</span></button>';
    }).join('');
  }

  function addTodo() {
    var input = $('#todoInput');
    var text = (input.value || '').trim();
    if (!text) { input.focus(); return; }
    var who = myName();
    if (!who) {
      pickMe(function () { addTodo(); });
      return;
    }
    var draft = { id: 'tmp-' + uid(), text: text, checks: {}, created_by: who };
    S.todos.unshift(draft);
    save(STORE.todo, S.todos);
    renderTodo();
    input.value = '';
    renderTodoSuggest();
    input.focus();
    if (HR_DB && HR_DB.enabled) {
      HR_DB.todoAdd(text, who).then(function (row) {
        if (!row) return;
        var i = S.todos.findIndex(function (x) { return x.id === draft.id; });
        if (i >= 0) S.todos[i] = row;
        save(STORE.todo, S.todos);
        renderTodo();
      }).catch(function (err) {
        console.warn('할 일 저장 실패', err);
        toast('서버 저장 실패 — 이 기기에만 저장했습니다');
      });
    }
    toast('할 일을 추가했습니다');
  }

  function toggleTodoSingle(id) {
    var t = S.todos.find(function (x) { return x.id === id; });
    if (!t) return;
    t.checks = t.checks || {};
    var doneKeys = Object.keys(t.checks).filter(function (k) { return !!t.checks[k]; });
    if (doneKeys.length > 0) {
      t.checks = {};
    } else {
      var m = me();
      if (!m) {
        pickMe(function () { toggleTodoSingle(id); });
        return;
      }
      t.checks = {};
      t.checks[m.id] = m.name;
    }
    save(STORE.todo, S.todos);
    renderTodo();
    if (HR_DB && HR_DB.enabled && String(id).indexOf('tmp-') !== 0) {
      HR_DB.todoUpdateChecks(id, t.checks).catch(function (err) {
        console.warn('체크 저장 실패', err);
        toast('서버 저장 실패 — 이 기기에만 저장했습니다');
      });
    }
  }

  function deleteTodo(id) {
    S.todos = S.todos.filter(function (x) { return x.id !== id; });
    save(STORE.todo, S.todos);
    renderTodo();
    if (HR_DB && HR_DB.enabled && String(id).indexOf('tmp-') !== 0) {
      HR_DB.todoDelete(id).catch(function (err) { console.warn('삭제 실패', err); });
    }
  }

  function initTodo() {
    S.staff = load(STORE.staff, null) || DEFAULT_STAFF.slice();
    S.todos = load(STORE.todo, []) || [];
    save(STORE.staff, S.staff);
    save(STORE.todo, S.todos);

    $('#btnTodoAdd').addEventListener('click', addTodo);
    $('#todoInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') addTodo(); });
    $('#todoInput').addEventListener('input', renderTodoSuggest);
    var sug = $('#todoSuggest');
    if (sug) {
      sug.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pick-plate]');
        if (!b) return;
        var input = $('#todoInput');
        var v = input.value || '';
        input.value = v.replace(/([0-9가-힣A-Za-z]+)$/, b.dataset.pickPlate + ' ');
        renderTodoSuggest();
        input.focus();
      });
    }
    $('#todoBody').addEventListener('click', function (e) {
      var tgl = e.target.closest('[data-toggle-todo]');
      if (tgl) { toggleTodoSingle(tgl.dataset.toggleTodo); return; }
      var b = e.target.closest('[data-del]');
      if (b) { deleteTodo(b.dataset.del); return; }
    });
    $('#btnTodoClearDone').addEventListener('click', function () {
      var done = S.todos.filter(function (t) { return Object.keys(t.checks || {}).length; });
      if (!done.length) { toast('완료된 줄이 없습니다'); return; }
      if (!confirm('체크된 ' + done.length + '건을 정리할까요?')) return;
      done.forEach(function (t) { deleteTodo(t.id); });
      toast(done.length + '건을 정리했습니다');
    });
    renderTodo();
  }

  /* ============================================================
     관리자 (직원 관리) — Supabase rentcar_staff / 로컬 폴백
     ============================================================ */
  function randomInvite() {
    return 'HR-' + Math.random().toString(36).slice(2, 6).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
  }

  function openStaffEdit(st, done) {
    var m = openModal({
      title: '직원 정보 수정',
      className: 'center',
      bodyHTML: '<div class="field-grid">' +
        '<div class="field wide"><label>이름</label><input id="editName" value="' + esc(st.name) + '" /></div>' +
        '<div class="field wide"><label>역할</label><select id="editRole">' +
        ['대표님', '팀장', '사무실', '직원'].map(function (r) {
          return '<option value="' + r + '"' + (st.role === r ? ' selected' : '') + '>' + r + '</option>';
        }).join('') + '</select></div></div>' +
        '<p class="admin-note">이름을 바꾸면 To Do 체크표의 열 이름도 함께 바뀝니다.</p>',
      footerHTML: '<span class="spacer"></span><button type="button" class="btn" data-act="cancel">취소</button>' +
        '<button type="button" class="btn primary" data-act="save">저장</button>'
    });
    $('[data-act="cancel"]', m.el).addEventListener('click', m.close);
    $('[data-act="save"]', m.el).addEventListener('click', function () {
      var name = ($('#editName', m.el).value || '').trim();
      var role = $('#editRole', m.el).value;
      if (!name) { toast('이름을 입력해 주세요'); return; }
      var patch = { name: name, role: role, is_admin: (role === '대표님' || role === '팀장') };
      var applyLocal = function () {
        var local = S.staff.find(function (x) { return x.id === st.id; });
        if (local) { local.name = name; local.role = role; save(STORE.staff, S.staff); }
        var mm = me();
        if (mm && mm.id === st.id) { mm.name = name; mm.role = role; save('hr_me_v4', mm); updateSessionChip(); }
        renderTodo();
        if (done) done();
      };
      if (window.HR_DB && HR_DB.enabled && String(st.id).length > 20) {
        HR_DB.staffUpdate(st.id, patch).then(function () {
          m.close(); applyLocal(); toast('직원 정보를 저장했습니다');
        }).catch(function (err) {
          toast('저장 실패: ' + (err.message || err));
        });
      } else {
        m.close(); applyLocal(); toast('직원 정보를 저장했습니다');
      }
    });
  }

  function isAdminUser() {
    var m = me();
    if (!m) return true;           // 아직 사용자 선택 전에는 관리자 화면을 열어 설정할 수 있게
    return !!m.is_admin || m.role === '대표님' || m.role === '팀장';
  }

  function openAdmin() {
    var admin = isAdminUser();
    var m = openModal({
      title: '관리자 · 직원 관리',
      className: 'center admin-modal',
      bodyHTML:
        '<div class="admin-sec">' +
        '<div class="admin-title">직원 목록 <span class="hint">To Do·차량현황에서 이 이름으로 표시됩니다</span></div>' +
        '<div id="staffList" class="staff-list"><div class="hint">불러오는 중…</div></div>' +
        (admin ? ('<div class="staff-add">' +
        '<input class="ui-input" id="staffName" placeholder="직원 이름" />' +
        '<select class="ui-select" id="staffRole">' +
        '<option value="대표님">대표님</option><option value="팀장">팀장</option>' +
        '<option value="사무실" selected>사무실</option><option value="직원">직원</option></select>' +
        '<button type="button" class="btn accent sm" data-act="addStaff">＋ 추가</button>' +
        '</div>' +
        '<div class="admin-invite"><button type="button" class="btn sm" data-act="invite">🔗 초대 링크 만들기</button>' +
        '<span id="inviteOut" class="invite-out"></span></div>')
        : '<p class="admin-note">직원 추가·이름 변경·삭제는 관리자만 할 수 있습니다. 관리자에게 요청해 주세요.</p>') +
        '<p class="admin-note">직원은 초대 링크로 들어와 자기 이름으로 체크할 수 있습니다. 삭제하면 즉시 접근이 막히고 To Do 체크에서도 빠집니다.</p>' +
        '<p class="admin-note">현재 저장 위치: ' + (HR_DB && HR_DB.enabled ? 'Supabase (모든 직원 공유)' : '이 기기(localStorage)') + '</p>' +
        '</div>',
      footerHTML: '<span class="spacer"></span><button type="button" class="btn primary" data-act="close">닫기</button>'
    });

    function paint(list) {
      $('#staffList', m.el).innerHTML = list.map(function (s) {
        var isMe = (me() || {}).id === s.id;
        return '<div class="staff-row">' +
          '<div class="staff-info">' +
            '<span class="staff-name">' + esc(s.name) + (isMe ? ' <span class="badge done">나</span>' : '') + '</span>' +
            '<span class="badge ins">' + esc(s.role) + '</span>' +
            (s.invite_code ? '<span class="staff-code">' + esc(s.invite_code) + '</span>' : '') +
          '</div>' +
          '<div class="staff-acts">' +
            (s.invite_code ? '<button type="button" class="btn sm" data-copy="' + esc(location.origin + location.pathname + '?invite=' + s.invite_code) + '">🔗 초대 링크</button>' : '') +
            (isAdminUser() ? ('<button type="button" class="btn sm" data-edit="' + esc(s.id) + '">✏️ 이름 변경</button>' +
            '<button type="button" class="btn sm danger" data-remove="' + esc(s.id) + '" data-name="' + esc(s.name) + '">삭제</button>') : '') +
          '</div></div>';
      }).join('') || '<div class="hint">직원이 없습니다.</div>';
    }

    function loadStaff() {
      if (HR_DB && HR_DB.enabled) {
        HR_DB.staffList().then(function (rows) {
          if (Array.isArray(rows)) {
            S.staff = rows;
            save(STORE.staff, S.staff);
            paint(rows);
          }
        }).catch(function () { paint(S.staff); });
      } else {
        paint(S.staff.map(function (s) { return Object.assign({ invite_code: '' }, s); }));
      }
    }
    loadStaff();

    var addBtn = $('[data-act="addStaff"]', m.el);
    if (addBtn) addBtn.addEventListener('click', function () {
      var name = ($('#staffName', m.el).value || '').trim();
      var role = $('#staffRole', m.el).value;
      if (!name) { toast('직원 이름을 입력해 주세요'); return; }
      var code = randomInvite();
      if (HR_DB && HR_DB.enabled) {
        HR_DB.staffAdd(name, role, code).then(function (row) {
          $('#staffName', m.el).value = '';
          loadStaff(); syncStaff();
          var link = location.origin + location.pathname + '?invite=' + ((row && row.invite_code) || code);
          $('#inviteOut', m.el).innerHTML = name + ' 초대 링크 <span class="invite-link">' + esc(link) + '</span> ' +
            '<button type="button" class="btn sm" data-copy="' + esc(link) + '">복사</button>';
          toast(name + ' 님을 추가했습니다 — 초대 링크를 보내세요');
        }).catch(function (err) {
          console.error(err);
          toast('직원 추가 실패: ' + (err.message || err));
        });
      } else {
        S.staff.push({ id: uid(), name: name, role: role, invite_code: code });
        save(STORE.staff, S.staff);
        $('#staffName', m.el).value = '';
        loadStaff(); renderTodo();
        toast(name + ' 님을 추가했습니다');
      }
    });

    var invBtn = $('[data-act="invite"]', m.el);
    if (invBtn) invBtn.addEventListener('click', function () {
      var base = location.origin + location.pathname;
      var rows = S.staff.filter(function (s) { return s.invite_code; });
      if (!rows.length) { toast('먼저 직원을 추가해 주세요'); return; }
      $('#inviteOut', m.el).innerHTML = rows.map(function (s) {
        var link = base + '?invite=' + s.invite_code;
        return '<div>' + esc(s.name) + ' · <span class="invite-link">' + esc(link) + '</span> ' +
          '<button type="button" class="btn sm" data-copy="' + esc(link) + '">복사</button></div>';
      }).join('');
    });

    m.el.addEventListener('click', function (e) {
      var ed = e.target.closest('[data-edit]');
      if (ed) {
        var st = S.staff.find(function (x) { return x.id === ed.dataset.edit; });
        if (st) openStaffEdit(st, function () { loadStaff(); syncStaff(); renderTodo(); });
        return;
      }
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        var id = rm.dataset.remove, name = rm.dataset.name;
        if (!confirm(name + ' 님을 삭제할까요? 접근이 즉시 막히고 To Do 체크에서도 빠집니다.')) return;
        if (HR_DB && HR_DB.enabled) {
          HR_DB.staffDeactivate(id).then(function () { loadStaff(); syncStaff(); toast('삭제했습니다'); })
            .catch(function (err) { toast('삭제 실패: ' + (err.message || err)); });
        } else {
          S.staff = S.staff.filter(function (s) { return s.id !== id; });
          save(STORE.staff, S.staff);
          loadStaff(); renderTodo();
          toast('삭제했습니다');
        }
        return;
      }
      var cp = e.target.closest('[data-copy]');
      if (cp) {
        var text = cp.dataset.copy;
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('복사했습니다'); });
        else toast(text);
      }
    });
    $('[data-act="close"]', m.el).addEventListener('click', m.close);
  }

  /* ============================================================
     모달 / 서명 패드
     ============================================================ */
  function openModal(opts) {
    var back = document.createElement('div');
    back.className = 'modal-back ' + (opts.className || '');
    back.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>' + esc(opts.title || '') + '</h3>' +
      '<button type="button" class="x" aria-label="닫기">✕</button></div>' +
      '<div class="modal-body">' + (opts.bodyHTML || '') + '</div>' +
      (opts.footerHTML ? '<div class="modal-foot">' + opts.footerHTML + '</div>' : '') +
      '</div>';
    $('#modalRoot').appendChild(back);
    var close = function () { if (back.parentNode) back.remove(); };
    $('.x', back).addEventListener('click', close);
    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    var onKey = function (e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
    return { back: back, el: $('.modal', back), close: close };
  }

  function trimSignature(canvas) {
    try {
      var w = canvas.width, h = canvas.height;
      var data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      var minX = w, minY = h, maxX = 0, maxY = 0, found = false;
      for (var y = 0; y < h; y += 2) {
        for (var x = 0; x < w; x += 2) {
          var i = (y * w + x) * 4;
          var l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          if (l < 200) {
            found = true;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (!found) return canvas.toDataURL('image/png');
      var pad = Math.round(10 * (canvas.width / (canvas.clientWidth || canvas.width)));
      minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
      maxX = Math.min(w, maxX + pad); maxY = Math.min(h, maxY + pad);
      var out = document.createElement('canvas');
      out.width = maxX - minX; out.height = maxY - minY;
      out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    } catch (e) {
      return canvas.toDataURL('image/png');
    }
  }

  /* ============================================================
     캡처 / 공유 / 팩스 / 인쇄
     ============================================================ */
  var MONEY_KEYS = { cl_base_fee: 1, cl_extra_fee: 1, cl_amount: 1, total_fee: 1, prepaid: 1, vat: 1, net_sales: 1, claimAmt: 1, paidAmt: 1 };

  function staticValue(el) {
    var v = el.value;
    if (el.type === 'date') return v ? fmtDateHuman(v) : '';
    if (el.type === 'time') return v || '';
    if (MONEY_KEYS[el.dataset.key] && num(v)) return won(v);
    return v || '';
  }

  function buildStatic(sheet, opts) {
    var clone = sheet.cloneNode(true);
    clone.removeAttribute('id');
    clone.hidden = false;
    $$('[id]', clone).forEach(function (n) { n.removeAttribute('id'); });
    $$('.no-print', clone).forEach(function (n) { n.remove(); });

    $$('input, select, textarea', clone).forEach(function (el) {
      var span = document.createElement('span');
      var box = el.parentNode;
      var siblings = box && box.querySelectorAll ? box.querySelectorAll('input, select, textarea') : [];
      var hasText = false;
      if (box && box.childNodes) {
        Array.prototype.forEach.call(box.childNodes, function (n) {
          if (n.nodeType === 3 && n.textContent.trim()) hasText = true;
        });
      }
      var styleAttr = el.getAttribute('style') || '';
      var wm = styleAttr.match(/width:\s*([0-9.]+(?:px|%))/);
      var isInline = el.classList.contains('inp-inline') || !!wm || siblings.length > 1 || hasText;

      if (el.tagName === 'SELECT') {
        span.className = 'static-val';
        var opt = el.options[el.selectedIndex];
        span.textContent = opt ? opt.textContent : '';
      } else if (el.type === 'checkbox') {
        span.className = 'static-chk';
        span.textContent = el.checked ? '☑' : '☐';
      } else {
        span.className = 'static-val' + (el.classList.contains('inp-inline') ? ' inline' : '') + (isInline ? '' : ' block');
        if (wm) span.style.width = wm[1];
        var txt = staticValue(el);
        span.textContent = txt || '';
        if (!txt) span.innerHTML = '&nbsp;';
      }
      el.parentNode.replaceChild(span, el);
    });

    $$('.sig-slot', clone).forEach(function (slot) {
      var img = $('.sig-img', slot);
      if (img && !img.getAttribute('src')) img.parentNode.style.minHeight = '46px';
    });
    $$('.diag-hint', clone).forEach(function (n) { n.remove(); });

    clone.classList.add('capture');
    if (opts && opts.fax) clone.classList.add('fax-mode');
    return clone;
  }

  function busyOverlay(text) {
    var ov = document.createElement('div');
    ov.className = 'busy-overlay';
    ov.innerHTML = '<div class="busy-box"><div class="spinner"></div><div class="busy-text">' + esc(text || '이미지를 만드는 중…') +
      '</div><div class="busy-sub">잠시만 기다려 주세요</div></div>';
    document.body.appendChild(ov);
    return ov;
  }

  var FONT_CSS = null;
  function getFontCss() {
    if (FONT_CSS) return Promise.resolve(FONT_CSS);
    if (!window.htmlToImage || !htmlToImage.getFontEmbedCSS) return Promise.resolve('');
    return htmlToImage.getFontEmbedCSS(document.body).then(function (css) {
      FONT_CSS = css || '';
      return FONT_CSS;
    }).catch(function () { return ''; });
  }

  function renderCanvas(clone, scale) {
    var w = Math.ceil(clone.getBoundingClientRect().width) || 794;
    var h = Math.ceil(Math.max(clone.scrollHeight, clone.getBoundingClientRect().height));
    var fallback = function () {
      if (!window.html2canvas) return Promise.reject(new Error('이미지 라이브러리 없음'));
      return window.html2canvas(clone, {
        backgroundColor: '#ffffff', scale: scale, useCORS: true, logging: false,
        width: w, height: h + 4,
        windowWidth: Math.max(w + 60, 880), windowHeight: Math.max(h + 80, 900),
        scrollX: 0, scrollY: 0
      });
    };
    if (!window.htmlToImage || !htmlToImage.toCanvas) return fallback();
    return getFontCss().then(function (css) {
      return htmlToImage.toCanvas(clone, {
        backgroundColor: '#ffffff',
        pixelRatio: scale,
        width: w,
        height: h + 2,
        fontEmbedCSS: css,
        skipAutoScale: true,
        cacheBust: false,
        style: { margin: '0', transform: 'none' }
      });
    }).catch(function (err) {
      console.warn('html-to-image 실패 → html2canvas 재시도', err);
      return fallback();
    });
  }

  function captureCanvas(sheet, opts) {
    opts = opts || {};
    var scale = opts.scale || 3;
    var clone = buildStatic(sheet, opts);
    clone.style.zoom = '1';
    var host = document.createElement('div');
    host.className = 'capture-host';
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:99997;background:#fff;width:794px;overflow:visible;';
    document.body.appendChild(host);
    host.appendChild(clone);

    var overlay = busyOverlay(opts.fax ? '팩스용 이미지를 만드는 중…' : '이미지를 만드는 중…');
    var raf = function () {
      return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
    };
    var fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();

    return Promise.resolve(fontsReady).then(raf).then(function () {
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          renderCanvas(clone, scale).then(function (canvas) {
            if (opts.fax) faxify(canvas);
            resolve(canvas);
          }).catch(reject).then(function () {
            host.remove();
            overlay.remove();
          });
        }, 60);
      });
    }).catch(function (err) {
      host.remove();
      overlay.remove();
      throw err;
    });
  }

  function faxify(canvas) {
    try {
      var ctx = canvas.getContext('2d');
      var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        var l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        var v = l > 190 ? 255 : (l < 100 ? 0 : Math.round((l - 100) / 90 * 255));
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) { /* 무시 */ }
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      if (canvas.toBlob) canvas.toBlob(function (b) { resolve(b); }, 'image/png');
      else {
        var data = canvas.toDataURL('image/png').split(',')[1];
        var bin = atob(data), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: 'image/png' }));
      }
    });
  }

  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function docName(kind, who) {
    var n = who ? '_' + String(who).replace(/[\/\\:*?"<>|\s]/g, '') : '';
    return '화성렌트카_' + kind + '_' + todayISO() + n + '.png';
  }

  function loadTermsFile(opts) {
    if (!opts || !opts.termsUrl) return Promise.resolve(null);
    return fetch(opts.termsUrl).then(function (r) {
      if (!r.ok) return null;
      return r.blob();
    }).then(function (blob) {
      if (!blob) return null;
      var tName = opts.filename.replace(/\.png$/i, '_약관.jpg');
      try { return { blob: blob, name: tName, file: new File([blob], tName, { type: 'image/jpeg' }) }; }
      catch (e) { return { blob: blob, name: tName, file: null }; }
    }).catch(function () { return null; });
  }

  function shareOrDownload(canvas, opts) {
    return Promise.all([canvasToBlob(canvas), loadTermsFile(opts)]).then(function (res) {
      var blob = res[0], terms = res[1];
      var file = null;
      try { file = new File([blob], opts.filename, { type: 'image/png' }); } catch (e) { file = null; }
      var files = [];
      if (file) files.push(file);
      if (terms && terms.file) files.push(terms.file);
      var canShare = !!(files.length && navigator.canShare && navigator.canShare({ files: files }) && navigator.share);
      if (!canShare && file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        files = [file];
        canShare = true;
      }
      if (canShare) {
        return navigator.share({ files: files, title: opts.title || '화성렌트카', text: opts.text || '' })
          .then(function () { toast(files.length > 1 ? '계약서+약관 2장을 공유창에 올렸습니다' : '공유 창을 열었습니다. 문자·카톡을 선택하세요'); })
          .catch(function (err) {
            if (err && err.name === 'AbortError') return;
            downloadBlob(blob, opts.filename);
            if (terms && terms.blob) downloadBlob(terms.blob, terms.name);
            showShareFallback(opts);
          });
      }
      downloadBlob(blob, opts.filename);
      if (terms && terms.blob) downloadBlob(terms.blob, terms.name);
      showShareFallback(opts);
      return null;
    });
  }

  function showShareFallback(opts) {
    if (opts.fax) {
      toast('이미지를 저장했습니다. 다운로드된 이미지를 모바일팩스·웹팩스에 첨부해 발송하세요', 5200);
      return;
    }
    var m = openModal({
      title: '이미지를 저장했습니다',
      className: 'center',
      bodyHTML: '<div class="share-hint">브라우저가 직접 공유를 지원하지 않아 <b>' + esc(opts.filename) +
        '</b> 파일을 다운로드했습니다.<br />문자·카카오톡에서 사진 첨부로 이 파일을 골라 보내 주세요.</div>',
      footerHTML: '<a class="btn sms-link" href="sms:">📱 문자앱 열기</a><span class="spacer"></span>' +
        '<button type="button" class="btn primary" data-act="ok">확인</button>'
    });
    $('[data-act="ok"]', m.el).addEventListener('click', m.close);
    toast('이미지를 저장했습니다 · 문자/카톡에 사진으로 첨부하세요', 4200);
  }

  function captureAnd(kind, sheet, opts) {
    if (kind === 'image') {
      return Promise.all([captureCanvas(sheet, opts).then(canvasToBlob), loadTermsFile(opts)]).then(function (res) {
        downloadBlob(res[0], opts.filename);
        if (res[1] && res[1].blob) downloadBlob(res[1].blob, res[1].name);
        toast(res[1] ? '계약서·약관 이미지 2장을 저장했습니다' : ('이미지를 저장했습니다 (' + opts.filename + ')'));
      }).catch(function (err) {
        console.error(err);
        toast('이미지를 만들지 못했습니다: ' + (err && err.message ? err.message : '알 수 없는 오류'));
      });
    }
    return captureCanvas(sheet, opts).then(function (canvas) {
      return shareOrDownload(canvas, opts);
    }).catch(function (err) {
      console.error(err);
      toast('이미지를 만들지 못했습니다: ' + (err && err.message ? err.message : '알 수 없는 오류'));
    });
  }

  /* ============================================================
     시작
     ============================================================ */
  /* ---------------- Supabase 동기화 ---------------- */
  function syncStaff() {
    if (!window.HR_DB || !HR_DB.enabled) return Promise.resolve();
    return HR_DB.staffList().then(function (rows) {
      if (Array.isArray(rows) && rows.length) {
        S.staff = rows;
        save(STORE.staff, S.staff);
        renderTodo();
      }
    }).catch(function () { });
  }

  function syncFromDB(manual) {
    if (!window.HR_DB || !HR_DB.enabled) return Promise.resolve();
    syncQuickFromDB(false);
    return Promise.all([
      HR_DB.vehiclesList().catch(function () { return null; }),
      HR_DB.todosList().catch(function () { return null; }),
      HR_DB.staffList().catch(function () { return null; }),
      HR_DB.insuranceList().catch(function () { return null; })
    ]).then(function (res) {
      var vRows = res[0], tRows = res[1], sRows = res[2], iRows = res[3];
      if (Array.isArray(vRows) && vRows.length) {
        S.veh = {};
        vRows.forEach(function (r) { S.veh[r.id] = { code: r.status_code || '', memo: r.memo || '' }; });
        save(STORE.veh, S.veh);
        S.vehRows = vRows.map(function (r) {
          return { id: r.id, branch: r.branch || '', model: r.model || '', plate: r.plate || r.id || '', order: r.sort_order };
        });
        save(STORE.vehRows, S.vehRows);
        renderVehicles();
        if (S.tab === 'hwaseong') refreshClaimTools();
        else if (COMPANIES[S.tab]) renderQuick(S.tab);
      }
      if (Array.isArray(tRows)) {
        S.todos = tRows.map(function (t) {
          return { id: t.id, text: t.text, checks: t.checks || {}, created_by: t.created_by || '', at: (t.created_at || '').slice(0, 10) };
        });
        save(STORE.todo, S.todos);
        renderTodo();
      }
      if (Array.isArray(sRows) && sRows.length) {
        S.staff = sRows;
        save(STORE.staff, S.staff);
        renderTodo();
      }
      if (Array.isArray(iRows) && iRows.length) {
        S.rows = iRows.map(mapInsuranceRow);
        save(STORE.rows, S.rows);
        renderAll();
      }
      checkAccess();
      if (manual) toast('서버와 동기화했습니다');
    }).catch(function (err) { console.warn('동기화 실패', err); });
  }

  function showBlocked(name) {
    if ($('.block-overlay')) return;
    var div = document.createElement('div');
    div.className = 'block-overlay';
    div.innerHTML = '<div><h2>접근이 종료되었습니다</h2><p>' + esc(name || '') +
      ' 계정이 관리자에 의해 삭제되었습니다.<br />관리자에게 다시 초대를 요청해 주세요.</p></div>';
    document.body.appendChild(div);
  }

  function checkAccess() {
    var m = me();
    if (!m) return;
    if (!S.staff.some(function (s) { return s.id === m.id; })) showBlocked(m.name);
  }

  function pickMe() {
    if (!S.staff.length) { toast('관리자에서 직원을 먼저 추가해 주세요'); return; }
    var mod = openModal({
      title: '이 기기를 쓰는 직원을 선택하세요',
      className: 'center',
      bodyHTML: '<div class="share-hint">선택한 이름으로 To Do 체크와 차량 상태 변경이 기록됩니다.</div>' +
        '<div class="sign-picker" style="margin-top:10px">' + S.staff.map(function (s) {
          return '<button type="button" class="sign-pick" data-pick="' + esc(s.id) + '">' + esc(s.name) +
            '<span class="badge ins">' + esc(s.role) + '</span></button>';
        }).join('') + '</div>' +
        '<div style="margin-top:10px"><button type="button" class="btn sm" data-clear="1">선택 해제</button></div>'
    });
    mod.el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      if (b) {
        var st = S.staff.find(function (x) { return x.id === b.dataset.pick; });
        save('hr_me_v4', st);
        updateSessionChip();
        mod.close();
        toast(st.name + ' 님으로 설정했습니다');
        return;
      }
      if (e.target.closest('[data-clear]')) {
        localStorage.removeItem('hr_me_v4');
        updateSessionChip();
        mod.close();
      }
    });
  }

  function ensureMe() {
    var m = me();
    if (m) return Promise.resolve(m);
    if (!S.staff.length) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var mod = openModal({
        title: '이 기기를 쓰는 직원을 선택하세요',
        className: 'center',
        bodyHTML: '<div class="share-hint">선택한 이름으로 To Do 체크와 차량 상태 변경이 기록됩니다.</div>' +
          '<div class="sign-picker" style="margin-top:10px">' + S.staff.map(function (s) {
            return '<button type="button" class="sign-pick" data-pick="' + esc(s.id) + '">' + esc(s.name) + '<span class="badge ins">' + esc(s.role) + '</span></button>';
          }).join('') + '</div>'
      });
      mod.el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pick]');
        if (!b) return;
        var st = S.staff.find(function (x) { return x.id === b.dataset.pick; });
        save('hr_me_v4', st);
        updateSessionChip();
        mod.close();
        resolve(st);
      });
    });
  }

  function updateSessionChip() {
    var m = me();
    var chip = $('#sessionChip');
    if (!chip) return;
    chip.innerHTML = m ? '👤 <b>' + esc(m.name) + '</b>' : '👤 <b>직원 선택</b>';
    chip.style.display = '';
  }

  function handleInvite() {
    var params = new URLSearchParams(location.search);
    var code = params.get('invite');
    if (!code) return;
    var done = function (staff, msg) {
      if (staff) {
        save('hr_me_v4', staff);
        updateSessionChip();
        toast(msg || (staff.name + ' 님으로 입장했습니다'));
        try { history.replaceState(null, '', location.pathname + '#todo'); } catch (e) { }
        setTab('todo');
      }
    };
    if (window.HR_DB && HR_DB.enabled) {
      HR_DB.staffByInvite(code).then(function (s) {
        if (!s) { toast('초대 코드가 유효하지 않거나 만료되었습니다'); return; }
        done(s);
        syncStaff();
      }).catch(function () {
        var local = S.staff.find(function (x) { return x.invite_code === code; });
        if (local) done(local); else toast('초대 코드를 확인하지 못했습니다');
      });
    } else {
      var local = S.staff.find(function (x) { return x.invite_code === code; });
      if (local) done(local); else toast('초대 코드가 유효하지 않습니다');
    }
  }

  function initTabsAndActions() {
    $$('#tabsTop [data-tab], #tabsBottom [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });
    $$('#hwSubTabs button').forEach(function (b) {
      b.addEventListener('click', function () { setSubView(b.dataset.view); });
    });

    // 가로 스와이프 탭 전환 (차량현황 ↔ To Do ↔ 화성 ↔ 롯데 ↔ SK)
    (function initTabSwipe() {
      var TAB_ORDER = ['vehicles', 'todo', 'hwaseong', 'lotte', 'sk'];
      var sx = 0, sy = 0, lx = 0, ly = 0, st = 0, blocked = false, hTarget = null, startScrollL = 0;
      function findHScroll(el) {
        while (el && el !== document.body && el !== document.documentElement) {
          if (el.scrollWidth > el.clientWidth + 12) {
            var ov = getComputedStyle(el).overflowX;
            if (ov === 'auto' || ov === 'scroll') return el;
          }
          el = el.parentElement;
        }
        return null;
      }
      document.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) { blocked = true; return; }
        var t = e.target;
        if (t.closest('.modal-back, input, textarea, select, canvas, .topbar, .tabbar')) {
          blocked = true; return;
        }
        blocked = false;
        hTarget = findHScroll(t);
        startScrollL = hTarget ? hTarget.scrollLeft : 0;
        sx = lx = e.touches[0].clientX;
        sy = ly = e.touches[0].clientY;
        st = Date.now();
      }, { passive: true });
      document.addEventListener('touchmove', function (e) {
        if (blocked || !e.touches || e.touches.length !== 1) return;
        lx = e.touches[0].clientX;
        ly = e.touches[0].clientY;
      }, { passive: true });
      function finishSwipe(endX, endY) {
        if (blocked) return;
        blocked = true;
        var dx = endX - sx;
        var dy = endY - sy;
        if (Date.now() - st > 800) return;
        if (Math.abs(dx) < 36 || Math.abs(dx) <= Math.abs(dy)) return;
        if (hTarget && Math.abs(hTarget.scrollLeft - startScrollL) > 5) return;
        var cur = TAB_ORDER.indexOf(S.tab);
        if (cur < 0) return;
        var next = dx < 0 ? cur + 1 : cur - 1;
        if (next >= 0 && next < TAB_ORDER.length) setTab(TAB_ORDER[next]);
      }
      document.addEventListener('touchend', function (e) {
        if (!e.changedTouches || !e.changedTouches.length) return;
        finishSwipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }, { passive: true });
      document.addEventListener('touchcancel', function () {
        finishSwipe(lx, ly);
      }, { passive: true });
    })();

    // 화성 — AI 계약서 사진
    var camBtn = $('#btnAiCamera');
    var albBtn = $('#btnAiAlbum');
    var camInp = $('#aiCameraInput');
    var albInp = $('#aiAlbumInput');
    if (camBtn && camInp) camBtn.addEventListener('click', function () { camInp.click(); });
    if (albBtn && albInp) albBtn.addEventListener('click', function () { albInp.click(); });
    [camInp, albInp].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener('change', function () {
        var files = this.files;
        if (files && files.length) aiAddFiles(files);
        this.value = '';
      });
    });
    var runBtn = $('#btnAiRun');
    if (runBtn) runBtn.addEventListener('click', function () { aiRun(); });
    var againBtn = $('#btnAiAgain');
    if (againBtn) {
      againBtn.addEventListener('click', function () {
        var card = $('#aiResult');
        if (card) card.hidden = true;
        aiRun();
      });
    }
    var thumbs = $('#aiThumbs');
    if (thumbs) {
      thumbs.addEventListener('click', function (e) {
        var del = e.target.closest('[data-ai-del]');
        if (!del) return;
        S.ai.images.splice(Number(del.dataset.aiDel), 1);
        aiRenderThumbs();
        if (!S.ai.images.length) {
          aiSetStatus('', '');
          var card = $('#aiResult');
          if (card) card.hidden = true;
          aiFlowStep(1);
        }
      });
    }
    var toClaim = $('#btnAiToClaim');
    if (toClaim) toClaim.addEventListener('click', aiFieldsToClaim);
    var rateInp = $('#aiRate');
    if (rateInp) {
      rateInp.addEventListener('input', function () {
        var digits = String(this.value).replace(/[^0-9]/g, '');
        if (digits !== this.value) this.value = digits;
        aiRatePreview();
      });
    }
    var claimCar = $('#claimCarPicker');
    if (claimCar) {
      claimCar.addEventListener('change', function () {
        if (this.value === '__direct') {
          var plate = prompt('차량번호를 입력하세요 (예: 146하4139)', S.claim.cl_car_no || '');
          if (!plate) { this.value = S.claim.cl_car_no || ''; return; }
          var model = prompt('차종을 입력하세요 (예: 그랜저)', S.claim.cl_car_model || '') || '';
          S.claim.cl_car_model = model;
          S.claim.cl_car_no = String(plate).replace(/\s+/g, '');
          writeField(clSheet, 'cl_car_model', model);
          writeField(clSheet, 'cl_car_no', S.claim.cl_car_no);
          save(STORE.claim, S.claim);
          refreshClaimTools();
          return;
        }
        applyClaimVehicle(this.value);
      });
    }
    var claimPh = $('#claimPhone');
    if (claimPh) {
      claimPh.addEventListener('input', function () {
        var f = fmtPhone(this.value);
        if (f !== this.value) this.value = f;
        S.claim.cl_phone = this.value;
        save(STORE.claim, S.claim);
      });
    }
    $('#btnClaimImage').addEventListener('click', function () {
      var meta = claimMeta();
      captureAnd('image', clSheet, { filename: docName('보험청구서', meta.who), title: meta.text });
    });
    $('#btnClaimShare').addEventListener('click', function () {
      var meta = claimMeta();
      captureAnd('share', clSheet, { filename: docName('보험청구서', meta.who), title: meta.text, text: meta.text });
    });
    $('#btnClaimFax').addEventListener('click', function () {
      var meta = claimMeta();
      captureAnd('fax', clSheet, { fax: true, filename: docName('보험청구서_팩스', meta.who), title: '화성렌트카 팩스 전송', text: meta.text });
    });
    $('#btnClaimPrint').addEventListener('click', function () { doPrint(clSheet); });
    $('#btnClaimSave').addEventListener('click', saveClaimToList);
    $('#btnAdmin').addEventListener('click', openAdmin);
    var chip = $('#sessionChip');
    if (chip) chip.addEventListener('click', function () { pickMe(); });
  }

  function claimMeta() {
    var who = S.claim.cl_buyer_name || '';
    var amt = num(S.claim.cl_amount);
    return {
      who: who,
      text: '화성렌트카 차량 대여요금 보험청구서' + (who ? ' · ' + who : '') + (amt ? ' · ' + won(amt) + '원' : '')
    };
  }

  /* ---------------- 밝은 달력 팝업 ---------------- */
  function openDatePicker(input) {
    var cur = (input.value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var now = new Date();
    var y = cur ? parseInt(cur[1], 10) : now.getFullYear();
    var mIdx = cur ? (parseInt(cur[2], 10) - 1) : now.getMonth();
    var selStr = cur ? input.value : '';
    var todayStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());

    var modal = openModal({
      title: '날짜 선택',
      className: 'center dp-modal',
      bodyHTML:
        '<div class="dp-nav">' +
          '<button type="button" class="dp-nav-btn" data-dp="prev">‹</button>' +
          '<div class="dp-ym" id="dpYm"></div>' +
          '<button type="button" class="dp-nav-btn" data-dp="next">›</button>' +
        '</div>' +
        '<div class="dp-weekdays"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>' +
        '<div class="dp-grid" id="dpGrid"></div>',
      footerHTML:
        '<button type="button" class="btn sm" data-dp="today">오늘</button>' +
        '<button type="button" class="btn sm" data-dp="clear">지우기</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn sm" data-dp="close">닫기</button>'
    });

    function applyDate(val) {
      input.value = val;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      modal.close();
    }

    function draw() {
      $('#dpYm', modal.el).textContent = y + '년 ' + (mIdx + 1) + '월';
      var firstDow = new Date(y, mIdx, 1).getDay();
      var lastDay = new Date(y, mIdx + 1, 0).getDate();
      var html = '';
      for (var i = 0; i < firstDow; i++) html += '<div class="dp-empty"></div>';
      for (var d = 1; d <= lastDay; d++) {
        var ds = y + '-' + pad2(mIdx + 1) + '-' + pad2(d);
        var dow = (firstDow + d - 1) % 7;
        var cls = 'dp-day' + (dow === 0 ? ' sun' : (dow === 6 ? ' sat' : '')) +
          (ds === todayStr ? ' today' : '') + (ds === selStr ? ' sel' : '');
        html += '<button type="button" class="' + cls + '" data-ds="' + ds + '">' + d + '</button>';
      }
      $('#dpGrid', modal.el).innerHTML = html;
    }

    modal.el.addEventListener('click', function (e) {
      var dsBtn = e.target.closest('[data-ds]');
      if (dsBtn) { applyDate(dsBtn.dataset.ds); return; }
      var act = e.target.closest('[data-dp]');
      if (!act) return;
      var k = act.dataset.dp;
      if (k === 'prev') { mIdx--; if (mIdx < 0) { mIdx = 11; y--; } draw(); }
      else if (k === 'next') { mIdx++; if (mIdx > 11) { mIdx = 0; y++; } draw(); }
      else if (k === 'today') { applyDate(todayStr); }
      else if (k === 'clear') { applyDate(''); }
      else if (k === 'close') { modal.close(); }
    });
    draw();
  }

  /* ---------------- 모바일 큰 글씨 칸 입력 팝업 ---------------- */
  function guessFieldLabel(inp) {
    if (inp.getAttribute('aria-label')) return inp.getAttribute('aria-label');
    var td = inp.closest('td');
    if (td) {
      var prev = td.previousElementSibling;
      if (prev && (prev.tagName === 'TH' || prev.classList.contains('lbl') || prev.classList.contains('lbl2'))) {
        var txt = (prev.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) return txt;
      }
      var tr = td.closest('tr');
      if (tr && tr.previousElementSibling && tr.previousElementSibling.classList.contains('sk-lab')) {
        var idx = Array.prototype.indexOf.call(tr.children, td);
        var th = tr.previousElementSibling.children[idx];
        if (th) {
          var t2 = (th.textContent || '').replace(/\s+/g, ' ').trim();
          if (t2) return t2;
        }
      }
    }
    var line = inp.closest('.sk-line');
    if (line) {
      var b = line.querySelector('b');
      if (b) return (b.textContent || '').trim();
    }
    if (inp.placeholder) return inp.placeholder;
    return '내용 입력';
  }

  function formatSpecialField(inp, val) {
    var k = (inp && inp.dataset && inp.dataset.key) || '';
    if (k === 'r_rrn' || k === 'g_rrn') {
      var d = String(val || '').replace(/\D/g, '').slice(0, 13);
      return d.length > 6 ? (d.slice(0, 6) + '-' + d.slice(6)) : d;
    }
    if (k === 'r_phone' || k === 'g_phone' || k === 'd2_phone' || k === 'd3_phone' || k === 'ins_staff_tel') {
      var p = String(val || '').replace(/\D/g, '').slice(0, 11);
      if (p.length > 7) return p.slice(0, 3) + '-' + p.slice(3, 7) + '-' + p.slice(7);
      if (p.length > 3) return p.slice(0, 3) + '-' + p.slice(3);
      return p;
    }
    return val;
  }

  function openBigFieldEditor(inp) {
    var sheet = inp.closest('.sheet');
    var all = sheet ? $$('input.inp, input.inp-inline', sheet).filter(function (el) {
      return el.type !== 'date' && el.type !== 'time' && el.type !== 'checkbox' && !el.readOnly && el.offsetParent !== null;
    }) : [inp];
    var curIdx = all.indexOf(inp);
    if (curIdx < 0) curIdx = 0;

    var modal = openModal({
      title: guessFieldLabel(inp),
      className: 'center big-inp-modal',
      bodyHTML:
        '<div class="big-inp-wrap">' +
          '<input class="ui-input big-inp" id="bigFieldInput" autocomplete="off" />' +
        '</div>',
      footerHTML:
        '<button type="button" class="btn sm" data-bf="prev">‹ 이전</button>' +
        '<button type="button" class="btn sm" data-bf="next">다음 ›</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn primary" data-bf="done">완료</button>'
    });

    var box = $('#bigFieldInput', modal.el);
    var titleEl = $('.modal-head h3', modal.el);
    var prevBtn = $('[data-bf="prev"]', modal.el);
    var nextBtn = $('[data-bf="next"]', modal.el);

    function loadIdx(i) {
      curIdx = i;
      inp = all[curIdx];
      if (titleEl) titleEl.textContent = guessFieldLabel(inp);
      var k = (inp.dataset && inp.dataset.key) || '';
      box.type = (k === 'r_rrn' || k === 'g_rrn' || k.indexOf('phone') >= 0 || k.indexOf('tel') >= 0 || inp.type === 'tel') ? 'tel' : ((inp.type === 'number') ? 'number' : 'text');
      box.placeholder = inp.placeholder || '';
      box.value = inp.value || '';
      if (prevBtn) prevBtn.disabled = (curIdx <= 0);
      if (nextBtn) nextBtn.disabled = (curIdx >= all.length - 1);
      setTimeout(function () {
        box.focus();
        try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) {}
      }, 30);
    }

    function syncVal() {
      if (!inp) return;
      var formatted = formatSpecialField(inp, box.value);
      if (formatted !== box.value) box.value = formatted;
      inp.value = formatted;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }

    box.addEventListener('input', syncVal);
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        syncVal();
        if (curIdx < all.length - 1) loadIdx(curIdx + 1);
        else modal.close();
      }
    });
    if (prevBtn) prevBtn.addEventListener('click', function () { syncVal(); if (curIdx > 0) loadIdx(curIdx - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { syncVal(); if (curIdx < all.length - 1) loadIdx(curIdx + 1); });
    $('[data-bf="done"]', modal.el).addEventListener('click', function () { syncVal(); modal.close(); });

    loadIdx(curIdx);
  }

  /* ---------------- 빠른 시간 선택 팝업 ---------------- */
  function openTimePicker(input) {
    var cur = (input.value || '').match(/^(\d{2}):(\d{2})/);
    var now = new Date();
    var h24 = cur ? parseInt(cur[1], 10) : now.getHours();
    var min = cur ? parseInt(cur[2], 10) : 0;
    var ampm = h24 >= 12 ? 'PM' : 'AM';
    var h12 = h24 % 12; if (h12 === 0) h12 = 12;

    var modal = openModal({
      title: '시간 선택',
      className: 'center dp-modal',
      bodyHTML:
        '<div class="tp-ampm">' +
          '<button type="button" data-tp-ap="AM" class="' + (ampm === 'AM' ? 'on' : '') + '">오전</button>' +
          '<button type="button" data-tp-ap="PM" class="' + (ampm === 'PM' ? 'on' : '') + '">오후</button>' +
        '</div>' +
        '<div class="tp-inputs">' +
          '<input type="tel" inputmode="numeric" maxlength="2" class="ui-input tp-num" id="tpHour" value="' + pad2(h12) + '" />' +
          '<span class="tp-colon">:</span>' +
          '<input type="tel" inputmode="numeric" maxlength="2" class="ui-input tp-num" id="tpMin" value="' + pad2(min) + '" />' +
        '</div>' +
        '<div class="tp-lbl">시 선택</div>' +
        '<div class="tp-chips" id="tpHours">' +
          [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8].map(function (n) {
            return '<button type="button" data-tp-h="' + n + '">' + n + '</button>';
          }).join('') +
        '</div>' +
        '<div class="tp-lbl">분 선택</div>' +
        '<div class="tp-chips" id="tpMins">' +
          [0, 10, 20, 30, 40, 50].map(function (n) {
            return '<button type="button" data-tp-m="' + n + '">' + pad2(n) + '</button>';
          }).join('') +
        '</div>',
      footerHTML:
        '<button type="button" class="btn sm" data-tp="now">현재시간</button>' +
        '<button type="button" class="btn sm" data-tp="clear">지우기</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn sm" data-tp="close">취소</button>' +
        '<button type="button" class="btn primary" data-tp="apply">적용</button>'
    });

    var hEl = $('#tpHour', modal.el);
    var mEl = $('#tpMin', modal.el);

    function syncChips() {
      var hv = parseInt(hEl.value, 10);
      var mv = parseInt(mEl.value, 10);
      $$('[data-tp-ap]', modal.el).forEach(function (b) { b.classList.toggle('on', b.dataset.tpAp === ampm); });
      $$('[data-tp-h]', modal.el).forEach(function (b) { b.classList.toggle('on', Number(b.dataset.tpH) === hv); });
      $$('[data-tp-m]', modal.el).forEach(function (b) { b.classList.toggle('on', Number(b.dataset.tpM) === mv); });
    }

    function applyTime(val) {
      input.value = val;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      modal.close();
    }

    modal.el.addEventListener('click', function (e) {
      var ap = e.target.closest('[data-tp-ap]');
      if (ap) { ampm = ap.dataset.tpAp; syncChips(); return; }
      var hb = e.target.closest('[data-tp-h]');
      if (hb) { hEl.value = pad2(Number(hb.dataset.tpH)); syncChips(); return; }
      var mb = e.target.closest('[data-tp-m]');
      if (mb) { mEl.value = pad2(Number(mb.dataset.tpM)); syncChips(); return; }
      var act = e.target.closest('[data-tp]');
      if (!act) return;
      var k = act.dataset.tp;
      if (k === 'clear') applyTime('');
      else if (k === 'close') modal.close();
      else if (k === 'now') {
        var d = new Date();
        applyTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      } else if (k === 'apply') {
        var hh = parseInt(hEl.value, 10);
        var mm = parseInt(mEl.value, 10);
        if (isNaN(hh) || hh < 1 || hh > 23) { toast('시간을 1~12 사이로 입력해 주세요'); return; }
        if (isNaN(mm) || mm < 0 || mm > 59) { toast('분을 0~59 사이로 입력해 주세요'); return; }
        var outH = hh;
        if (hh <= 12) {
          outH = (ampm === 'AM') ? (hh === 12 ? 0 : hh) : (hh === 12 ? 12 : hh + 12);
        }
        applyTime(pad2(outH) + ':' + pad2(mm));
      }
    });
    hEl.addEventListener('input', syncChips);
    mEl.addEventListener('input', syncChips);
    syncChips();
  }

  function boot() {
    document.addEventListener('click', function (e) {
      var dateInp = e.target.closest('input[type="date"]');
      if (dateInp) {
        e.preventDefault();
        dateInp.blur();
        openDatePicker(dateInp);
        return;
      }
      var timeInp = e.target.closest('input[type="time"]');
      if (timeInp) {
        e.preventDefault();
        timeInp.blur();
        openTimePicker(timeInp);
        return;
      }
      if (window.innerWidth <= 820) {
        var sheetInp = e.target.closest('.sheet input.inp, .sheet input.inp-inline');
        if (sheetInp && sheetInp.type !== 'time' && sheetInp.type !== 'checkbox' && !sheetInp.readOnly) {
          e.preventDefault();
          sheetInp.blur();
          openBigFieldEditor(sheetInp);
        }
      }
    });
    var dl = $('#locList');
    if (dl && D.locations) {
      dl.innerHTML = D.locations.map(function (l) { return '<option value="' + esc(l) + '"></option>'; }).join('');
    }
    $('#todayLabel').textContent = (function () {
      var d = new Date();
      var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
      return d.getFullYear() + '. ' + pad2(d.getMonth() + 1) + '. ' + pad2(d.getDate()) + ' (' + w + ')';
    })();
    S.vehRows = load(STORE.vehRows, []) || [];
    initClaim();
    initList();
    initVehicles();
    initTodo();
    initTabsAndActions();
    loadQuickLocal();
    renderQuick('lotte');
    renderQuick('sk');
    aiRenderThumbs();
    aiProbe();
    aiFlowStep(1);
    syncQuickFromDB(false);
    updateSessionChip();
    handleInvite();
    syncFromDB();
    setInterval(function () {
      if (document.hidden) return;
      syncFromDB();
    }, (window.HR_CONFIG && HR_CONFIG.REFRESH_MS) || 20000);

    var h = (location.hash || '').replace('#', '');
    var parts = h.split('/');
    if (['hwaseong', 'lotte', 'sk', 'vehicles', 'todo'].indexOf(parts[0]) >= 0) {
      setTab(parts[0], false);
      if (parts[0] === 'hwaseong' && ['ai', 'claim', 'list'].indexOf(parts[1]) >= 0) setSubView(parts[1]);
    } else {
      setTab('vehicles', false);
    }
    fitSheets();
    window.addEventListener('resize', fitSheets);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
