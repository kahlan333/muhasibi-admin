/* عميل Supabase خفيف عبر REST/Auth مباشرة بـ fetch القياسي — بلا مكتبات وبلا CDN.
   المفتاح العام (anon/publishable) فقط؛ لا service_role في المتصفح أبداً.
   الجلسة في sessionStorage (تُمسح بإغلاق التبويب) لا في localStorage. */
(function () {
  "use strict";

  var SESSION_KEY = "muhasibi_admin_session";

  function config() {
    var c = window.MUHASIBI_CONFIG || {};
    return {
      url: String(c.supabaseUrl || "").trim().replace(/\/+$/, ""),
      anonKey: String(c.supabaseAnonKey || "").trim()
    };
  }

  /* يعيد قائمة النواقص بالعربية، أو مصفوفة فارغة إن كان الضبط سليماً. */
  function configProblems() {
    var c = config();
    var problems = [];
    if (!c.url) {
      problems.push("رابط مشروع Supabase (supabaseUrl) فارغ في config.js.");
    } else {
      var parsed = null;
      try { parsed = new URL(c.url); } catch (e) { parsed = null; }
      if (!parsed) {
        problems.push("رابط مشروع Supabase (supabaseUrl) غير صالح.");
      } else if (parsed.protocol !== "https:" &&
                 !(parsed.protocol === "http:" &&
                   (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))) {
        problems.push("رابط مشروع Supabase يجب أن يبدأ بـ https.");
      } else if (/YOUR-PROJECT/i.test(c.url)) {
        problems.push("رابط مشروع Supabase ما زال قيمة المثال؛ ضع رابط مشروعك الحقيقي.");
      }
    }
    if (!c.anonKey) {
      problems.push("المفتاح العام (supabaseAnonKey) فارغ في config.js.");
    } else if (/YOUR-ANON/i.test(c.anonKey)) {
      problems.push("المفتاح العام ما زال قيمة المثال؛ ضع مفتاح مشروعك الحقيقي.");
    }
    return problems;
  }

  function ApiError(kind, message, status, serverCode) {
    this.kind = kind;           // network | auth | forbidden | server | config
    this.message = message;     // رسالة عربية جاهزة للعرض
    this.status = status || 0;
    this.serverCode = serverCode || "";
  }
  ApiError.prototype = Object.create(Error.prototype);

  /* ---- الجلسة ---- */
  function saveSession(data) {
    var session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at
        ? data.expires_at * 1000
        : Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: data.user ? { id: data.user.id, email: data.user.email || "" } : null
    };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* وضع خاص */ }
    return session;
  }

  function loadSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token || !s.refresh_token) return null;
      return s;
    } catch (e) { return null; }
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* تجاهل */ }
  }

  /* ---- طلبات HTTP ---- */
  function parseBody(text) {
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  function serverMessage(body) {
    if (!body || typeof body !== "object") return "";
    return String(body.message || body.msg || body.error_description || body.error || "");
  }

  function isForbidden(status, body) {
    if (status === 403) return true;
    var code = body && body.code ? String(body.code) : "";
    if (code === "42501" || code === "PGRST301") return true;
    var msg = serverMessage(body).toLowerCase();
    return /admin|not authorized|permission denied|forbidden|مسؤول|صلاحية/.test(msg);
  }

  function request(path, options) {
    var c = config();
    var opts = options || {};
    var headers = {
      "apikey": c.anonKey,
      "Content-Type": "application/json"
    };
    if (opts.token) headers["Authorization"] = "Bearer " + opts.token;
    return fetch(c.url + path, {
      method: opts.method || "POST",
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
    }).then(function (res) {
      return res.text().then(function (text) {
        var body = parseBody(text);
        if (res.ok) return body;
        var msg = serverMessage(body);
        if (res.status === 401) {
          throw new ApiError("auth", "انتهت الجلسة أو رُفضت بيانات الدخول. سجّل الدخول من جديد.", 401, body && body.code);
        }
        if (isForbidden(res.status, body)) {
          throw new ApiError("forbidden", "هذا الحساب ليس مسؤولاً، أو لا يملك صلاحية تنفيذ هذا الإجراء.", res.status, body && body.code);
        }
        if (res.status === 404) {
          throw new ApiError("server", "الدالة المطلوبة غير موجودة على الخادم (404). تأكد أن هجرات قاعدة البيانات مطبقة على المشروع.", 404, body && body.code);
        }
        throw new ApiError("server",
          "رفض الخادم الطلب" + (msg ? ": " + msg : " (رمز " + res.status + ")."),
          res.status, body && body.code);
      });
    }, function () {
      throw new ApiError("network", "تعذر الاتصال بالخادم. تحقق من الإنترنت ثم حاول من جديد.");
    });
  }

  /* ---- المصادقة ---- */
  function signIn(email, password) {
    return request("/auth/v1/token?grant_type=password", {
      body: { email: email, password: password }
    }).then(function (data) {
      if (!data || !data.access_token) {
        throw new ApiError("auth", "لم يُعد الخادم جلسة صالحة. حاول من جديد.");
      }
      return saveSession(data);
    }, function (err) {
      /* Supabase Auth يعيد 400 (invalid_credentials) لبيانات دخول خاطئة، لا 401. */
      if (err && (err.kind === "auth" || err.status === 400 || err.status === 422)) {
        throw new ApiError("auth", "بيانات الدخول غير صحيحة. تحقق من البريد وكلمة المرور.", err.status);
      }
      throw err;
    });
  }

  /* دخول برمز بريدي (OTP) — لا يعتمد على رابط إعادة توجيه، فيعمل من ملف محلي.
     create_user=false: لا إنشاء حسابات جديدة من اللوحة أبداً. */
  function requestOtp(email) {
    return request("/auth/v1/otp", {
      body: { email: email, create_user: false }
    }).then(function () { return true; });
  }

  function verifyOtp(email, token) {
    return request("/auth/v1/verify", {
      body: { type: "email", email: email, token: token }
    }).then(function (data) {
      if (!data || !data.access_token) {
        throw new ApiError("auth", "الرمز غير صحيح أو منتهٍ. اطلب رمزاً جديداً وحاول من جديد.");
      }
      return saveSession(data);
    }, function (err) {
      if (err && (err.status === 400 || err.status === 401 || err.status === 422)) {
        throw new ApiError("auth", "الرمز غير صحيح أو منتهٍ. اطلب رمزاً جديداً وحاول من جديد.", err.status);
      }
      throw err;
    });
  }

  /* رابط دعوة/استعادة من البريد: الجلسة تصل في #access_token=...&type=invite|recovery.
     نحفظها ونمسح الرابط فوراً حتى لا تبقى الرموز في شريط العنوان. */
  function consumeAuthHash() {
    var hash = window.location.hash || "";
    if (hash.indexOf("access_token=") === -1) return null;
    var params = {};
    hash.replace(/^#/, "").split("&").forEach(function (pair) {
      var i = pair.indexOf("=");
      if (i > 0) params[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
    });
    if (!params.access_token || !params.refresh_token) return null;
    saveSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
      expires_in: params.expires_in
    });
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch (e) { window.location.hash = ""; }
    return params.type || "magiclink";
  }

  function setPassword(password) {
    return ensureSession().then(function (session) {
      return request("/auth/v1/user", {
        method: "PUT", token: session.access_token, body: { password: password }
      });
    });
  }

  function refreshSession(session) {
    return request("/auth/v1/token?grant_type=refresh_token", {
      body: { refresh_token: session.refresh_token }
    }).then(function (data) {
      if (!data || !data.access_token) {
        throw new ApiError("auth", "انتهت الجلسة. سجّل الدخول من جديد.");
      }
      var next = saveSession(data);
      if (!next.user && session.user) next.user = session.user;
      return next;
    });
  }

  /* جلسة صالحة: تجدد تلقائياً قبل الانتهاء بدقيقة. */
  function ensureSession() {
    var session = loadSession();
    if (!session) return Promise.reject(new ApiError("auth", "انتهت الجلسة. سجّل الدخول من جديد."));
    if (session.expires_at && session.expires_at - Date.now() > 60000) {
      return Promise.resolve(session);
    }
    return refreshSession(session).catch(function (err) {
      clearSession();
      if (err && err.kind === "network") throw err;
      throw new ApiError("auth", "انتهت الجلسة. سجّل الدخول من جديد.");
    });
  }

  function signOut() {
    var session = loadSession();
    clearSession();
    if (!session) return Promise.resolve();
    /* إبطال على الخادم إن أمكن؛ الفشل لا يمنع الخروج المحلي. */
    return request("/auth/v1/logout", { token: session.access_token, body: {} })
      .then(function () {}, function () {});
  }

  /* ---- RPC: كل الدوال POST إلى /rest/v1/rpc/<name> وتعيد jsonb ---- */
  function rpc(name, params) {
    return ensureSession().then(function (session) {
      return request("/rest/v1/rpc/" + name, {
        token: session.access_token,
        body: params || {}
      });
    });
  }

  function newIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = Array.prototype.map.call(bytes, function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) +
           "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  }

  window.MuhasibiApi = {
    configProblems: configProblems,
    loadSession: loadSession,
    clearSession: clearSession,
    signIn: signIn,
    requestOtp: requestOtp,
    verifyOtp: verifyOtp,
    consumeAuthHash: consumeAuthHash,
    setPassword: setPassword,
    signOut: signOut,
    rpc: rpc,
    newIdempotencyKey: newIdempotencyKey,
    ApiError: ApiError
  };
})();
