(function () {
  "use strict";

  const FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbyMdvjsql-b18Q6reYpFnWQT1JnZsbliUB0uOLiJ1qbcUARGzRy_2UmHAtjd-cxjI13tg/exec";
  const META_PIXEL_ID = "1704782534399253";
  const BRAND_NAME = "Xalet";
  const BRAND_TAGLINE = "Tu chalet al día";
  const COOKIE_KEY = "xalet_cookie_consent";
  const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
  const PRIVACY_URL = "https://thebigw4lrus.github.io/xalet/privacidad";
  const PRIVACY_VERSION = "17 de diciembre de 2026";
  const ERR_FORM = "Revisa que hayas indicado tu nombre, un teléfono o email, tu municipio, la pregunta sobre el precio y la casilla de privacidad.";
  const ERR_FIELD = "Revisa este campo.";
  const ERR_NETWORK = "No hemos podido enviar tu solicitud. Revisa la conexión e inténtalo otra vez.";

  const brandLockup = BRAND_NAME + " · " + BRAND_TAGLINE;
  let marketingAllowed = false;

  function isMetaUrl(url) {
    try {
      const host = new URL(String(url), window.location.href).hostname.toLowerCase();
      return (
        host === "facebook.com" ||
        host.endsWith(".facebook.com") ||
        host === "facebook.net" ||
        host.endsWith(".facebook.net") ||
        host === "fbcdn.net" ||
        host.endsWith(".fbcdn.net") ||
        host === "meta.com" ||
        host.endsWith(".meta.com")
      );
    } catch (err) {
      return /facebook|fbcdn/i.test(String(url));
    }
  }

  function installMetaBlock() {
    if (window.__xaletMetaBlock) return;
    window.__xaletMetaBlock = true;
    try {
      installMetaBlockInner();
    } catch (err) {
      /* The form still works if a browser refuses a prototype patch. */
    }
  }

  function installMetaBlockInner() {

    const origFetch = window.fetch;
    if (typeof origFetch === "function") {
      window.fetch = function (input) {
        const url = typeof input === "string" ? input : input && input.url;
        if (!marketingAllowed && isMetaUrl(url)) {
          return Promise.reject(new TypeError("blocked"));
        }
        return origFetch.apply(window, arguments);
      };
    }

    const origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__xaletUrl = url;
      return origOpen.apply(this, arguments);
    };
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      if (!marketingAllowed && isMetaUrl(this.__xaletUrl)) return;
      return origSend.apply(this, arguments);
    };

    if (typeof navigator.sendBeacon === "function") {
      const origBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (url, data) {
        if (!marketingAllowed && isMetaUrl(url)) return false;
        return origBeacon(url, data);
      };
    }

    const origSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (!marketingAllowed && String(name).toLowerCase() === "src" && isMetaUrl(value)) {
        if (this instanceof HTMLScriptElement || this instanceof HTMLImageElement || this instanceof HTMLIFrameElement) {
          return;
        }
      }
      return origSetAttribute.apply(this, arguments);
    };

    ["HTMLScriptElement", "HTMLImageElement", "HTMLIFrameElement"].forEach(function (ctorName) {
      const proto = window[ctorName] && window[ctorName].prototype;
      if (!proto) return;
      const desc = Object.getOwnPropertyDescriptor(proto, "src");
      if (!desc || typeof desc.set !== "function") return;
      Object.defineProperty(proto, "src", {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (value) {
          if (!marketingAllowed && isMetaUrl(value)) return;
          return desc.set.call(this, value);
        },
      });
    });
  }

  installMetaBlock();

  document.querySelectorAll(".brand-tagline").forEach(function (el) {
    el.textContent = BRAND_TAGLINE;
  });

  const page = document.body.getAttribute("data-page");
  if (page === "privacidad") {
    document.title = "Política de privacidad · " + brandLockup;
  } else if (page === "cookies") {
    document.title = "Política de cookies · " + brandLockup;
  } else if (page === "aviso-legal") {
    document.title = "Aviso legal · " + brandLockup;
  }

  const banner = document.getElementById("cookie-banner");

  function pixelConfigured() {
    return META_PIXEL_ID.length > 0;
  }

  function loadPixel() {
    if (!marketingAllowed || !pixelConfigured()) return;
    if (window.fbq && window.fbq.__xaletReady) {
      window.fbq("track", "PageView");
      return;
    }
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq && f.fbq.__xaletReady) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = !0;
      n.version = "2.0";
      n.queue = [];
      n.__xaletReady = true;
      t = b.createElement(e);
      t.async = !0;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", META_PIXEL_ID);
    window.fbq("track", "PageView");
  }

  function stopPixel() {
    marketingAllowed = false;
    document.querySelectorAll('script[src*="facebook"]').forEach(function (node) {
      node.remove();
    });
    window.fbq = function () {};
    window.fbq.queue = [];
    window.fbq.__xaletReady = false;
  }

  function trackLead() {
    if (!marketingAllowed || consentValue() !== "accepted" || !window.fbq || !window.fbq.__xaletReady) return;
    window.fbq("track", "Lead");
  }

  function readCookie(name) {
    const prefix = name + "=";
    const parts = document.cookie.split(";");
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i].trim();
      if (part.indexOf(prefix) === 0) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
    return null;
  }

  function writeCookie(name, value, maxAge) {
    document.cookie =
      name + "=" + encodeURIComponent(value) + "; Max-Age=" + maxAge + "; Path=/; SameSite=Lax";
  }

  function expireCookie(name) {
    ["/", "/xalet", "/xalet/"].forEach(function (path) {
      document.cookie = name + "=; Max-Age=0; Path=" + path + "; SameSite=Lax";
    });
  }

  function consentValue() {
    try {
      const fromStorage = localStorage.getItem(COOKIE_KEY);
      if (fromStorage) return fromStorage;
    } catch (err) {
      /* private mode */
    }
    return readCookie(COOKIE_KEY);
  }

  function clearMarketingCookies() {
    ["_fbp", "_fbc", "fr"].forEach(expireCookie);
  }

  function updateCookieConfigUI(value) {
    let text = "";
    if (value === "accepted") text = "Tu elección actual: cookies de marketing aceptadas.";
    else if (value === "rejected") text = "Tu elección actual: cookies de marketing rechazadas.";
    document.querySelectorAll("[data-cookie-status]").forEach(function (status) {
      if (!text) {
        status.hidden = true;
        status.textContent = "";
        return;
      }
      status.hidden = false;
      status.textContent = text;
    });
  }

  function setBannerVisible(visible) {
    if (!banner) return;
    banner.hidden = !visible;
    document.body.classList.toggle("has-cookie-banner", visible);
    if (!visible) {
      document.body.style.paddingBottom = "";
      return;
    }
    document.body.style.paddingBottom = banner.offsetHeight + "px";
  }

  window.addEventListener("resize", function () {
    if (!banner || banner.hidden) return;
    const next = banner.offsetHeight + "px";
    if (document.body.style.paddingBottom !== next) document.body.style.paddingBottom = next;
  });

  function setConsent(value) {
    try {
      localStorage.setItem(COOKIE_KEY, value);
    } catch (err) {
      /* private mode */
    }
    try {
      writeCookie(COOKIE_KEY, value, COOKIE_MAX_AGE);
    } catch (err) {
      /* ignore */
    }
    setBannerVisible(false);
    if (value === "accepted") {
      marketingAllowed = true;
      loadPixel();
    } else {
      stopPixel();
      clearMarketingCookies();
    }
    updateCookieConfigUI(value);
  }

  const stored = consentValue();
  if (stored === "accepted") {
    marketingAllowed = true;
    loadPixel();
    setBannerVisible(false);
  } else if (stored === "rejected") {
    stopPixel();
    clearMarketingCookies();
    setBannerVisible(false);
  } else {
    setBannerVisible(true);
  }
  updateCookieConfigUI(stored);

  document.querySelectorAll("[data-cookie]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setConsent(btn.getAttribute("data-cookie"));
    });
  });

  document.querySelectorAll("[data-cookie-settings]").forEach(function (link) {
    link.addEventListener("click", function (ev) {
      if (!banner) return;
      ev.preventDefault();
      updateCookieConfigUI(consentValue());
      setBannerVisible(true);
      banner.focus();
    });
  });

  const header = document.querySelector(".site-header");
  if (header) {
    const onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 4);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  const form = document.getElementById("estudio");
  if (!form) return;

  const confirmation = document.getElementById("confirmacion");
  const formError = document.getElementById("form-error");
  const marcaWrap = document.getElementById("marca-caldera-wrap");
  const marcaInput = document.getElementById("marca_caldera");
  const calderaBox = form.querySelector('input[name="equipamiento_chalet"][value="Caldera de gas"]');
  const consentBox = form.elements.consentimiento;
  const consentTimeInput = form.elements.consentimiento_fecha_hora;
  const privacyUrlInput = form.elements.privacidad_url;
  const submitBtn = document.getElementById("submit-btn");
  let sending = false;

  function formatMadrid(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = function (type) {
      const part = parts.find(function (item) {
        return item.type === type;
      });
      return part ? part.value : "00";
    };
    return get("year") + "-" + get("month") + "-" + get("day") + " " + get("hour") + ":" + get("minute") + ":" + get("second");
  }

  function privacyPolicyUrl() {
    return PRIVACY_URL + " · " + PRIVACY_VERSION;
  }

  if (privacyUrlInput) privacyUrlInput.value = privacyPolicyUrl();

  function fillUtms() {
    const params = new URLSearchParams(window.location.search);
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (key) {
      const input = form.elements[key];
      if (input) input.value = params.get(key) || "";
    });
    const pagina = form.elements.pagina;
    if (pagina) pagina.value = window.location.href;
  }
  fillUtms();

  function fieldRoot(name) {
    return form.querySelector('[data-field="' + name + '"]');
  }

  function clearError(root) {
    if (!root) return;
    root.classList.remove("is-invalid");
    const err = root.querySelector(":scope > .error");
    if (err) {
      err.hidden = true;
      err.textContent = "";
    }
    root.querySelectorAll("[aria-invalid]").forEach(function (control) {
      control.removeAttribute("aria-invalid");
      control.removeAttribute("aria-describedby");
    });
  }

  function showError(name) {
    const root = fieldRoot(name);
    if (!root) return null;
    root.classList.add("is-invalid");
    const err = root.querySelector(":scope > .error");
    if (err) {
      if (!err.id) err.id = "error-" + name;
      err.textContent = ERR_FIELD;
      err.hidden = false;
    }
    const control =
      root.querySelector("input[type='text'], input[type='checkbox'], select") ||
      root.querySelector("input");
    if (control && err) {
      control.setAttribute("aria-invalid", "true");
      control.setAttribute("aria-describedby", err.id);
    }
    return control;
  }

  function selectedRadio(name) {
    const inputs = form.querySelectorAll('input[type="radio"][name="' + name + '"]');
    for (let i = 0; i < inputs.length; i += 1) {
      if (inputs[i].checked) return inputs[i].value;
    }
    return "";
  }

  function checkedJoin(name) {
    const inputs = form.querySelectorAll('input[type="checkbox"][name="' + name + '"]');
    const values = [];
    inputs.forEach(function (input) {
      if (input.checked) values.push(input.value);
    });
    return values.join(", ");
  }

  function textValue(name) {
    const el = form.querySelector('[name="' + name + '"]');
    if (!el || el.type === "radio" || el.type === "checkbox") return "";
    return (el.value || "").trim();
  }

  function toggleMarca() {
    const show = !!(calderaBox && calderaBox.checked);
    if (!marcaWrap || !marcaInput) return;
    marcaWrap.hidden = !show;
    if (!show) marcaInput.value = "";
  }

  if (calderaBox) calderaBox.addEventListener("change", toggleMarca);
  toggleMarca();

  form.addEventListener("input", function (ev) {
    const root = ev.target.closest("[data-field]");
    if (root) clearError(root);
  });
  form.addEventListener("change", function (ev) {
    const root = ev.target.closest("[data-field]");
    if (root) clearError(root);
    if (ev.target === calderaBox) toggleMarca();
  });

  function validate() {
    let firstInvalid = null;
    const checks = [
      ["nombre", textValue("nombre")],
      ["contacto", textValue("contacto")],
      ["municipio", textValue("municipio")],
      ["horquilla_precio", selectedRadio("horquilla_precio")],
      ["consentimiento", consentBox && consentBox.checked ? "sí" : ""],
    ];
    checks.forEach(function (pair) {
      clearError(fieldRoot(pair[0]));
    });
    checks.forEach(function (pair) {
      if (pair[1]) return;
      const control = showError(pair[0]);
      if (!firstInvalid) firstInvalid = control;
    });
    const invalid = checks.some(function (pair) {
      return !pair[1];
    });
    if (invalid) {
      if (formError) {
        formError.hidden = false;
        formError.textContent = ERR_FORM;
      }
      if (firstInvalid) firstInvalid.focus();
      return false;
    }
    if (formError) {
      formError.hidden = true;
      formError.textContent = "";
    }
    return true;
  }

  function payloadFromForm() {
    const consentGiven = !!(consentBox && consentBox.checked);
    const consentAt = consentGiven ? formatMadrid(new Date()) : "";
    if (consentTimeInput) consentTimeInput.value = consentAt;
    if (privacyUrlInput) privacyUrlInput.value = privacyPolicyUrl();
    const calderaOn = !!(calderaBox && calderaBox.checked);
    return {
      nombre: textValue("nombre"),
      contacto: textValue("contacto"),
      municipio: textValue("municipio"),
      equipamiento_chalet: checkedJoin("equipamiento_chalet"),
      marca_caldera: calderaOn ? textValue("marca_caldera") : "",
      horquilla_precio: selectedRadio("horquilla_precio"),
      consentimiento: consentGiven ? "sí" : "",
      consentimiento_fecha_hora: consentAt,
      privacidad_url: privacyPolicyUrl(),
      utm_source: (form.elements.utm_source && form.elements.utm_source.value) || "",
      utm_medium: (form.elements.utm_medium && form.elements.utm_medium.value) || "",
      utm_campaign: (form.elements.utm_campaign && form.elements.utm_campaign.value) || "",
      utm_content: (form.elements.utm_content && form.elements.utm_content.value) || "",
      utm_term: (form.elements.utm_term && form.elements.utm_term.value) || "",
      pagina: (form.elements.pagina && form.elements.pagina.value) || "",
      website: (form.elements.website && form.elements.website.value) || "",
    };
  }

  function showConfirmation() {
    if (confirmation) {
      confirmation.hidden = false;
      confirmation.focus();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      confirmation.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
    form.hidden = true;
  }

  function showNetworkError() {
    if (formError) {
      formError.hidden = false;
      formError.textContent = ERR_NETWORK;
    }
    if (submitBtn) submitBtn.disabled = false;
    sending = false;
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (sending) return;
    if (!validate()) return;

    const payload = payloadFromForm();
    sending = true;
    if (submitBtn) submitBtn.disabled = true;

    const finish = function () {
      trackLead();
      showConfirmation();
    };

    const body = new URLSearchParams();
    Object.keys(payload).forEach(function (key) {
      body.append(key, payload[key]);
    });

    fetch(FORM_ENDPOINT, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: body.toString(),
    })
      .then(finish)
      .catch(function () {
        showNetworkError();
      });
  });
})();
