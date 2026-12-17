import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "node_modules" || name === "tests") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(html|js|css)$/.test(name)) files.push(path);
  }
}
walk(root);

const corpus = files.map((path) => ({ path, text: readFileSync(path, "utf8") })).filter((file) => !file.path.endsWith("favicon.ico"));
const all = corpus.map((file) => file.text).join("\n");

const forbidden = [
  "Notas técnicas internas",
  "NO PUBLICAR",
  "Advanced Matching",
  "advanced matching",
  "domicilio postal",
  "domicilio fiscal",
  "21 de noviembre",
  "REPLACE_WITH",
  "AKfycbxX0dqbYwEMjxNFf0gDGpAxu4U7Z-ZJ4lecOwaFLbG0-62EQnhCr_uJqeKdpqiUQZcxfA",
  "Apúntate a la lista",
  "desde 59",
];
for (const phrase of forbidden) {
  assert.equal(all.includes(phrase), false, "forbidden phrase published: " + phrase);
}
assert.equal(/\bNIF\b/.test(all), false, "NIF must not be published");
assert.equal(/\bCalle\b/.test(all), false, "street address must not be published");

const required = [
  "AKfycbyMdvjsql-b18Q6reYpFnWQT1JnZsbliUB0uOLiJ1qbcUARGzRy_2UmHAtjd-cxjI13tg",
  "1704782534399253",
  "17 de diciembre de 2026",
  "consentimiento_fecha_hora",
  "privacidad_url",
  "equipamiento_chalet",
  "marca_caldera",
  "horquilla_precio",
  "utm_term",
  "He leído y acepto la",
  "Información básica sobre protección de datos",
  "Configurar cookies",
  "Sevilla la Nueva (Madrid)",
  "Hasta un 20",
  "Hasta un 10",
  "Sí, me encaja",
  "Me interesa, pero depende del ahorro que me salga en el estudio",
  "Ahora mismo se me va de presupuesto",
  "Otro municipio cercano",
  "¡Solicitud recibida!",
  "Revisa que hayas indicado tu nombre",
  "No te cobramos nada. Sin compromiso de compra.",
];
for (const phrase of required) {
  assert.equal(all.includes(phrase), true, "missing required phrase: " + phrase);
}

const index = readFileSync(join(root, "index.html"), "utf8");
assert.equal(index.includes("connect.facebook.net"), false, "pixel script must not be in the HTML");
assert.equal(index.includes("fbq"), false, "fbq must not be in the HTML");
assert.equal(/id="consentimiento"[^>]*checked/.test(index), false, "consent checkbox must not be prechecked");
assert.equal(index.includes('value="sí"'), true);

const app = readFileSync(join(root, "app.js"), "utf8");
assert.match(app, /fbq\("init", META_PIXEL_ID\)/);
assert.equal(/fbq\(\s*"init"\s*,\s*META_PIXEL_ID\s*,/.test(app), false, "init must not receive user data");
assert.equal(app.includes("em:") || app.includes("ph:"), false);

console.log("static checks ok (" + files.length + " files)");
