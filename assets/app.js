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
    contract: 'hr_contract_hw4',
    lotte: 'hr_contract_lotte4',
    sk: 'hr_contract_sk4',
    claim: 'hr_claim_v4',
    rows: 'hr_rows_v4',
    sigs: 'hr_sigs_v4',
    marksHw: 'hr_marks_hw4',
    marksLotte: 'hr_marks_lotte4',
    marksSk: 'hr_marks_sk4',
    veh: 'hr_vehicles_v4',
    todo: 'hr_todo_v4',
    staff: 'hr_staff_v4'
  };

  var S = {
    contract: {}, lotte: {}, sk: {},
    claim: {}, rows: [], sigs: {}, marks: [],
    filters: { q: '', month: '', insurer: '', unpaid: false },
    claimSourceNo: null,
    tab: 'vehicles', company: 'hwaseong', subview: 'contract',
    periodEdited: false, daysEdited: false,
    veh: {}, vehFilter: { q: '', g: '', st: '' },
    todos: [], staff: []
  };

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
    hwaseong: {
      label: '화성 본사', short: '화성', panel: 'panel-hwaseong',
      sheetSel: '#contractSheet', stateKey: 'contract', store: STORE.contract,
      marksStore: STORE.marksHw, sigKey: 'hw', groups: ['화성'],
      picker: '#vehiclePicker', fuelChip: '#fuelChip'
    },
    lotte: {
      label: '롯데렌터카', short: '롯데', panel: 'panel-lotte',
      sheetSel: '#lotteSheet', stateKey: 'lotte', store: STORE.lotte,
      marksStore: STORE.marksLotte, sigKey: 'lt', groups: ['롯데'],
      picker: '#vehiclePickerLotte', fuelChip: '#fuelChipLotte'
    },
    sk: {
      label: 'SK렌터카', short: 'SK', panel: 'panel-sk',
      sheetSel: '#skSheet', stateKey: 'sk', store: STORE.sk,
      marksStore: STORE.marksSk, sigKey: 'sk', groups: ['SK'],
      picker: '#vehiclePickerSk', fuelChip: '#fuelChipSk'
    }
  };
  var SIG_LABELS = {
    renter: '임차인(고객) 서명', state: '차량상태·유류량 확인', guarantor: '연대보증인 서명',
    driver2: '제2운전자(공동임차인)', driver3: '제3운전자', return: '반납 서명',
    cdw1: 'CDW 확인 · 완전자차', cdw2: 'CDW 확인 · 일반자차', cdw3: 'CDW 확인 · 미가입'
  };
  var SIG_DEFAULT = ['renter', 'state'];

  function conf(key) { return COMPANIES[key || S.company]; }
  function sheetOf(key) { return $(conf(key).sheetSel); }
  function stateOf(key) { return S[conf(key).stateKey]; }
  function sigId(key, role) { return conf(key).sigKey + ':' + role; }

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
      refreshCompanyUI();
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
     계약서 (화성 / 롯데 / SK)
     ============================================================ */
  function buildPicker(key) {
    var c = conf(key);
    var sel = $(c.picker);
    if (!sel) return;
    var groups = {};
    D.vehicles.forEach(function (v, i) {
      if (c.groups.indexOf(v.g) < 0) return;
      (groups[v.g] = groups[v.g] || []).push({ v: v, i: i });
    });
    sel.innerHTML = '<option value="">차량을 선택하세요</option>';
    Object.keys(groups).forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g + ' (' + groups[g].length + '대)';
      groups[g].forEach(function (it) {
        var o = document.createElement('option');
        o.value = String(it.i);
        o.textContent = it.v.model + ' · ' + it.v.plate + (it.v.note ? ' · ' + it.v.note : '');
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    var direct = document.createElement('option');
    direct.value = 'direct';
    direct.textContent = '✎ 직접 입력 (목록에 없는 차량)';
    sel.appendChild(direct);

    var st = stateOf(key);
    var idx = D.vehicles.findIndex(function (v) { return v.plate === st.car_no && c.groups.indexOf(v.g) >= 0; });
    sel.value = idx >= 0 ? String(idx) : (st.car_no ? 'direct' : '');
  }

  function fuelKeyOf(code) {
    if (code === 'G' || code === 'HY') return 'fuel_g';
    if (code === 'D') return 'fuel_d';
    if (code === 'E') return 'fuel_e';
    if (code === 'L') return 'fuel_l';
    return '';
  }
  function fuelLabelOf(key) {
    var sheet = sheetOf(key);
    if (key === 'hwaseong') {
      var map = { fuel_g: '휘발유(G)', fuel_d: '경유(D)', fuel_e: '전기(E)', fuel_l: 'LPG(L)' };
      var on = [];
      Object.keys(map).forEach(function (k) {
        var el = $('[data-key="' + k + '"]', sheet);
        if (el && el.checked) on.push(map[k]);
      });
      return on.length ? on.join(' · ') : '—';
    }
    var f = $('[data-key="fuel"]', sheet);
    return (f && f.value) ? f.value : '—';
  }
  function syncFuelChip(key) {
    key = key || S.company;
    var el = $(conf(key).fuelChip);
    if (el) el.textContent = '유종 ' + fuelLabelOf(key);
  }

  function applyVehicle(key, idx) {
    var v = D.vehicles[idx];
    if (!v) return;
    var sheet = sheetOf(key), st = stateOf(key);
    var model = v.model.replace(' 하이브리드', '');
    st.car_model = model;
    st.car_no = v.plate;
    writeField(sheet, 'car_model', model);
    writeField(sheet, 'car_no', v.plate);
    if (key === 'hwaseong') {
      ['fuel_g', 'fuel_d', 'fuel_e', 'fuel_l'].forEach(function (k) {
        var el = $('[data-key="' + k + '"]', sheet);
        if (el) el.checked = false;
        st[k] = false;
      });
      var fk = fuelKeyOf(v.fuel);
      if (fk) {
        var fel = $('[data-key="' + fk + '"]', sheet);
        if (fel) fel.checked = true;
        st[fk] = true;
      }
      contractToClaim(true);
    } else {
      var label = v.fuel ? (D.fuelLabels[v.fuel] || '') : '';
      st.fuel = label;
      writeField(sheet, 'fuel', label);
    }
    save(conf(key).store, st);
    syncFuelChip(key);
    toast(v.model + ' ' + v.plate + ' 선택');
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
  function syncPeriod(key) {
    key = key || S.company;
    var sheet = sheetOf(key);
    var p = diffParts(
      ($('[data-key="out_date"]', sheet) || {}).value, ($('[data-key="out_time"]', sheet) || {}).value,
      ($('[data-key="in_date"]', sheet) || {}).value, ($('[data-key="in_time"]', sheet) || {}).value
    );
    if (p && !S.periodEdited) {
      var txt = periodText(p);
      writeField(sheet, 'total_period', txt);
      stateOf(key).total_period = txt;
    }
  }

  function mirrorRenter(k) {
    if (S.company !== 'hwaseong') return;
    var pairs = { r_name: 's_name', r_rrn: 's_rrn', r_addr: 's_addr' };
    if (pairs[k]) {
      writeField(sheetOf('hwaseong'), pairs[k], S.contract[k] || '');
      S.contract[pairs[k]] = S.contract[k] || '';
    }
  }

  function onContractChange(k) {
    var key = S.company;
    if (k === 'total_period') S.periodEdited = true;
    if (k.indexOf('r_') === 0) mirrorRenter(k);
    if (k.indexOf('fuel_') === 0 || k === 'fuel') syncFuelChip(key);
    if (['out_date', 'out_time', 'in_date', 'in_time'].indexOf(k) >= 0) {
      S.periodEdited = false;
      syncPeriod(key);
      save(conf(key).store, stateOf(key));
    }
    if (k === 'car_model' || k === 'car_no') {
      var sel = $(conf(key).picker);
      var plate = stateOf(key).car_no;
      var match = D.vehicles.findIndex(function (v) { return v.plate === plate && conf(key).groups.indexOf(v.g) >= 0; });
      if (sel) sel.value = match >= 0 ? String(match) : (plate ? 'direct' : '');
    }
    if (key === 'hwaseong') contractToClaim(true);
  }

  function renderSigs(key) {
    key = key || S.company;
    var sheet = sheetOf(key);
    if (!sheet) return;
    $$('.sig-slot[data-sig]', sheet).forEach(function (slot) {
      var img = $('.sig-img', slot);
      if (!img) return;
      var data = S.sigs[sigId(key, slot.dataset.sig)];
      if (data) { img.src = data; slot.classList.add('has-sig'); }
      else { img.removeAttribute('src'); slot.classList.remove('has-sig'); }
    });
  }

  function renderMarks(key) {
    key = key || S.company;
    var sheet = sheetOf(key);
    if (!sheet) return;
    var holder = $('.lt-marks, #carMarks, .sk-marks', sheet);
    if (!holder) return;
    holder.innerHTML = '';
    S.marks.forEach(function (m) {
      var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('stroke', '#dc2626');
      g.setAttribute('stroke-width', '2');
      g.setAttribute('stroke-linecap', 'round');
      [[-4, -4, 4, 4], [4, -4, -4, 4]].forEach(function (c) {
        var l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l.setAttribute('x1', m.x + c[0]); l.setAttribute('y1', m.y + c[1]);
        l.setAttribute('x2', m.x + c[2]); l.setAttribute('y2', m.y + c[3]);
        g.appendChild(l);
      });
      holder.appendChild(g);
    });
  }

  function bindSheet(key) {
    var c = conf(key);
    var sheet = sheetOf(key);
    bindScope(sheet, S[c.stateKey], c.store, onContractChange);

    $$('.sig-slot', sheet).forEach(function (slot) {
      var open = function () { openSignaturePad(key, [slot.dataset.sig]); };
      slot.addEventListener('click', open);
      slot.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });

    var svg = $('svg.car-svg, .sk-top-svg', sheet);
    if (svg) {
      svg.addEventListener('click', function (e) {
        var rect = this.getBoundingClientRect();
        var vb = this.viewBox && this.viewBox.baseVal;
        if (!rect.width || !vb || !vb.width) return;
        var x = Math.round(((e.clientX - rect.left) / rect.width) * vb.width);
        var y = Math.round(((e.clientY - rect.top) / rect.height) * vb.height);
        var hit = S.marks.findIndex(function (m) { return Math.abs(m.x - x) < 8 && Math.abs(m.y - y) < 8; });
        if (hit >= 0) S.marks.splice(hit, 1);
        else S.marks.push({ x: x, y: y });
        save(c.marksStore, S.marks);
        renderMarks(key);
      });
    }
  }

  function refreshCompanyUI() {
    var key = S.company;
    S.marks = load(conf(key).marksStore, []) || [];
    buildPicker(key);
    renderSigs(key);
    renderMarks(key);
    syncFuelChip(key);
    syncPeriod(key);
  }

  function resetContract(key) {
    var c = conf(key);
    if (!confirm(c.label + ' 계약서 입력값과 서명을 모두 지우고 새로 작성할까요?')) return;
    S[c.stateKey] = {};
    if (c.stateKey === 'contract') { S.contract.c_date = todayISO(); S.contract.s_date = todayISO(); }
    if (c.stateKey === 'lotte') S.lotte.agent = '화성렌트카';
    S.periodEdited = false;
    $$('[data-key]', sheetOf(key)).forEach(function (el) {
      if (el.type === 'checkbox') el.checked = false;
      else el.value = '';
    });
    if (c.stateKey === 'contract') {
      writeField(sheetOf(key), 'c_date', S.contract.c_date);
      writeField(sheetOf(key), 's_date', S.contract.s_date);
    }
    if (c.stateKey === 'lotte') writeField(sheetOf(key), 'agent', S.lotte.agent);
    S.marks = [];
    Object.keys(S.sigs).forEach(function (k) { if (k.indexOf(c.sigKey + ':') === 0) delete S.sigs[k]; });
    save(c.store, S[c.stateKey]);
    save(c.marksStore, S.marks);
    save(STORE.sigs, S.sigs);
    var sel = $(c.picker);
    if (sel) sel.value = '';
    renderMarks(key); renderSigs(key); syncFuelChip(key);
    toast(c.label + ' 새 계약서를 시작합니다');
  }

  function initContract() {
    S.contract = load(STORE.contract, {});
    S.lotte = load(STORE.lotte, {});
    S.sk = load(STORE.sk, {});
    S.sigs = load(STORE.sigs, {});
    S.marks = load(STORE.marksHw, []) || [];

    Object.keys(COMPANIES).forEach(bindSheet);

    if (!S.contract.c_date) { S.contract.c_date = todayISO(); writeField(sheetOf('hwaseong'), 'c_date', S.contract.c_date); }
    if (!S.contract.s_date) { S.contract.s_date = todayISO(); writeField(sheetOf('hwaseong'), 's_date', S.contract.s_date); }
    if (!S.lotte.agent) { S.lotte.agent = '화성렌트카'; writeField(sheetOf('lotte'), 'agent', S.lotte.agent); }
    if (!S.lotte.out_place) {
      S.lotte.out_place = '향남'; S.lotte.in_place = '향남';
      writeField(sheetOf('lotte'), 'out_place', '향남');
      writeField(sheetOf('lotte'), 'in_place', '향남');
    }
    if (!S.sk.out_place) { S.sk.out_place = '향남'; writeField(sheetOf('sk'), 'out_place', '향남'); }
    save(STORE.contract, S.contract);
    save(STORE.lotte, S.lotte);
    save(STORE.sk, S.sk);

    Object.keys(COMPANIES).forEach(function (k) {
      var sel = $(conf(k).picker);
      if (!sel) return;
      sel.addEventListener('change', function () {
        if (!this.value || this.value === 'direct') return;
        applyVehicle(k, Number(this.value));
      });
    });

    refreshCompanyUI();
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

    $('#btnClaimReset').addEventListener('click', function () {
      if (!confirm('보험청구서 입력값을 모두 지우고 새로 작성할까요?')) return;
      S.claim = { cl_invoice_date: todayISO(), cl_pct: '70', cl_item: '렌트카 사용료' };
      S.daysEdited = false;
      $$('[data-key]', clSheet).forEach(function (el) {
        if (el.type === 'checkbox') el.checked = false;
        else el.value = '';
      });
      writeField(clSheet, 'cl_invoice_date', S.claim.cl_invoice_date);
      writeField(clSheet, 'cl_pct', '70');
      writeField(clSheet, 'cl_item', '렌트카 사용료');
      save(STORE.claim, S.claim);
      S.claimSourceNo = null;
      calcClaim();
      toast('보험청구서를 새로 작성합니다');
    });
  }

  /* ---------------- 연동 ---------------- */
  function contractToClaim(silent) {
    readScope(sheetOf('hwaseong'), S.contract);
    var c = S.contract;
    var map = {
      cl_ins: c.ins_company || '', cl_staff: c.ins_staff || '', cl_acc_no: c.acc_no || '',
      cl_acc_date: c.out_date || '', cl_acc_time: c.out_time || '',
      cl_from_date: c.out_date || '', cl_from_time: c.out_time || '',
      cl_to_date: c.in_date || '', cl_to_time: c.in_time || '',
      cl_damage_model: c.acc_car_model || '', cl_damage_no: c.acc_car_no || '',
      cl_garage: c.garage || '', cl_car_model: c.car_model || '', cl_car_no: c.car_no || '',
      cl_rate_label: c.car_model || '', cl_buyer_name: c.r_name || '', cl_buyer_no: c.r_rrn || '',
      cl_buyer_rrn: c.r_rrn || '', cl_buyer_addr: c.r_addr || '',
      cl_buyer_rep: c.acc_car_model || '', cl_buyer_note: last4(c.acc_car_no)
    };
    Object.keys(map).forEach(function (k) {
      S.claim[k] = map[k];
      writeField(clSheet, k, map[k]);
    });
    save(STORE.claim, S.claim);
    S.daysEdited = false;
    syncClaimPeriod();
    calcClaim();
    if (!silent) {
      setTab('hwaseong');
      setSubView('claim');
      toast('계약서 내용을 보험청구서로 불러왔습니다');
    }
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
    if (S.contract.r_phone && S.contract.r_name && S.contract.r_name === row.renter) row.phone = S.contract.r_phone;
    return row;
  }

  function saveClaimToList() {
    var row = claimToRow();
    if (!row.renter && !row.carNo && !row.claimNo) {
      toast('임차인·차량번호·접수번호 중 하나는 입력해야 저장할 수 있습니다');
      return;
    }
    if (S.claimSourceNo != null) {
      var idx = S.rows.findIndex(function (r) { return String(r.no) === String(S.claimSourceNo); });
      if (idx >= 0) {
        var old = S.rows[idx];
        row.no = old.no;
        row.paidAmt = old.paidAmt;
        row.ref = row.ref || old.ref;
        row.note = row.note || old.note;
        S.rows[idx] = row;
        save(STORE.rows, S.rows);
        renderAll();
        toast(old.no + '번 항목을 수정했습니다');
        return;
      }
    }
    var maxNo = S.rows.reduce(function (m, r) { return Math.max(m, Number(r.no) || 0); }, 0);
    row.no = String(maxNo + 1);
    S.rows.push(row);
    S.claimSourceNo = row.no;
    save(STORE.rows, S.rows);
    renderAll();
    toast('보험보증 리스트 ' + row.no + '번으로 저장했습니다');
    if (window.HR_DB && HR_DB.enabled) {
      HR_DB.insuranceAdd(dbInsurancePayload(row)).then(function (saved) {
        if (saved && saved.id) {
          var i = S.rows.findIndex(function (x) { return x === row; });
          if (i >= 0) S.rows[i]._dbId = saved.id;
          save(STORE.rows, S.rows);
        }
      }).catch(function (err) {
        console.warn('보험보증 리스트 서버 저장 실패', err);
        toast('서버 저장 실패 — 이 기기에만 저장했습니다');
      });
    }
  }

  function rowToClaim(row) {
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
    save(STORE.claim, S.claim);
    S.daysEdited = false;
    syncClaimPeriod();
    if (num(row.claimAmt)) {
      S.claim.cl_amount = num(row.claimAmt);
      writeField(clSheet, 'cl_amount', num(row.claimAmt));
    } else {
      calcClaim();
    }
    S.claimSourceNo = row.no;
  }

  function rowToContract(row) {
    var map = {
      r_name: row.renter || '', r_phone: row.phone || '',
      car_model: row.rentalCar || '', car_no: row.carNo || '',
      out_date: row.date || '', out_time: row.outTime || '',
      in_date: row.inDate || '', in_time: row.inTime || '',
      acc_no: row.claimNo || '', acc_car_no: row.damageNo || '', acc_car_model: row.damageCar || '',
      ins_company: row.insurer || '', ins_staff: row.insStaff || '', garage: row.garage || ''
    };
    Object.keys(map).forEach(function (k) {
      S.contract[k] = map[k];
      writeField(sheetOf('hwaseong'), k, map[k]);
    });
    mirrorRenter('r_name'); mirrorRenter('r_rrn'); mirrorRenter('r_addr');
    S.periodEdited = false;
    syncPeriod('hwaseong');
    save(STORE.contract, S.contract);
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
      return '<tr data-no="' + esc(r.no) + '">' + COLS.map(function (c) {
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
      return '<div class="row-card" data-no="' + esc(r.no) + '">'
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
        '<button type="button" class="btn primary" data-act="toContract">📄 계약서로 불러오기</button>' +
        '<button type="button" class="btn accent" data-act="toClaim">🧾 청구서로 불러오기</button>' +
        '<button type="button" class="btn" data-act="edit">✏️ 수정</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn danger" data-act="del">삭제</button>'
    });
    $('[data-act="toContract"]', m.el).addEventListener('click', function () {
      rowToContract(r); m.close(); setTab('hwaseong'); setSubView('contract'); toast('계약서로 불러왔습니다');
    });
    $('[data-act="toClaim"]', m.el).addEventListener('click', function () {
      rowToClaim(r); m.close(); setTab('hwaseong'); setSubView('claim'); toast('청구서로 불러왔습니다');
    });
    $('[data-act="edit"]', m.el).addEventListener('click', function () { m.close(); openRowEditor(r); });
    $('[data-act="del"]', m.el).addEventListener('click', function () {
      if (!confirm(r.no + '번 항목을 삭제할까요?')) return;
      S.rows = S.rows.filter(function (x) { return String(x.no) !== String(r.no); });
      save(STORE.rows, S.rows);
      m.close(); renderAll();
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
        var i = S.rows.findIndex(function (r) { return String(r.no) === String(row.no); });
        if (i >= 0) S.rows[i] = out;
      }
      save(STORE.rows, S.rows);
      m.close(); renderAll();
      toast(isNew ? '추가했습니다' : '수정했습니다');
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

  function sigRoles(key) {
    var sheet = sheetOf(key);
    var out = [];
    $$('.sig-slot[data-sig]', sheet).forEach(function (s) {
      if (out.indexOf(s.dataset.sig) < 0) out.push(s.dataset.sig);
    });
    return out;
  }

  function openSignaturePad(key, initial, onDone) {
    key = key || S.company;
    var roles = sigRoles(key);
    if (!roles.length) return;
    var targets = (initial && initial.length) ? initial.slice() : SIG_DEFAULT.filter(function (r) { return roles.indexOf(r) >= 0; });
    if (!targets.length) targets = [roles[0]];

    var m = openModal({
      title: '고객 서명 · ' + conf(key).label,
      className: 'center sig-modal',
      bodyHTML:
        '<div class="sig-canvas-wrap"><canvas id="sigCanvas"></canvas></div>' +
        '<div class="sig-targets"><span class="t-title">적용할 서명란</span>' +
        roles.map(function (r) {
          var on = targets.indexOf(r) >= 0;
          return '<label class="sig-target' + (on ? ' on' : '') + '" data-target="' + r + '">' +
            '<input type="checkbox" value="' + r + '"' + (on ? ' checked' : '') + ' /> ' + esc(SIG_LABELS[r] || r) + '</label>';
        }).join('') +
        '<button type="button" class="btn sm ghost" data-act="all">모두 선택</button>' +
        '</div>' +
        '<div class="sig-note">손가락이나 펜으로 크게 서명한 뒤 <b>적용하기</b>를 누르면 체크한 서명란에 한 번에 들어갑니다.</div>',
      footerHTML:
        '<button type="button" class="btn" data-act="clear">↺ 다시 쓰기</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn" data-act="cancel">취소</button>' +
        '<button type="button" class="btn primary" data-act="apply">적용하기</button>'
    });

    $$('.sig-target', m.el).forEach(function (lab) {
      var cb = $('input', lab);
      cb.addEventListener('change', function () { lab.classList.toggle('on', cb.checked); });
    });

    var canvas = $('#sigCanvas', m.el);
    var wrap = $('.sig-canvas-wrap', m.el);
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var drawing = false, dirty = false;

    function sizeCanvas() {
      var w = wrap.clientWidth || 700;
      var h = canvas.clientHeight || 340;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111';
      dirty = false;
    }
    sizeCanvas();

    function pos(e) {
      var r = canvas.getBoundingClientRect();
      var src = e.touches ? e.touches[0] : e;
      return { x: src.clientX - r.left, y: src.clientY - r.top };
    }
    function start(e) { e.preventDefault(); drawing = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
    function move(e) {
      if (!drawing) return;
      e.preventDefault();
      var p = pos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      dirty = true;
    }
    function end(e) { if (!drawing) return; drawing = false; if (e) e.preventDefault(); }

    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end, { passive: false });

    $('[data-act="clear"]', m.el).addEventListener('click', sizeCanvas);
    $('[data-act="cancel"]', m.el).addEventListener('click', function () { window.removeEventListener('pointerup', end); m.close(); });
    $('[data-act="all"]', m.el).addEventListener('click', function () {
      $$('.sig-target', m.el).forEach(function (lab) {
        $('input', lab).checked = true;
        lab.classList.add('on');
      });
    });
    $('[data-act="apply"]', m.el).addEventListener('click', function () {
      if (!dirty) { toast('서명이 비어 있습니다. 서명란에 서명해 주세요'); return; }
      var data = trimSignature(canvas);
      var picked = $$('.sig-target input', m.el).filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
      if (!picked.length) { toast('적용할 서명란을 선택해 주세요'); return; }
      picked.forEach(function (r) { S.sigs[sigId(key, r)] = data; });
      save(STORE.sigs, S.sigs);
      window.removeEventListener('pointerup', end);
      m.close();
      if (S.tab !== key) setTab(key);
      renderSigs(key);
      toast(picked.length + '곳에 서명을 적용했습니다');
      if (typeof onDone === 'function') onDone();
    });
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

  function contractMeta(key) {
    var st = stateOf(key);
    var who = st.r_name || '';
    var car = [st.car_model, st.car_no].filter(Boolean).join(' ');
    var titles = { hwaseong: '임대계약서', lotte: '롯데렌터카 임대차계약서', sk: 'SK렌터카 임대차계약서' };
    var title = titles[key] || '임대계약서';
    return {
      who: who, title: title,
      text: '화성렌트카 ' + title + (who ? ' · ' + who : '') + (car ? ' · ' + car : '')
    };
  }

  function doDocAction(kind, key) {
    key = key || S.company;
    var sheet = sheetOf(key);
    if (!sheet) return;
    if (kind === 'print') { doPrint(sheet); return; }
    if (kind === 'sign') { openSignaturePad(key); return; }
    var meta = contractMeta(key);
    var termsUrl = 'assets/terms-' + key + '.jpg';
    if (kind === 'image') {
      captureAnd('image', sheet, { filename: docName(meta.title, meta.who), title: meta.text, termsUrl: termsUrl });
    } else if (kind === 'share') {
      var st = stateOf(key);
      var phone = String(st.r_phone || '').replace(/\D/g, '');
      var shareOpts = { filename: docName(meta.title, meta.who), title: meta.text, text: meta.text, termsUrl: termsUrl };
      var m = openModal({
        title: '고객에게 전송하기',
        className: 'center',
        bodyHTML:
          '<div class="share-hint" style="margin-bottom:12px">' +
            (phone ? ('입력된 고객 번호 <b>' + esc(st.r_phone) + '</b>로 문자를 열거나, 카톡으로 바로 공유할 수 있어요.') : '카톡으로 바로 공유하거나, 이미지를 저장한 뒤 문자 앱을 열 수 있어요.') +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px">' +
            '<button type="button" class="btn primary" data-sh="sms">📱 이미지 2장 저장 후 문자 보내기' + (phone ? (' (' + esc(st.r_phone) + ')') : '') + '</button>' +
            '<button type="button" class="btn" data-sh="native">💬 카톡 · 기타 앱으로 바로 공유</button>' +
          '</div>',
        footerHTML: '<span class="spacer"></span><button type="button" class="btn sm" data-sh="close">닫기</button>'
      });
      $('[data-sh="close"]', m.el).addEventListener('click', m.close);
      $('[data-sh="native"]', m.el).addEventListener('click', function () {
        m.close();
        captureAnd('share', sheet, shareOpts);
      });
      $('[data-sh="sms"]', m.el).addEventListener('click', function () {
        m.close();
        captureAnd('image', sheet, shareOpts).then(function () {
          location.href = 'sms:' + phone;
        });
      });
    } else if (kind === 'fax') {
      captureAnd('fax', sheet, { fax: true, filename: docName(meta.title + '_팩스', meta.who), title: '화성렌트카 팩스 전송', text: meta.text });
    }
  }

  function doPrint(sheet) {
    sheet.classList.add('capture');
    var cleanup = function () { sheet.classList.remove('capture'); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    setTimeout(function () {
      window.print();
      setTimeout(cleanup, 1800);
    }, 60);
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
    return Promise.all([
      HR_DB.vehiclesList().catch(function () { return null; }),
      HR_DB.todosList().catch(function () { return null; }),
      HR_DB.staffList().catch(function () { return null; }),
      HR_DB.insuranceList('2026-12').catch(function () { return null; })
    ]).then(function (res) {
      var vRows = res[0], tRows = res[1], sRows = res[2], iRows = res[3];
      if (Array.isArray(vRows) && vRows.length) {
        S.veh = {};
        vRows.forEach(function (r) { S.veh[r.id] = { code: r.status_code || '', memo: r.memo || '' }; });
        save(STORE.veh, S.veh);
        renderVehicles();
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
        if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
        if (hTarget) {
          // 내부 가로 스크롤이 실제로 움직였으면 탭 전환 안 함
          if (Math.abs(hTarget.scrollLeft - startScrollL) > 8) return;
          var maxL = hTarget.scrollWidth - hTarget.clientWidth;
          if (dx < 0 && hTarget.scrollLeft < maxL - 6) return;
          if (dx > 0 && hTarget.scrollLeft > 6) return;
        }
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

    document.addEventListener('click', function (e) {
      var doc = e.target.closest('[data-doc]');
      if (doc) { doDocAction(doc.dataset.doc, doc.dataset.company); return; }
      var rst = e.target.closest('[data-reset]');
      if (rst) { resetContract(rst.dataset.reset); return; }
    });

    var toClaimBtn = $('#btnContractToClaim');
    if (toClaimBtn) {
      toClaimBtn.addEventListener('click', function () {
        if (!S.contract.r_name && !S.contract.car_no) { toast('먼저 계약서에 임차인과 차량을 입력해 주세요'); return; }
        contractToClaim(false);
      });
    }
    var pullBtn = $('#btnClaimFromContract');
    if (pullBtn) {
      pullBtn.addEventListener('click', function () {
        if (!S.contract.r_name && !S.contract.car_no) { toast('계약서에 입력된 내용이 없습니다'); return; }
        contractToClaim(false);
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

  function openQuickFill(company) {
    var sheet = sheetOf(company);
    if (!sheet) return;
    var val = function (k) {
      var el = $('[data-key="' + k + '"]', sheet);
      return el ? (el.value || '') : '';
    };
    var idKey = company === 'hwaseong' ? 'r_rrn' : 'r_bizno';
    var m = openModal({
      title: conf(company).short + ' · 빠른 고객정보 입력',
      className: 'center',
      bodyHTML:
        '<div class="field-grid">' +
          '<div class="field"><label>고객명</label><input id="qf_name" value="' + esc(val('r_name')) + '" placeholder="홍길동" /></div>' +
          '<div class="field"><label>연락처</label><input id="qf_phone" type="tel" value="' + esc(val('r_phone')) + '" placeholder="010-0000-0000" /></div>' +
          '<div class="field"><label>' + (company === 'hwaseong' ? '주민번호' : '생년월일 / 사업자번호') + '</label><input id="qf_id" value="' + esc(val(idKey)) + '" placeholder="000000-0" /></div>' +
          '<div class="field"><label>운전면허번호</label><input id="qf_lic" value="' + esc(val('r_lic')) + '" /></div>' +
          '<div class="field wide"><label>주소</label><input id="qf_addr" value="' + esc(val('r_addr')) + '" /></div>' +
          '<div class="field"><label>출발 날짜</label><input id="qf_od" type="date" value="' + esc(val('out_date')) + '" /></div>' +
          '<div class="field"><label>출발 시간</label><input id="qf_ot" type="time" value="' + esc(val('out_time')) + '" /></div>' +
          '<div class="field"><label>반납 날짜</label><input id="qf_id2" type="date" value="' + esc(val('in_date')) + '" /></div>' +
          '<div class="field"><label>반납 시간</label><input id="qf_it" type="time" value="' + esc(val('in_time')) + '" /></div>' +
          '<div class="field"><label>보험사</label><input id="qf_ins" value="' + esc(val('ins_company')) + '" placeholder="삼성화재 등" /></div>' +
          '<div class="field"><label>보상담당자</label><input id="qf_staff" value="' + esc(val('ins_staff')) + '" /></div>' +
        '</div>',
      footerHTML:
        '<button type="button" class="btn sm" data-act="cancel">취소</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn" data-act="apply">서식에 채우기</button>' +
        '<button type="button" class="btn primary" data-act="applySign">✍️ 채우고 서명·전송</button>'
    });
    function formatQuickInputs() {
      var pEl = $('#qf_phone', m.el);
      var iEl = $('#qf_id', m.el);
      if (pEl) pEl.value = formatSpecialField({ dataset: { key: 'r_phone' } }, pEl.value);
      if (iEl && idKey === 'r_rrn') iEl.value = formatSpecialField({ dataset: { key: 'r_rrn' } }, iEl.value);
    }
    $('#qf_phone', m.el).addEventListener('input', formatQuickInputs);
    $('#qf_id', m.el).addEventListener('input', formatQuickInputs);

    function applyQuick() {
      formatQuickInputs();
      var map = {
        r_name: $('#qf_name', m.el).value,
        r_phone: $('#qf_phone', m.el).value,
        r_lic: $('#qf_lic', m.el).value,
        r_addr: $('#qf_addr', m.el).value,
        out_date: $('#qf_od', m.el).value,
        out_time: $('#qf_ot', m.el).value,
        in_date: $('#qf_id2', m.el).value,
        in_time: $('#qf_it', m.el).value,
        ins_company: $('#qf_ins', m.el).value,
        ins_staff: $('#qf_staff', m.el).value
      };
      map[idKey] = $('#qf_id', m.el).value;
      Object.keys(map).forEach(function (k) {
        var el = $('[data-key="' + k + '"]', sheet);
        if (!el) return;
        el.value = map[k];
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    $('[data-act="cancel"]', m.el).addEventListener('click', m.close);
    $('[data-act="apply"]', m.el).addEventListener('click', function () {
      applyQuick();
      m.close();
      toast('계약서에 입력 내용을 채웠습니다');
    });
    $('[data-act="applySign"]', m.el).addEventListener('click', function () {
      applyQuick();
      m.close();
      openSignaturePad(company, SIG_DEFAULT, function () {
        doDocAction('share', company);
      });
    });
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
      var qfBtn = e.target.closest('[data-quick-fill]');
      if (qfBtn) {
        openQuickFill(qfBtn.dataset.quickFill);
        return;
      }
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
    initContract();
    initClaim();
    initList();
    initVehicles();
    initTodo();
    initTabsAndActions();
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
      if (parts[0] === 'hwaseong' && ['contract', 'claim', 'list'].indexOf(parts[1]) >= 0) setSubView(parts[1]);
    } else {
      setTab('vehicles', false);
    }
    fitSheets();
    window.addEventListener('resize', fitSheets);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
