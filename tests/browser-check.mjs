import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { startServer } from "./serve.mjs";

const ENDPOINT = "https://script.google.com/macros/s/AKfycbyMdvjsql-b18Q6reYpFnWQT1JnZsbliUB0uOLiJ1qbcUARGzRy_2UmHAtjd-cxjI13tg/exec";
const shots = "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });

const server = await startServer(0);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const failures = [];

function check(name, fn) {
  return fn().then(
    () => console.log("ok  " + name),
    (err) => {
      failures.push(name + ": " + err.message);
      console.error("FAIL " + name + "\n" + err.stack);
    }
  );
}

function isMeta(url) {
  return /facebook|fbcdn|meta\.com/i.test(url);
}

async function openPage(contextOptions = {}) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on("pageerror", (err) => {
    throw err;
  });
  const meta = [];
  const posts = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (isMeta(url)) {
      meta.push({ url, body: route.request().postData() || "" });
      return route.fulfill({ status: 200, contentType: "application/javascript", body: "/* stub */" });
    }
    if (url.startsWith("https://script.google.com/")) {
      posts.push({ url, body: route.request().postData() || "" });
      return route.fulfill({ status: 200, contentType: "text/plain", body: "ok" });
    }
    return route.continue();
  });
  return { context, page, meta, posts };
}

async function noMetaLeak(page, meta, label) {
  let leaked = false;
  try {
    await page.waitForRequest((req) => isMeta(req.url()), { timeout: 600 });
    leaked = true;
  } catch (err) {
    leaked = false;
  }
  assert.equal(leaked, false, label + " issued a Meta request");
  assert.equal(meta.length, 0, label + " recorded Meta traffic");
  const scripts = await page.$$eval("script", (els) => els.map((el) => el.src).filter(Boolean));
  assert.equal(scripts.some((src) => isMeta(src)), false, label + " injected a Meta script");
  const probe = await page.evaluate(async () => {
    let metaBlocked = false;
    let sameOriginOk = false;
    try {
      await fetch("https://connect.facebook.net/en_US/fbevents.js");
    } catch (err) {
      metaBlocked = true;
    }
    try {
      const response = await fetch(location.origin + "/styles.css");
      sameOriginOk = response.ok;
    } catch (err) {
      sameOriginOk = false;
    }
    return { metaBlocked, sameOriginOk };
  });
  assert.equal(probe.metaBlocked, true, label + " allowed a fetch to Meta");
  assert.equal(probe.sameOriginOk, true, label + " broke ordinary fetches");
  assert.equal(meta.length, 0, label + " recorded Meta traffic after the probe");
}

function madridStamp(date) {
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
  const get = (type) => parts.find((part) => part.type === type).value;
  return get("year") + "-" + get("month") + "-" + get("day") + " " + get("hour") + ":" + get("minute") + ":" + get("second");
}

function stampToUtc(stamp) {
  const match = stamp.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  assert.ok(match, stamp);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]));
}

try {
  await check("banner blocks Meta until Aceptar", async () => {
    const { context, page, meta } = await openPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    await page.screenshot({ path: shots + "/desktop-hero.png", fullPage: false });
    assert.equal(await page.locator("#cookie-banner").isVisible(), true);
    const buttons = page.locator("#cookie-banner .btn-cookie");
    assert.equal(await buttons.count(), 2);
    assert.equal((await buttons.nth(0).innerText()).trim(), "Aceptar");
    assert.equal((await buttons.nth(1).innerText()).trim(), "Rechazar");
    const metrics = await buttons.evaluateAll((els) =>
      els.map((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return {
          w: Math.round(box.width),
          h: Math.round(box.height),
          bg: style.backgroundColor,
          color: style.color,
          weight: style.fontWeight,
          size: style.fontSize,
          border: style.borderTopWidth + " " + style.borderTopStyle + " " + style.borderTopColor,
          pad: style.padding,
        };
      })
    );
    assert.deepEqual(metrics[0], metrics[1]);
    assert.equal(await page.locator("#consentimiento").isChecked(), false);
    await noMetaLeak(page, meta, "ignored banner");
    await context.close();
  });

  await check("Rechazar keeps Meta blocked and can be revoked later", async () => {
    const { context, page, meta } = await openPage({ viewport: { width: 390, height: 844 } });
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    await page.screenshot({ path: shots + "/mobile-top.png", fullPage: false });
    await page.locator('#cookie-banner [data-cookie="rejected"]').click();
    assert.equal(await page.locator("#cookie-banner").isVisible(), false);
    await noMetaLeak(page, meta, "after Rechazar");
    await page.locator("[data-cookie-settings]").click();
    assert.equal(await page.locator("#cookie-banner").isVisible(), true);
    assert.match(await page.locator("#cookie-banner [data-cookie-status]").innerText(), /rechazadas/);
    const stored = await page.evaluate(() => localStorage.getItem("xalet_cookie_consent"));
    assert.equal(stored, "rejected");
    await context.close();
  });

  await check("stored rejection never calls Meta", async () => {
    const { context, page, meta } = await openPage();
    await context.addInitScript(() => localStorage.setItem("xalet_cookie_consent", "rejected"));
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    assert.equal(await page.locator("#cookie-banner").isVisible(), false);
    await noMetaLeak(page, meta, "stored rejection");
    await context.close();
  });

  await check("Aceptar loads the pixel without form data", async () => {
    const { context, page, meta } = await openPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    const reqPromise = page.waitForRequest((req) => req.url().includes("fbevents.js"));
    await page.locator('#cookie-banner [data-cookie="accepted"]').click();
    const req = await reqPromise;
    assert.match(req.url(), /connect\.facebook\.net\/en_US\/fbevents\.js/);
    const queue = await page.evaluate(() => {
      if (!window.fbq || !window.fbq.queue) return [];
      return window.fbq.queue.map((args) =>
        Array.from(args).map((value) => (typeof value === "string" ? value : JSON.stringify(value)))
      );
    });
    const init = queue.find((call) => call[0] === "init");
    assert.ok(init, "pixel init was not queued");
    assert.deepEqual(init, ["init", "1704782534399253"]);
    const blob = JSON.stringify(queue) + meta.map((hit) => hit.url + hit.body).join("\n");
    assert.equal(blob.includes("@"), false);
    assert.equal(/fbq\([^)]*em|ph|external_id/.test(blob), false);
    await context.close();
  });

  await check("form validation, conditional field and mocked payload", async () => {
    const { context, page, meta, posts } = await openPage({ viewport: { width: 1280, height: 1100 } });
    const query = "/?utm_source=meta&utm_medium=cpc&utm_campaign=piloto&utm_content=hero&utm_term=chalet";
    await page.goto(server.url + query, { waitUntil: "networkidle" });
    await page.locator('#cookie-banner [data-cookie="rejected"]').click();

    assert.equal(await page.locator("#marca-caldera-wrap").isVisible(), false);
    await page.locator('input[value="Caldera de gas"]').check();
    assert.equal(await page.locator("#marca-caldera-wrap").isVisible(), true);
    await page.locator("#marca_caldera").fill("Vaillant");
    await page.locator('input[value="Caldera de gas"]').uncheck();
    assert.equal(await page.locator("#marca-caldera-wrap").isVisible(), false);
    assert.equal(await page.locator("#marca_caldera").inputValue(), "");

    await page.locator("#submit-btn").click();
    await page.locator("#form-error").waitFor({ state: "visible" });
    assert.match(
      await page.locator("#form-error").innerText(),
      /Revisa que hayas indicado tu nombre, un teléfono o email, tu municipio, la pregunta sobre el precio y la casilla de privacidad/
    );
    assert.equal(posts.length, 0);
    assert.equal(await page.locator("#consentimiento").isChecked(), false);

    await page.locator("#nombre").fill("Ana Pérez");
    await page.locator("#contacto").fill("qa.xalet.piloto@example.com");
    await page.locator("#municipio").selectOption("Brunete");
    await page.locator('input[value="Caldera de gas"]').check();
    await page.locator("#marca_caldera").fill("Vaillant");
    await page.locator('input[value="Placas solares"]').check();
    await page.locator('input[value="Riego automático"]').check();
    await page.locator('input[value="Sí, me encaja"]').check();
    await page.locator("#consentimiento").check();
    await page.screenshot({ path: shots + "/desktop-form.png", fullPage: false });
    await page.locator("#submit-btn").click();
    await page.locator("#confirmacion").waitFor({ state: "visible" });
    assert.match(await page.locator("#confirmacion").innerText(), /¡Solicitud recibida!/);
    assert.match(await page.locator("#confirmacion").innerText(), /Ya estás en la lista de espera de Xalet/);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].url, ENDPOINT);
    const payload = Object.fromEntries(new URLSearchParams(posts[0].body));
    assert.equal(payload.nombre, "Ana Pérez");
    assert.equal(payload.contacto, "qa.xalet.piloto@example.com");
    assert.equal(payload.municipio, "Brunete");
    assert.equal(payload.equipamiento_chalet, "Caldera de gas, Placas solares, Riego automático");
    assert.equal(payload.marca_caldera, "Vaillant");
    assert.equal(payload.horquilla_precio, "Sí, me encaja");
    assert.equal(payload.consentimiento, "sí");
    assert.match(payload.consentimiento_fecha_hora, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.equal(payload.privacidad_url, "https://thebigw4lrus.github.io/xalet/privacidad · 17 de diciembre de 2026");
    assert.equal(payload.utm_source, "meta");
    assert.equal(payload.utm_medium, "cpc");
    assert.equal(payload.utm_campaign, "piloto");
    assert.equal(payload.utm_content, "hero");
    assert.equal(payload.utm_term, "chalet");
    assert.equal(payload.pagina, server.url + query);
    assert.equal(payload.website, "");
    assert.ok(
      Math.abs(stampToUtc(payload.consentimiento_fecha_hora) - stampToUtc(madridStamp(new Date()))) < 120000,
      payload.consentimiento_fecha_hora
    );
    const traffic = JSON.stringify(meta);
    assert.equal(traffic.includes("qa.xalet.piloto@example.com"), false);
    assert.equal(traffic.includes("Vaillant"), false);
    await noMetaLeak(page, meta, "submit after Rechazar");
    const firstLayer = await page.locator(".capa-informativa").innerText();
    assert.match(firstLayer, /Información básica sobre protección de datos/);
    assert.match(firstLayer, /Sevilla la Nueva \(Madrid\)/);
    await context.close();
  });

  await check("mobile layout, savings copy and legal routes", async () => {
    const { context, page } = await openPage({ viewport: { width: 390, height: 844 } });
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    await page.locator('#cookie-banner [data-cookie="rejected"]').click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow < 2, "mobile horizontal overflow " + overflow);
    const text = await page.locator("body").innerText();
    assert.match(text, /hasta un 20\s*% en gas/i);
    assert.match(text, /hasta un 10\s*%/);
    assert.match(text, /hasta un 20\s*% en agua/);
    assert.match(text, /no constituye una garantía contractual de ahorro/);
    assert.equal(/garantizado/.test(text), false);
    await page.screenshot({ path: shots + "/mobile-savings.png", fullPage: false });
    await page.locator("#donde-ahorras").scrollIntoViewIfNeeded();
    await page.screenshot({ path: shots + "/mobile-donde-ahorras.png" });
    await page.locator("#formulario").scrollIntoViewIfNeeded();
    await page.screenshot({ path: shots + "/mobile-form.png" });

    await page.locator('footer a[href="aviso-legal.html"]').click();
    await page.waitForURL("**/aviso-legal.html");
    assert.match(await page.locator("h1").innerText(), /Aviso legal/);
    assert.match(await page.locator(".legal-date").innerText(), /17 de diciembre de 2026/);
    assert.match(await page.locator("article").innerText(), /Sevilla la Nueva \(Madrid\)/);
    assert.equal(/NIF/.test(await page.locator("article").innerText()), false);

    for (const [path, heading] of [
      ["/privacidad", "Política de privacidad"],
      ["/cookies", "Política de cookies"],
      ["/aviso-legal", "Aviso legal"],
    ]) {
      const response = await page.goto(server.url + path, { waitUntil: "networkidle" });
      assert.equal(response.status(), 200, path);
      assert.match(await page.locator("h1").innerText(), new RegExp(heading));
      assert.match(await page.locator(".legal-date").innerText(), /17 de diciembre de 2026/);
      if (path === "/cookies") {
        const manage = page.locator("#configurar .btn-cookie");
        assert.equal(await manage.count(), 2, path);
        const manageMetrics = await manage.evaluateAll((els) =>
          els.map((el) => {
            const box = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return { w: Math.round(box.width), h: Math.round(box.height), bg: style.backgroundColor, color: style.color };
          })
        );
        assert.deepEqual(manageMetrics[0], manageMetrics[1]);
      }
    }
    await page.goto(server.url + "/cookies", { waitUntil: "networkidle" });
    await page.screenshot({ path: shots + "/mobile-cookies.png", fullPage: false });
    await context.close();
  });

  await check("desktop has no horizontal overflow", async () => {
    const { context, page } = await openPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(server.url + "/", { waitUntil: "networkidle" });
    await page.locator('#cookie-banner [data-cookie="rejected"]').click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow < 2, "desktop horizontal overflow " + overflow);
    await page.locator("#precios").scrollIntoViewIfNeeded();
    await page.screenshot({ path: shots + "/desktop-prices.png" });
    await context.close();
  });
} finally {
  await browser.close();
  await server.close();
}

if (failures.length) {
  console.error("\n" + failures.length + " failed");
  process.exit(1);
}
console.log("\nbrowser checks ok");
