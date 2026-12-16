/* لوحة إدارة اشتراكات «محاسبي» — واجهة عربية RTL تتصل بدوال RPC على الخادم فقط.
   لا بيانات محاسبية لعميل، لا أرقام ثابتة: كل ما يُعرض يأتي من الخادم،
   وأشكال JSON تُطبَّع دفاعياً لأن العقد يحدد أسماء الدوال والبارامترات. */
(function () {
  "use strict";

  var Api = window.MuhasibiApi;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- أدوات عامة ---------- */
  function esc(v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function pick(obj, keys) {
    if (!isObj(obj)) return undefined;
    for (var i = 0; i < keys.length; i++) {
      if (obj[keys[i]] !== undefined && obj[keys[i]] !== null && obj[keys[i]] !== "") {
        return obj[keys[i]];
      }
    }
    return undefined;
  }
  function asArray(data, keys) {
    if (Array.isArray(data)) return data;
    if (isObj(data)) {
      var candidates = keys || ["items", "results", "data", "rows"];
      for (var i = 0; i < candidates.length; i++) {
        if (Array.isArray(data[candidates[i]])) return data[candidates[i]];
      }
    }
    return [];
  }
  function totalOf(data, fallback) {
    var t = pick(data, ["total", "total_count", "count", "totalCount"]);
    var n = Number(t);
    return isFinite(n) && t !== undefined ? n : fallback;
  }

  var dateFmt = null, numFmt = null;
  try {
    dateFmt = new Intl.DateTimeFormat("ar-YE-u-nu-latn-ca-gregory", {
      year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    });
    numFmt = new Intl.NumberFormat("ar-YE-u-nu-latn", { maximumFractionDigits: 2 });
  } catch (e) { /* متصفح قديم: تنسيق احتياطي أدناه */ }

  function fmtDate(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return dateFmt ? dateFmt.format(d) : d.toLocaleString();
  }
  function fmtNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return String(v);
    return numFmt ? numFmt.format(n) : String(n);
  }
  var CURRENCIES = { YER: "ريال يمني", USD: "دولار", SAR: "ريال سعودي" };
  function fmtMoneyMinor(minor, currency) {
    var n = Number(minor);
    var amount = isFinite(n) ? fmtNum(n / 100) : String(minor);
    return amount + " " + (CURRENCIES[currency] || currency || "");
  }
  function fmtMoneyMajor(amount, currency) {
    return fmtNum(amount) + " " + (CURRENCIES[currency] || currency || "");
  }

  var STATUS_LABELS = {
    active: "نشط", trial: "تجريبي", expired: "منتهٍ",
    suspended: "موقوف", cancelled: "ملغي", canceled: "ملغي", none: "بلا اشتراك"
  };
  function statusBadge(status) {
    if (!status) return '<span class="badge badge-none">بلا اشتراك</span>';
    var key = String(status).toLowerCase();
    var label = STATUS_LABELS[key] || String(status);
    return '<span class="badge badge-' + esc(key) + '">' + esc(label) + "</span>";
  }

  var FIELD_LABELS = {
    id: "المعرف", user_id: "معرف العميل", display_code: "رمز العميل", code: "الرمز",
    full_name: "الاسم", name: "الاسم", phone: "الهاتف", email: "البريد الإلكتروني",
    created_at: "تاريخ الإنشاء", updated_at: "آخر تحديث",
    status: "الحالة", subscription_status: "حالة الاشتراك",
    plan: "الباقة", plan_name: "الباقة", plan_id: "معرف الباقة",
    starts_at: "بداية الاشتراك", start_at: "بداية الاشتراك",
    expires_at: "انتهاء الاشتراك", expiry_at: "انتهاء الاشتراك",
    days_remaining: "الأيام المتبقية", remaining_days: "الأيام المتبقية",
    admin_note: "ملاحظة الإدارة", note: "ملاحظة", notes: "ملاحظات",
    amount_minor: "المبلغ (وحدات صغرى)", amount: "المبلغ", currency: "العملة",
    method: "طريقة الدفع", payment_method: "طريقة الدفع",
    reference: "المرجع", reference_number: "رقم المرجع",
    paid_at: "تاريخ الدفع", recorded_by_admin: "سجّله المسؤول",
    action: "الإجراء", event_type: "نوع الحدث", type: "النوع",
    admin_email: "المسؤول", admin_name: "المسؤول", actor: "المسؤول",
    customer_name: "العميل", customer_id: "معرف العميل",
    trial_days: "مدة التجربة (أيام)", expiry_message: "رسالة انتهاء الاشتراك",
    support_phone: "هاتف الدعم", support_email: "بريد الدعم",
    support_whatsapp: "واتساب الدعم", support_message: "رسالة الدعم",
    notify_before_days: "التنبيه قبل الانتهاء (أيام)",
    expiry_notice_days: "التنبيه قبل الانتهاء (أيام)"
  };
  var DATE_KEYS = /(_at|_date)$/;
  function fieldLabel(key) { return FIELD_LABELS[key] || key; }
  function fieldValue(key, value) {
    if (value === null || value === undefined || value === "") return "—";
    if (key === "status" || key === "subscription_status") return statusBadge(value);
    if (DATE_KEYS.test(key)) return esc(fmtDate(value));
    if (typeof value === "boolean") return value ? "نعم" : "لا";
    if (typeof value === "number") return esc(fmtNum(value));
    return esc(value);
  }
  /* صفوف مفتاح/قيمة للقيم البسيطة فقط، مع تخطي مفاتيح مستثناة. */
  function kvRows(obj, skipKeys) {
    if (!isObj(obj)) return "";
    var skip = skipKeys || {};
    var html = "";
    Object.keys(obj).forEach(function (key) {
      var v = obj[key];
      if (skip[key] || v === null || v === undefined || typeof v === "object") return;
      html += '<div class="kv-row"><span class="kv-key">' + esc(fieldLabel(key)) +
        '</span><span class="kv-val">' + fieldValue(key, v) + "</span></div>";
    });
    return html ? '<div class="kv">' + html + "</div>" : "";
  }

  /* ---------- حالات العرض ---------- */
  function loadingHtml(text) {
    return '<div class="state"><div class="spinner" aria-hidden="true"></div><span>' +
      esc(text || "جارٍ التحميل من الخادم…") + "</span></div>";
  }
  function emptyHtml(title, text) {
    return '<div class="state"><strong>' + esc(title) + "</strong><span>" + esc(text || "") + "</span></div>";
  }
  function errorHtml(message) {
    return '<div class="state"><strong>حدث خطأ</strong><span>' + esc(message) +
      '</span><button type="button" class="btn btn-soft btn-sm" data-retry>إعادة المحاولة</button></div>';
  }

  var toastTimer = null;
  function toast(message, isError) {
    var el = $("toast");
    el.textContent = message;
    el.className = "toast" + (isError ? " toast-error" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, isError ? 6000 : 4000);
  }

  /* ---------- نافذة التأكيد مع مفتاح منع تكرار واحد لكل عملية ---------- */
  var confirmState = null;
  function confirmAndRun(opts) {
    return new Promise(function (resolve) {
      var key = Api.newIdempotencyKey();
      confirmState = { resolve: resolve, key: key, run: opts.run, busy: false };
      $("confirm-title").textContent = opts.title;
      $("confirm-body").innerHTML = (opts.lines || []).map(function (line) {
        return '<div class="kv-row"><span class="kv-key">' + esc(line[0]) +
          '</span><span class="kv-val">' + esc(line[1]) + "</span></div>";
      }).join("");
      var err = $("confirm-error");
      err.hidden = true; err.textContent = "";
      var ok = $("confirm-ok");
      ok.textContent = opts.okLabel || "تنفيذ";
      ok.className = "btn " + (opts.danger ? "btn-danger" : "btn-primary");
      ok.disabled = false;
      $("confirm-cancel").disabled = false;
      $("confirm-overlay").hidden = false;
      ok.focus();
    });
  }
  function closeConfirm(result) {
    $("confirm-overlay").hidden = true;
    var state = confirmState;
    confirmState = null;
    if (state) state.resolve(result);
  }
  $("confirm-cancel").addEventListener("click", function () {
    if (confirmState && !confirmState.busy) closeConfirm(null);
  });
  $("confirm-overlay").addEventListener("click", function (e) {
    if (e.target === this && confirmState && !confirmState.busy) closeConfirm(null);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && confirmState && !confirmState.busy) closeConfirm(null);
  });
  $("confirm-ok").addEventListener("click", function () {
    var state = confirmState;
    if (!state || state.busy) return;
    state.busy = true;
    var ok = $("confirm-ok"), cancel = $("confirm-cancel"), err = $("confirm-error");
    ok.disabled = true; cancel.disabled = true;
    ok.textContent = "جارٍ التنفيذ…";
    err.hidden = true;
    Promise.resolve()
      .then(function () { return state.run(state.key); })
      .then(function (result) { closeConfirm(result); })
      .catch(function (e) {
        /* تبقى النافذة مفتوحة، وإعادة المحاولة تستخدم مفتاح منع التكرار نفسه
           حتى لا تتكرر العملية إن كان الطلب الأول قد وصل الخادم فعلاً. */
        state.busy = false;
        ok.disabled = false; cancel.disabled = false;
        ok.textContent = "إعادة المحاولة";
        err.textContent = (e && e.message) || "حدث خطأ غير متوقع. حاول من جديد.";
        err.hidden = false;
        if (e && e.kind === "auth") { closeConfirm(null); forceLogout(e.message); }
      });
  });

  /* ---------- حالة التطبيق والتنقل ---------- */
  var state = {
    section: "dashboard",
    loaded: {},
    dirty: {},
    customers: { offset: 0, limit: 20, query: "", status: "", total: null, count: 0 },
    events: { offset: 0, limit: 30, total: null, count: 0 },
    customerId: null,
    customerName: "",
    selectedDays: 30,
    settings: null
  };

  function showView(name) {
    $("setup-view").hidden = name !== "setup";
    $("login-view").hidden = name !== "login";
    $("app-view").hidden = name !== "app";
  }

  function showSection(name) {
    state.section = name;
    ["dashboard", "customers", "customer", "events", "settings"].forEach(function (s) {
      $("section-" + s).hidden = s !== name;
    });
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.classList.toggle("is-active", tab.getAttribute("data-section") === name ||
        (name === "customer" && tab.getAttribute("data-section") === "customers"));
    });
    window.scrollTo(0, 0);
    if (name !== "customer" && (!state.loaded[name] || state.dirty[name])) {
      loadSection(name);
    }
  }
  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () { showSection(tab.getAttribute("data-section")); });
  });
  document.querySelectorAll("[data-refresh]").forEach(function (btn) {
    btn.addEventListener("click", function () { loadSection(btn.getAttribute("data-refresh")); });
  });

  function loadSection(name) {
    state.dirty[name] = false;
    if (name === "dashboard") return loadDashboard();
    if (name === "customers") return loadCustomers();
    if (name === "events") return loadEvents();
    if (name === "settings") return loadSettings();
  }

  function sectionError(containerId, err, retry) {
    if (err && err.kind === "auth") { forceLogout(err.message); return; }
    var box = $(containerId);
    box.innerHTML = errorHtml((err && err.message) || "حدث خطأ غير متوقع.");
    var btn = box.querySelector("[data-retry]");
    if (btn) btn.addEventListener("click", retry);
  }

  function forceLogout(message) {
    Api.signOut().then(function () {
      state.loaded = {}; state.dirty = {}; state.customerId = null;
      showView("login");
      var err = $("login-error");
      err.textContent = message || "سجّل الدخول من جديد.";
      err.hidden = false;
    });
  }

  $("logout-btn").addEventListener("click", function () {
    Api.signOut().then(function () {
      state.loaded = {}; state.dirty = {}; state.customerId = null;
      $("login-password").value = "";
      $("login-error").hidden = true;
      showView("login");
      toast("تم تسجيل الخروج.");
    });
  });

  /* ---------- الرئيسية: إحصاءات حقيقية من admin_dashboard_stats ---------- */
  var STAT_DEFS = [
    { keys: ["total_customers", "customers_count", "customers_total", "total_users", "users_count"], label: "إجمالي العملاء", cls: "hero-stat" },
    { keys: ["active_count", "active_subscriptions", "active"], label: "اشتراك نشط", cls: "" },
    { keys: ["trial_count", "trial_subscriptions", "trial"], label: "تجريبي", cls: "" },
    { keys: ["expired_count", "expired_subscriptions", "expired"], label: "منتهٍ", cls: "stat-danger" },
    { keys: ["suspended_count", "suspended_subscriptions", "suspended"], label: "موقوف", cls: "stat-amber" },
    { keys: ["cancelled_count", "cancelled_subscriptions", "cancelled"], label: "ملغي", cls: "stat-navy" },
    { keys: ["expiring_3_days", "expiring_in_3_days", "expiring_within_3_days"], label: "ينتهي خلال 3 أيام", cls: "stat-amber" },
    { keys: ["expiring_7_days", "expiring_in_7_days", "expiring_within_7_days"], label: "ينتهي خلال 7 أيام", cls: "stat-amber" },
    { keys: ["new_customers_30_days", "new_customers_month", "new_this_month"], label: "عملاء جدد (30 يوماً)", cls: "stat-navy" },
    { keys: ["payments_count_30_days", "payments_count_month"], label: "مدفوعات (30 يوماً)", cls: "" }
  ];

  function renderStats(data) {
    var box = $("dashboard-body");
    if (!isObj(data) && !Array.isArray(data)) {
      box.innerHTML = emptyHtml("لا إحصاءات بعد", "لم يُعد الخادم أي إحصاءات.");
      return;
    }
    var stats = isObj(data) && isObj(data.stats) ? data.stats : data;
    var consumed = {};
    var cards = "";
    STAT_DEFS.forEach(function (def) {
      for (var i = 0; i < def.keys.length; i++) {
        var v = isObj(stats) ? stats[def.keys[i]] : undefined;
        if (typeof v === "number" || (typeof v === "string" && v !== "" && isFinite(Number(v)))) {
          consumed[def.keys[i]] = true;
          cards += '<div class="stat ' + def.cls + '"><div class="stat-value">' + esc(fmtNum(v)) +
            '</div><div class="stat-label">' + esc(def.label) + "</div></div>";
          break;
        }
      }
    });

    /* أي قيم عددية أخرى يعيدها الخادم تُعرض كما هي دون إخفاء أو اختراع. */
    var extraCards = "";
    var nested = "";
    if (isObj(stats)) {
      Object.keys(stats).forEach(function (key) {
        if (consumed[key]) return;
        var v = stats[key];
        if (typeof v === "number") {
          extraCards += '<div class="stat stat-navy"><div class="stat-value">' + esc(fmtNum(v)) +
            '</div><div class="stat-label">' + esc(fieldLabel(key)) + "</div></div>";
        } else if (isObj(v) || Array.isArray(v)) {
          nested += renderNestedCard(key, v);
        }
      });
    }

    if (!cards && !extraCards && !nested) {
      box.innerHTML = emptyHtml("لا إحصاءات بعد",
        "أعاد الخادم نتيجة فارغة. ستظهر الأرقام هنا فور وجود عملاء واشتراكات.");
      return;
    }
    box.innerHTML =
      (cards || extraCards ? '<div class="stats-grid">' + cards + extraCards + "</div>" : "") +
      nested +
      '<p class="muted small">أرقام حقيقية من الخادم لحظة التحديث. اللوحة لا تعرض أي بيان محاسبي للعملاء.</p>';
  }

  var NESTED_TITLES = {
    payments_by_currency: "المدفوعات حسب العملة",
    payments: "المدفوعات", recent_payments: "أحدث المدفوعات",
    recent_events: "أحدث أحداث الإدارة", by_status: "الاشتراكات حسب الحالة",
    revenue: "الإيرادات", payments_period: "مدفوعات الفترة"
  };
  function renderNestedCard(key, value) {
    var title = NESTED_TITLES[key] || fieldLabel(key);
    var body = "";
    if (Array.isArray(value)) {
      if (!value.length) return "";
      body = value.slice(0, 10).map(function (row) {
        if (isObj(row)) return kvRows(row);
        return '<div class="kv-row"><span class="kv-val">' + esc(row) + "</span></div>";
      }).join('<hr style="border:none;border-top:1px solid #eef2f7;margin:.5rem 0">');
    } else {
      body = Object.keys(value).map(function (k) {
        var v = value[k];
        var shown;
        if (typeof v === "number" && /minor/.test(k)) shown = esc(fmtMoneyMinor(v, ""));
        else if (typeof v === "number") shown = esc(fmtNum(v));
        else if (typeof v === "object" && v !== null) shown = esc(JSON.stringify(v));
        else shown = esc(v);
        var label = STATUS_LABELS[k.toLowerCase()] || (CURRENCIES[k] ? k + " — " + CURRENCIES[k] : fieldLabel(k));
        return '<div class="kv-row"><span class="kv-key">' + esc(label) +
          '</span><span class="kv-val">' + shown + "</span></div>";
      }).join("");
      if (body) body = '<div class="kv">' + body + "</div>";
    }
    if (!body) return "";
    return '<section class="card"><h3>' + esc(title) + "</h3>" + body + "</section>";
  }

  function loadDashboard(preloaded) {
    var box = $("dashboard-body");
    if (preloaded !== undefined) {
      state.loaded.dashboard = true;
      renderStats(preloaded);
      return Promise.resolve(preloaded);
    }
    box.innerHTML = loadingHtml("جارٍ جلب الإحصاءات من الخادم…");
    return Api.rpc("admin_dashboard_stats", {}).then(function (data) {
      state.loaded.dashboard = true;
      renderStats(data);
      return data;
    }).catch(function (err) {
      if (err && err.kind === "forbidden") { forceLogout(err.message); return null; }
      sectionError("dashboard-body", err, function () { loadDashboard(); });
      return null;
    });
  }

  /* ---------- العملاء: بحث وفلترة من admin_search_customers ---------- */
  function customerIdOf(c) { return pick(c, ["user_id", "id", "customer_id"]); }
  function customerNameOf(c) {
    return pick(c, ["full_name", "name", "display_name", "email"]) || "عميل بلا اسم";
  }
  function customerStatusOf(c) {
    var s = pick(c, ["subscription_status", "status"]);
    if (!s && isObj(c.subscription)) s = c.subscription.status;
    return s;
  }

  function renderCustomers(rows) {
    var box = $("customers-body");
    var pager = $("customers-pager");
    if (!rows.length) {
      box.innerHTML = emptyHtml("لا عملاء مطابقون",
        state.customers.query || state.customers.status
          ? "غيّر كلمة البحث أو حالة الاشتراك ثم حاول من جديد."
          : "لم يُعد الخادم أي عميل بعد.");
      pager.hidden = state.customers.offset === 0;
      $("customers-prev").disabled = state.customers.offset === 0;
      $("customers-next").disabled = true;
      $("customers-page-info").textContent = "";
      return;
    }
    box.innerHTML = '<div class="list">' + rows.map(function (c) {
      var id = customerIdOf(c);
      var name = customerNameOf(c);
      var meta = [];
      var code = pick(c, ["display_code", "code"]);
      var phone = pick(c, ["phone"]);
      var email = pick(c, ["email"]);
      var expires = pick(c, ["expires_at"]) || (isObj(c.subscription) ? c.subscription.expires_at : undefined);
      if (code) meta.push(code);
      if (phone) meta.push(phone);
      if (email && email !== name) meta.push(email);
      if (expires) meta.push("ينتهي: " + fmtDate(expires));
      return '<button type="button" class="customer-row" data-customer-id="' + esc(id || "") +
        '" data-customer-name="' + esc(name) + '">' +
        '<span class="avatar" aria-hidden="true">' + esc(String(name).trim().charAt(0) || "ع") + "</span>" +
        '<span class="customer-main"><span class="customer-name">' + esc(name) + "</span>" +
        (meta.length ? '<span class="customer-meta">' + esc(meta.join(" · ")) + "</span>" : "") +
        "</span>" + statusBadge(customerStatusOf(c)) + "</button>";
    }).join("") + "</div>";

    box.querySelectorAll("[data-customer-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-customer-id");
        if (!id) { toast("هذا الصف بلا معرف عميل من الخادم، لا يمكن فتحه.", true); return; }
        openCustomer(id, btn.getAttribute("data-customer-name"));
      });
    });

    var cs = state.customers;
    pager.hidden = false;
    $("customers-prev").disabled = cs.offset === 0;
    $("customers-next").disabled =
      rows.length < cs.limit || (cs.total !== null && cs.offset + rows.length >= cs.total);
    $("customers-page-info").textContent =
      "عرض " + fmtNum(cs.offset + 1) + "–" + fmtNum(cs.offset + rows.length) +
      (cs.total !== null ? " من " + fmtNum(cs.total) : "");
  }

  function loadCustomers() {
    var cs = state.customers;
    $("customers-body").innerHTML = loadingHtml("جارٍ جلب العملاء من الخادم…");
    $("customers-pager").hidden = true;
    return Api.rpc("admin_search_customers", {
      p_query: cs.query || null,
      p_status: cs.status || null,
      p_limit: cs.limit,
      p_offset: cs.offset
    }).then(function (data) {
      state.loaded.customers = true;
      var rows = asArray(data, ["customers", "items", "results", "data", "rows"]);
      cs.count = rows.length;
      var t = totalOf(data, null);
      cs.total = t === null ? null : t;
      renderCustomers(rows);
    }).catch(function (err) {
      $("customers-pager").hidden = true;
      sectionError("customers-body", err, loadCustomers);
    });
  }

  $("customer-search-form").addEventListener("submit", function (e) {
    e.preventDefault();
    state.customers.query = $("customer-query").value.trim();
    state.customers.status = $("customer-status").value;
    state.customers.offset = 0;
    loadCustomers();
  });
  $("customer-status").addEventListener("change", function () {
    state.customers.query = $("customer-query").value.trim();
    state.customers.status = this.value;
    state.customers.offset = 0;
    loadCustomers();
  });
  $("customers-prev").addEventListener("click", function () {
    state.customers.offset = Math.max(0, state.customers.offset - state.customers.limit);
    loadCustomers();
  });
  $("customers-next").addEventListener("click", function () {
    state.customers.offset += state.customers.limit;
    loadCustomers();
  });
  $("customer-back").addEventListener("click", function () { showSection("customers"); });

  /* ---------- صفحة العميل: admin_customer_detail + الإجراءات ---------- */
  var ACTION_LABELS = {
    activate: "تفعيل اشتراك", activated: "تفعيل اشتراك", activation: "تفعيل اشتراك",
    extend: "تمديد اشتراك", extended: "تمديد اشتراك", extension: "تمديد اشتراك",
    trial: "منح تجربة", grant_trial: "منح تجربة", trial_granted: "منح تجربة",
    suspend: "إيقاف اشتراك", suspended: "إيقاف اشتراك", suspension: "إيقاف اشتراك",
    resume: "استئناف اشتراك", resumed: "استئناف اشتراك",
    expire: "انتهاء اشتراك", expired: "انتهاء اشتراك",
    payment: "تسجيل دفعة", payment_recorded: "تسجيل دفعة", record_payment: "تسجيل دفعة",
    settings_updated: "تحديث إعدادات النظام", update_settings: "تحديث إعدادات النظام",
    note: "ملاحظة", cancel: "إلغاء اشتراك", cancelled: "إلغاء اشتراك"
  };
  var METHOD_LABELS = {
    cash: "نقداً", transfer: "حوالة", bank_transfer: "حوالة بنكية",
    wallet: "محفظة إلكترونية", card: "بطاقة", other: "أخرى"
  };

  function eventTitle(ev) {
    var raw = pick(ev, ["action", "event_type", "type", "event", "kind"]);
    if (!raw) return "حدث إداري";
    return ACTION_LABELS[String(raw).toLowerCase()] || String(raw);
  }
  function renderEventRow(ev) {
    if (!isObj(ev)) return '<div class="event-row"><span class="event-title">' + esc(ev) + "</span></div>";
    var when = pick(ev, ["created_at", "occurred_at", "at", "time"]);
    var meta = [];
    var customer = pick(ev, ["customer_name", "full_name", "display_code"]);
    var customerId = pick(ev, ["customer_id", "user_id"]);
    var admin = pick(ev, ["admin_email", "admin_name", "actor", "created_by_admin", "recorded_by_admin"]);
    var note = pick(ev, ["note", "admin_note", "notes", "reason"]);
    var days = pick(ev, ["days", "p_days", "duration_days"]);
    if (customer) meta.push("العميل: " + customer);
    else if (customerId) meta.push("العميل: " + customerId);
    if (admin) meta.push("المسؤول: " + admin);
    if (days !== undefined) meta.push("المدة: " + fmtNum(days) + " يوماً");
    if (note) meta.push("ملاحظة: " + note);
    var before = ev.before || ev.old_value || ev.previous;
    var after = ev.after || ev.new_value || ev.current;
    var raw = "";
    if (before !== undefined || after !== undefined) {
      raw = '<details class="raw"><summary>القيم قبل / بعد</summary><pre>' +
        esc(JSON.stringify({ before: before, after: after }, null, 2)) + "</pre></details>";
    }
    return '<div class="event-row"><div class="event-head"><span class="event-title">' +
      esc(eventTitle(ev)) + '</span><span class="event-time">' + esc(fmtDate(when)) + "</span></div>" +
      (meta.length ? '<div class="event-meta">' + esc(meta.join(" · ")) + "</div>" : "") + raw + "</div>";
  }

  function renderPaymentRow(p) {
    if (!isObj(p)) return '<div class="payment-row">' + esc(p) + "</div>";
    var currency = pick(p, ["currency"]) || "YER";
    var amount = p.amount_minor !== undefined && p.amount_minor !== null
      ? fmtMoneyMinor(p.amount_minor, currency)
      : (p.amount !== undefined ? fmtMoneyMajor(p.amount, currency) : "—");
    var when = pick(p, ["paid_at", "created_at"]);
    var meta = [];
    var method = pick(p, ["method", "payment_method"]);
    var ref = pick(p, ["reference", "reference_number"]);
    var notes = pick(p, ["notes", "note"]);
    var status = pick(p, ["status"]);
    if (method) meta.push(METHOD_LABELS[String(method).toLowerCase()] || String(method));
    if (ref) meta.push("المرجع: " + ref);
    if (status) meta.push("الحالة: " + (STATUS_LABELS[String(status).toLowerCase()] || status));
    if (notes) meta.push(notes);
    return '<div class="payment-row"><div class="event-head"><span class="event-title">' +
      esc(amount) + '</span><span class="event-time">' + esc(fmtDate(when)) + "</span></div>" +
      (meta.length ? '<div class="event-meta">' + esc(meta.join(" · ")) + "</div>" : "") + "</div>";
  }

  function openCustomer(id, name) {
    state.customerId = id;
    state.customerName = name || "";
    $("customer-title").textContent = name ? "العميل: " + name : "بيانات العميل";
    showSection("customer");
    loadCustomerDetail();
  }

  function loadCustomerDetail() {
    var box = $("customer-body");
    box.innerHTML = loadingHtml("جارٍ جلب بيانات العميل من الخادم…");
    return Api.rpc("admin_customer_detail", { p_user_id: state.customerId })
      .then(function (data) { renderCustomerDetail(data); })
      .catch(function (err) { sectionError("customer-body", err, loadCustomerDetail); });
  }

  function renderCustomerDetail(data) {
    var box = $("customer-body");
    if (!isObj(data)) {
      box.innerHTML = emptyHtml("لا بيانات", "لم يُعد الخادم بيانات لهذا العميل.");
      return;
    }
    var profile = isObj(data.profile) ? data.profile
      : isObj(data.customer) ? data.customer
      : isObj(data.user) ? data.user : data;
    var subscription = isObj(data.subscription) ? data.subscription
      : isObj(profile.subscription) ? profile.subscription
      : (pick(data, ["subscription_status", "expires_at"]) !== undefined ? data : null);
    var events = asArray(data.events || data.subscription_events || data.history, ["items", "data"]);
    var payments = asArray(data.payments || data.subscription_payments, ["items", "data"]);
    var note = pick(data, ["admin_note", "note"]) ||
      (subscription ? pick(subscription, ["admin_note", "note"]) : undefined) ||
      pick(profile, ["admin_note", "note"]);

    var name = customerNameOf(profile);
    if (name && name !== "عميل بلا اسم") {
      state.customerName = name;
      $("customer-title").textContent = "العميل: " + name;
    }
    var status = subscription ? pick(subscription, ["status", "subscription_status"]) : undefined;

    var profileSkip = { subscription: 1, events: 1, payments: 1, subscription_events: 1, subscription_payments: 1 };
    var profileHtml = kvRows(profile, profileSkip) ||
      emptyHtml("لا بيانات ملف", "لم يُعد الخادم بيانات ملف لهذا العميل.");

    var subHtml;
    if (subscription) {
      var rows = "";
      rows += '<div class="kv-row"><span class="kv-key">الحالة</span><span class="kv-val">' +
        statusBadge(status) + "</span></div>";
      var subSkip = { status: 1, subscription_status: 1, admin_note: 1, note: 1 };
      var rest = kvRows(subscription, subSkip);
      /* أيام متبقية محسوبة للعرض فقط إن لم يوفرها الخادم؛ الحسم لوقت الخادم. */
      var expires = pick(subscription, ["expires_at", "expiry_at"]);
      var serverDays = pick(subscription, ["days_remaining", "remaining_days"]);
      if (expires && serverDays === undefined && status !== "suspended") {
        var diff = Math.ceil((new Date(expires).getTime() - Date.now()) / 86400000);
        if (isFinite(diff)) {
          rows += '<div class="kv-row"><span class="kv-key">الأيام المتبقية (تقريبي)</span>' +
            '<span class="kv-val">' + esc(diff > 0 ? fmtNum(diff) + " يوماً" : "منتهٍ") + "</span></div>";
        }
      }
      subHtml = '<div class="kv">' + rows + "</div>" + rest;
    } else {
      subHtml = emptyHtml("لا اشتراك", "هذا العميل بلا اشتراك مسجل على الخادم بعد. فعّل له اشتراكاً أو امنحه تجربة من الأسفل.");
    }

    var suspendDisabled = status === "suspended" || status === "cancelled" || !subscription;
    var resumeDisabled = status !== "suspended";

    box.innerHTML =
      '<div class="two-col">' +
        '<section class="card"><h3>ملف العميل</h3>' + profileHtml + "</section>" +
        '<section class="card"><h3>الاشتراك الحالي</h3>' + subHtml +
          (note ? '<div class="notice notice-warn" style="margin-top:.7rem"><strong>ملاحظة الإدارة</strong><span>' +
            esc(note) + "</span></div>" : "") +
        "</section>" +
      "</div>" +

      '<section class="card" style="margin-top:.9rem"><h3>إجراءات الاشتراك</h3>' +
        '<div class="action-grid">' +
          '<div><div class="field" style="margin-bottom:.4rem"><span>المدة</span></div>' +
            '<div class="chips" id="duration-chips">' +
              [30, 90, 180, 365].map(function (d) {
                var label = d === 30 ? "شهر" : d === 90 ? "3 أشهر" : d === 180 ? "6 أشهر" : "سنة";
                return '<button type="button" class="chip' + (state.selectedDays === d ? " is-active" : "") +
                  '" data-days="' + d + '">' + label + " (" + fmtNum(d) + " يوماً)</button>";
              }).join("") +
            "</div></div>" +
          '<div class="form-grid">' +
            '<label class="field"><span>أو مدة مخصصة (أيام)</span>' +
              '<input id="custom-days" type="number" min="1" max="3650" step="1" inputmode="numeric" placeholder="مثال: 45"></label>' +
            '<label class="field"><span>ملاحظة (اختيارية)</span>' +
              '<input id="action-note" type="text" placeholder="سبب أو مرجع العملية"></label>' +
          "</div>" +
          '<div class="action-row">' +
            '<button type="button" class="btn btn-primary" data-action="activate">تفعيل اشتراك</button>' +
            '<button type="button" class="btn btn-navy" data-action="extend">تمديد</button>' +
            '<button type="button" class="btn btn-amber" data-action="trial">منح تجربة</button>' +
            '<button type="button" class="btn btn-danger" data-action="suspend"' +
              (suspendDisabled ? ' disabled title="لا اشتراك فعّال لإيقافه"' : "") + ">إيقاف</button>" +
            '<button type="button" class="btn btn-soft" data-action="resume"' +
              (resumeDisabled ? ' disabled title="الاشتراك ليس موقوفاً"' : "") + ">استئناف</button>" +
          "</div>" +
          '<p class="muted small">كل إجراء يطلب تأكيداً أولاً، ويُنفَّذ على الخادم بمفتاح منع تكرار، ويُسجَّل في سجل الإدارة. التمديد الفعّال يتراكم على تاريخ الانتهاء الحالي بحسب منطق الخادم.</p>' +
        "</div></section>" +

      '<section class="card"><h3>تسجيل دفعة يدوية</h3>' +
        '<form id="payment-form" class="form-grid" novalidate>' +
          '<label class="field"><span>المبلغ</span>' +
            '<input id="pay-amount" type="text" inputmode="decimal" dir="ltr" placeholder="مثال: 3000" required></label>' +
          '<label class="field"><span>العملة</span><select id="pay-currency">' +
            '<option value="YER">ريال يمني (YER)</option>' +
            '<option value="USD">دولار (USD)</option>' +
            '<option value="SAR">ريال سعودي (SAR)</option></select></label>' +
          '<label class="field"><span>طريقة الدفع</span><select id="pay-method">' +
            '<option value="cash">نقداً</option><option value="transfer">حوالة</option>' +
            '<option value="wallet">محفظة إلكترونية</option><option value="other">أخرى</option></select></label>' +
          '<label class="field"><span>تاريخ الدفع</span>' +
            '<input id="pay-date" type="datetime-local" required></label>' +
          '<label class="field"><span>رقم المرجع (اختياري)</span>' +
            '<input id="pay-reference" type="text" placeholder="رقم الحوالة أو الإيصال"></label>' +
          '<label class="field"><span>ملاحظات (اختيارية)</span>' +
            '<input id="pay-notes" type="text"></label>' +
          '<div class="full"><button type="submit" class="btn btn-primary">تسجيل الدفعة</button></div>' +
        "</form>" +
        '<p class="muted small">تسجيل الدفعة لا يفعّل الاشتراك وحده؛ فعّل أو مدّد من إجراءات الاشتراك أعلاه.</p>' +
      "</section>" +

      '<div class="two-col">' +
        '<section class="card"><h3>مدفوعات الاشتراك</h3>' +
          (payments.length ? payments.map(renderPaymentRow).join("")
            : emptyHtml("لا مدفوعات", "لا مدفوعات مسجلة لهذا العميل بعد.")) +
        "</section>" +
        '<section class="card"><h3>أحداث الاشتراك</h3>' +
          (events.length ? events.map(renderEventRow).join("")
            : emptyHtml("لا أحداث", "لا أحداث اشتراك مسجلة لهذا العميل بعد.")) +
        "</section>" +
      "</div>";

    wireCustomerActions(status);
  }

  function chosenDays() {
    var custom = $("custom-days");
    var raw = custom ? custom.value.trim() : "";
    if (raw !== "") {
      var n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 3650) return null;
      return n;
    }
    return state.selectedDays;
  }

  function wireCustomerActions() {
    var chips = $("duration-chips");
    if (chips) {
      chips.querySelectorAll("[data-days]").forEach(function (chip) {
        chip.addEventListener("click", function () {
          state.selectedDays = Number(chip.getAttribute("data-days"));
          $("custom-days").value = "";
          chips.querySelectorAll(".chip").forEach(function (c) {
            c.classList.toggle("is-active", c === chip);
          });
        });
      });
    }
    var custom = $("custom-days");
    if (custom) {
      custom.addEventListener("input", function () {
        if (this.value.trim() !== "" && chips) {
          chips.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("is-active"); });
        }
      });
    }

    document.querySelectorAll("#customer-body [data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        runSubscriptionAction(btn.getAttribute("data-action"));
      });
    });

    var form = $("payment-form");
    if (form) {
      var dateInput = $("pay-date");
      var now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      dateInput.value = now.toISOString().slice(0, 16);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        runRecordPayment();
      });
    }
  }

  var SUB_ACTIONS = {
    activate: { rpc: "admin_activate_subscription", title: "تفعيل اشتراك", verb: "تم تفعيل الاشتراك", needsDays: true },
    extend:   { rpc: "admin_extend_subscription",   title: "تمديد اشتراك", verb: "تم تمديد الاشتراك", needsDays: true },
    trial:    { rpc: "admin_grant_trial",           title: "منح تجربة",    verb: "تم منح التجربة",    needsDays: true },
    suspend:  { rpc: "admin_suspend_subscription",  title: "إيقاف اشتراك", verb: "تم إيقاف الاشتراك", needsDays: false, danger: true },
    resume:   { rpc: "admin_resume_subscription",   title: "استئناف اشتراك", verb: "تم استئناف الاشتراك", needsDays: false }
  };

  function afterMutation(message) {
    toast(message);
    state.dirty.dashboard = true;
    state.dirty.customers = true;
    state.dirty.events = true;
    loadCustomerDetail();
  }

  function runSubscriptionAction(action) {
    var def = SUB_ACTIONS[action];
    if (!def || !state.customerId) return;
    var days = def.needsDays ? chosenDays() : null;
    if (def.needsDays && days === null) {
      toast("أدخل مدة صحيحة بالأيام (عدد صحيح بين 1 و3650) أو اختر مدة جاهزة.", true);
      $("custom-days").focus();
      return;
    }
    var note = ($("action-note").value || "").trim();
    var lines = [["العميل", state.customerName || state.customerId], ["الإجراء", def.title]];
    if (def.needsDays) lines.push(["المدة", fmtNum(days) + " يوماً"]);
    if (note) lines.push(["ملاحظة", note]);
    if (action === "suspend") lines.push(["تنبيه", "الإيقاف لا يحذف بيانات العميل ولا يقفلها."]);

    confirmAndRun({
      title: "تأكيد: " + def.title,
      lines: lines,
      okLabel: def.title,
      danger: !!def.danger,
      run: function (idempotencyKey) {
        var params = def.needsDays
          ? { p_user_id: state.customerId, p_days: days, p_idempotency_key: idempotencyKey, p_note: note || null }
          : { p_user_id: state.customerId, p_idempotency_key: idempotencyKey, p_note: note || null };
        return Api.rpc(def.rpc, params);
      }
    }).then(function (result) {
      if (result === null) return;
      var extra = isObj(result) && typeof result.message === "string" ? " " + result.message : "";
      afterMutation(def.verb + " بنجاح." + extra);
    });
  }

  /* تحويل مبلغ عشري إلى وحدات صغرى صحيحة بلا كسور تقريبية. */
  function parseAmountMinor(raw) {
    var s = String(raw || "").trim().replace(/,/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    var parts = s.split(".");
    var minor = Number(parts[0]) * 100 + Number(((parts[1] || "") + "00").slice(0, 2));
    if (!Number.isSafeInteger(minor) || minor <= 0) return null;
    return minor;
  }

  function runRecordPayment() {
    if (!state.customerId) return;
    var minor = parseAmountMinor($("pay-amount").value);
    if (minor === null) {
      toast("أدخل مبلغاً صحيحاً أكبر من صفر، برقمين عشريين كحد أقصى.", true);
      $("pay-amount").focus();
      return;
    }
    var currency = $("pay-currency").value;
    var method = $("pay-method").value;
    var reference = $("pay-reference").value.trim();
    var notes = $("pay-notes").value.trim();
    var dateValue = $("pay-date").value;
    var paidAt = dateValue ? new Date(dateValue) : null;
    if (!paidAt || isNaN(paidAt.getTime())) {
      toast("أدخل تاريخ دفع صحيحاً.", true);
      $("pay-date").focus();
      return;
    }
    var lines = [
      ["العميل", state.customerName || state.customerId],
      ["المبلغ", fmtMoneyMinor(minor, currency)],
      ["طريقة الدفع", METHOD_LABELS[method] || method],
      ["تاريخ الدفع", fmtDate(paidAt.toISOString())]
    ];
    if (reference) lines.push(["المرجع", reference]);
    if (notes) lines.push(["ملاحظات", notes]);

    confirmAndRun({
      title: "تأكيد تسجيل دفعة",
      lines: lines,
      okLabel: "تسجيل الدفعة",
      run: function (idempotencyKey) {
        return Api.rpc("admin_record_payment", {
          p_user_id: state.customerId,
          p_amount_minor: minor,
          p_currency: currency,
          p_method: method,
          p_reference: reference || null,
          p_paid_at: paidAt.toISOString(),
          p_notes: notes || null,
          p_idempotency_key: idempotencyKey
        });
      }
    }).then(function (result) {
      if (result === null) return;
      afterMutation("تم تسجيل الدفعة بنجاح.");
    });
  }

  /* ---------- سجل الإدارة: admin_list_events ---------- */
  function loadEvents() {
    var ev = state.events;
    $("events-body").innerHTML = loadingHtml("جارٍ جلب سجل الإدارة من الخادم…");
    $("events-pager").hidden = true;
    return Api.rpc("admin_list_events", { p_limit: ev.limit, p_offset: ev.offset })
      .then(function (data) {
        state.loaded.events = true;
        var rows = asArray(data, ["events", "items", "results", "data", "rows"]);
        ev.count = rows.length;
        var t = totalOf(data, null);
        ev.total = t === null ? null : t;
        var box = $("events-body");
        if (!rows.length) {
          box.innerHTML = emptyHtml("سجل الإدارة فارغ",
            ev.offset ? "لا أحداث أقدم من هذه الصفحة." : "لم تُنفَّذ أي عملية إدارية بعد.");
        } else {
          box.innerHTML = '<section class="card">' + rows.map(renderEventRow).join("") + "</section>";
        }
        var pager = $("events-pager");
        pager.hidden = false;
        $("events-prev").disabled = ev.offset === 0;
        $("events-next").disabled =
          rows.length < ev.limit || (ev.total !== null && ev.offset + rows.length >= ev.total);
        $("events-page-info").textContent = rows.length
          ? "عرض " + fmtNum(ev.offset + 1) + "–" + fmtNum(ev.offset + rows.length) +
            (ev.total !== null ? " من " + fmtNum(ev.total) : "")
          : "";
      })
      .catch(function (err) {
        $("events-pager").hidden = true;
        sectionError("events-body", err, loadEvents);
      });
  }
  $("events-prev").addEventListener("click", function () {
    state.events.offset = Math.max(0, state.events.offset - state.events.limit);
    loadEvents();
  });
  $("events-next").addEventListener("click", function () {
    state.events.offset += state.events.limit;
    loadEvents();
  });

  /* ---------- إعدادات النظام: admin_get_settings / admin_update_settings ---------- */
  var SUGGESTED_SETTINGS = {
    trial_days: 14, expiry_message: "", support_phone: "",
    support_email: "", support_whatsapp: "", notify_before_days: 3
  };

  function normalizeSettings(data) {
    if (isObj(data) && isObj(data.settings)) return data.settings;
    if (Array.isArray(data)) {
      var obj = {};
      data.forEach(function (row) {
        if (isObj(row) && (row.key !== undefined || row.name !== undefined)) {
          obj[row.key !== undefined ? row.key : row.name] =
            row.value !== undefined ? row.value : row.val;
        }
      });
      return obj;
    }
    return isObj(data) ? data : {};
  }

  function settingInput(key, value) {
    var label = esc(fieldLabel(key));
    var k = esc(key);
    if (typeof value === "boolean") {
      return '<label class="field-check"><input type="checkbox" data-setting="' + k +
        '" data-type="boolean"' + (value ? " checked" : "") + "><span>" + label + "</span></label>";
    }
    if (typeof value === "number") {
      return '<label class="field"><span>' + label + '</span><input type="number" step="any" ' +
        'data-setting="' + k + '" data-type="number" value="' + esc(value) + '"></label>';
    }
    if (value !== null && typeof value === "object") {
      return '<label class="field full"><span>' + label + ' (JSON)</span>' +
        '<textarea dir="ltr" data-setting="' + k + '" data-type="json">' +
        esc(JSON.stringify(value, null, 2)) + "</textarea></label>";
    }
    var text = value === null || value === undefined ? "" : String(value);
    if (text.length > 80 || /message/.test(key)) {
      return '<label class="field full"><span>' + label + '</span>' +
        '<textarea data-setting="' + k + '" data-type="string">' + esc(text) + "</textarea></label>";
    }
    return '<label class="field"><span>' + label + '</span>' +
      '<input type="text" data-setting="' + k + '" data-type="string" value="' + esc(text) + '"></label>';
  }

  function loadSettings() {
    $("settings-body").innerHTML = loadingHtml("جارٍ جلب إعدادات النظام من الخادم…");
    return Api.rpc("admin_get_settings", {}).then(function (data) {
      state.loaded.settings = true;
      var settings = normalizeSettings(data);
      state.settings = settings;
      var keys = Object.keys(settings);
      var suggested = false;
      if (!keys.length) {
        /* الخادم لم يعد أي إعداد: نعرض حقول التصميم المعتمدة لتعبئتها أول مرة،
           مع تنبيه صريح أنها ستُرسل كما هي ويحسم الخادم قبولها. */
        settings = SUGGESTED_SETTINGS;
        keys = Object.keys(settings);
        suggested = true;
      }
      $("settings-body").innerHTML =
        '<section class="card"><h3>إعدادات النظام</h3>' +
        (suggested
          ? '<div class="notice notice-warn" style="margin-bottom:.8rem"><strong>لا إعدادات محفوظة على الخادم بعد.</strong>' +
            "<span>الحقول التالية هي إعدادات التصميم المعتمدة (مدة التجربة، رسالة الانتهاء، معلومات الدعم، التنبيه). " +
            "عدّلها ثم احفظ؛ الخادم وحده يحسم قبولها.</span></div>"
          : "") +
        '<form id="settings-form" class="form-grid" novalidate>' +
          keys.map(function (k) { return settingInput(k, settings[k]); }).join("") +
          '<div class="full"><button type="submit" class="btn btn-primary">حفظ الإعدادات</button></div>' +
        "</form>" +
        '<p class="muted small">الحفظ يرسل الإعدادات كاملة إلى الخادم عبر دالة إدارية، ويُسجَّل في سجل الإدارة.</p>' +
        "</section>";
      $("settings-form").addEventListener("submit", function (e) {
        e.preventDefault();
        saveSettings();
      });
    }).catch(function (err) {
      sectionError("settings-body", err, loadSettings);
    });
  }

  function collectSettings() {
    var out = {};
    var inputs = document.querySelectorAll("#settings-form [data-setting]");
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      var key = input.getAttribute("data-setting");
      var type = input.getAttribute("data-type");
      if (type === "boolean") {
        out[key] = input.checked;
      } else if (type === "number") {
        var n = Number(input.value);
        if (input.value.trim() === "" || !isFinite(n)) {
          return { error: "قيمة «" + fieldLabel(key) + "» يجب أن تكون رقماً صحيحاً." };
        }
        out[key] = n;
      } else if (type === "json") {
        try { out[key] = JSON.parse(input.value); }
        catch (e) { return { error: "قيمة «" + fieldLabel(key) + "» ليست JSON صالحاً." }; }
      } else {
        out[key] = input.value;
      }
    }
    return { value: out };
  }

  function saveSettings() {
    var collected = collectSettings();
    if (collected.error) { toast(collected.error, true); return; }
    var next = collected.value;
    var prev = state.settings || {};
    var changed = Object.keys(next).filter(function (k) {
      return JSON.stringify(prev[k]) !== JSON.stringify(next[k]);
    });
    if (!changed.length) { toast("لا تغييرات لحفظها."); return; }
    confirmAndRun({
      title: "تأكيد حفظ الإعدادات",
      lines: changed.map(function (k) {
        var v = next[k];
        return [fieldLabel(k), typeof v === "object" ? JSON.stringify(v) : String(v)];
      }),
      okLabel: "حفظ الإعدادات",
      run: function () {
        return Api.rpc("admin_update_settings", { p_settings: next });
      }
    }).then(function (result) {
      if (result === null) return;
      toast("تم حفظ إعدادات النظام بنجاح.");
      state.dirty.events = true;
      loadSettings();
    });
  }

  /* ---------- الدخول والتهيئة ---------- */
  function enterApp(stats) {
    var session = Api.loadSession();
    $("admin-email").textContent = session && session.user ? (session.user.email || "") : "";
    showView("app");
    showSection("dashboard");
    if (stats !== undefined) loadDashboard(stats);
  }

  /* التحقق من صلاحية المسؤول عبر admin_dashboard_stats قبل دخول اللوحة. */
  function verifyAdminThenEnter() {
    return Api.rpc("admin_dashboard_stats", {}).then(function (stats) {
      enterApp(stats);
    }).catch(function (err) {
      return Api.signOut().then(function () { throw err; });
    });
  }

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("login-email").value.trim();
    var password = $("login-password").value;
    var errBox = $("login-error");
    var submit = $("login-submit");
    errBox.hidden = true;
    if (!email || !password) {
      errBox.textContent = "أدخل البريد الإلكتروني وكلمة المرور.";
      errBox.hidden = false;
      return;
    }
    submit.disabled = true;
    submit.textContent = "جارٍ التحقق…";
    Api.signIn(email, password)
      .then(verifyAdminThenEnter)
      .then(function () { $("login-password").value = ""; })
      .catch(function (err) {
        errBox.textContent = (err && err.message) || "تعذر تسجيل الدخول. حاول من جديد.";
        errBox.hidden = false;
      })
      .then(function () {
        submit.disabled = false;
        submit.textContent = "تسجيل الدخول";
      });
  });

  $("otp-send").addEventListener("click", function () {
    var email = $("login-email").value.trim();
    var msg = $("otp-msg");
    var btn = $("otp-send");
    msg.hidden = true;
    if (!email) {
      msg.textContent = "اكتب بريدك الإلكتروني في الحقل أعلاه أولاً.";
      msg.className = "notice notice-error";
      msg.hidden = false;
      return;
    }
    btn.disabled = true;
    btn.textContent = "جارٍ الإرسال…";
    Api.requestOtp(email).then(function () {
      msg.textContent = "أُرسل رمز الدخول إلى بريدك. افتح الرسالة واكتب الرمز هنا (قد يصل خلال دقيقة، وتفقّد مجلد الرسائل غير المرغوبة).";
      msg.className = "notice notice-warn";
      msg.hidden = false;
    }).catch(function (err) {
      msg.textContent = (err && err.message) || "تعذر إرسال الرمز. تحقق من الإنترنت وحاول من جديد.";
      msg.className = "notice notice-error";
      msg.hidden = false;
    }).then(function () {
      btn.disabled = false;
      btn.textContent = "أرسل رمز الدخول إلى بريدي";
    });
  });

  $("otp-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("login-email").value.trim();
    var code = $("otp-code").value.trim();
    var msg = $("otp-msg");
    var submit = $("otp-submit");
    msg.hidden = true;
    if (!email || !code) {
      msg.textContent = "اكتب بريدك والرمز الذي وصلك بالبريد.";
      msg.className = "notice notice-error";
      msg.hidden = false;
      return;
    }
    submit.disabled = true;
    submit.textContent = "جارٍ التحقق…";
    Api.verifyOtp(email, code)
      .then(verifyAdminThenEnter)
      .then(function () { $("otp-code").value = ""; })
      .catch(function (err) {
        msg.textContent = (err && err.message) || "تعذر الدخول بالرمز. حاول من جديد.";
        msg.className = "notice notice-error";
        msg.hidden = false;
      })
      .then(function () {
        submit.disabled = false;
        submit.textContent = "دخول بالرمز";
      });
  });

  $("set-password-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var pw = $("new-password").value;
    var msg = $("set-password-msg");
    var submit = $("set-password-submit");
    msg.hidden = true;
    if (!pw || pw.length < 8) {
      msg.textContent = "كلمة المرور 8 أحرف على الأقل.";
      msg.className = "notice notice-error";
      msg.hidden = false;
      return;
    }
    submit.disabled = true;
    submit.textContent = "جارٍ الحفظ…";
    Api.setPassword(pw)
      .then(verifyAdminThenEnter)
      .then(function () { $("new-password").value = ""; })
      .catch(function (err) {
        msg.textContent = (err && err.message) || "تعذر حفظ كلمة المرور. اطلب رابطاً جديداً وحاول من جديد.";
        msg.className = "notice notice-error";
        msg.hidden = false;
      })
      .then(function () {
        submit.disabled = false;
        submit.textContent = "حفظ كلمة المرور والدخول";
      });
  });

  function init() {
    var problems = Api.configProblems();
    if (problems.length) {
      $("setup-missing").textContent = problems.join(" ");
      showView("setup");
      return;
    }
    var authType = Api.consumeAuthHash();
    if (authType === "invite" || authType === "recovery") {
      showView("login");
      $("set-password-form").hidden = false;
      return;
    }
    var session = Api.loadSession();
    if (!session) {
      showView("login");
      return;
    }
    /* جلسة محفوظة: ندخل ونعيد التحقق من الصلاحية بجلب الإحصاءات؛
       رفض الصلاحية أو انتهاء الجلسة يعيد لشاشة الدخول برسالة واضحة. */
    enterApp(undefined);
    loadDashboard();
  }

  init();
})();
