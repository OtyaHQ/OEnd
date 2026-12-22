import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Run the real browser functions against a minimal DOM and controlled fetch.
const source = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const functions = source.slice(source.indexOf("function element"), source.indexOf('const root = document.getElementById("app")'));

class Node {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attributes = {};
    this.handlers = {};
    this.disabled = false;
    this.value = "";
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, callback) { this.handlers[name] = callback; }
  querySelectorAll(selector) {
    const tags = selector.split(",").map(tag => tag.trim());
    return this.children.flatMap(child => [
      ...(tags.includes(child.tagName) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  focus() { this.focused = true; }
}

function browser(fetch) {
  const root = new Node("div");
  const context = vm.createContext({
    document: { createElement: tag => new Node(tag) },
    fetch,
    AbortSignal,
    location: { reload() {} },
  });
  vm.runInContext(functions, context);
  return { root, context };
}

function formIn(root) { return root.querySelectorAll("form")[0]; }
function submit(form) { return form.handlers.submit({ preventDefault() {} }); }
const reply = body => ({ ok: true, status: 200, json: async () => body });

test("OTP request is single-flight and advances only with the submitted email", async () => {
  let resolveRequest;
  const requests = [];
  const { root, context } = browser((path, options) => {
    requests.push({ path, options });
    return new Promise(resolve => { resolveRequest = resolve; });
  });
  context.renderSignIn(root, {});
  const form = formIn(root);
  const email = form.querySelectorAll("input")[0];
  email.value = " Staff@Example.com ";
  const pending = submit(form);
  await submit(form);
  assert.equal(requests.length, 1);
  assert.equal(form.attributes["aria-busy"], "true");
  assert.equal(email.disabled, true);
  assert.equal(JSON.parse(requests[0].options.body).email, "staff@example.com");
  email.value = "different@example.com";
  resolveRequest(reply({ ok: true }));
  await pending;
  const verify = formIn(root);
  const [verifiedEmail, code] = verify.querySelectorAll("input");
  assert.equal(verifiedEmail.value, "staff@example.com");
  assert.equal(code.focused, true);
  assert.notEqual(verify, form);
});

test("malformed success response cannot advance sign-in and releases controls", async () => {
  for (const body of [{}, null, []]) {
    const { root, context } = browser(async () => reply(body));
    context.renderSignIn(root, {});
    const form = formIn(root);
    form.querySelectorAll("input")[0].value = "staff@example.com";
    await submit(form);
    assert.equal(formIn(root), form);
    assert.equal(root.querySelectorAll("input").length, 1);
    assert.equal(form.attributes["aria-busy"], undefined);
    assert.ok(form.querySelectorAll("input, button").every(field => !field.disabled));
  }
});

test("verification requires explicit acknowledgement and prevents changing email during the request", async () => {
  const requests = [];
  let complete;
  const { root, context } = browser((path, options) => {
    requests.push(path);
    return new Promise(resolve => { complete = resolve; });
  });
  context.renderSignIn(root, {}, { step: "verify", email: "staff@example.com" });
  const form = formIn(root);
  form.querySelectorAll("input")[1].value = "A1234";
  const pending = submit(form);
  assert.ok(form.querySelectorAll("button").every(field => field.disabled));
  await submit(form);
  complete(reply({}));
  await pending;
  assert.deepEqual(requests, ["/api/auth/otp/verify"]);
  assert.equal(formIn(root), form);
  assert.ok(form.querySelectorAll("button").every(field => !field.disabled));
});

test("an incomplete authenticated session is not treated as signed out", async () => {
  const { root, context } = browser(async () => reply({ ok: true, authenticated: true }));
  await context.loadSession(root, {});
  assert.equal(formIn(root), undefined);
  assert.equal(root.querySelectorAll("h1")[0].textContent, "OPoint services are unavailable");
});

test("two-step verification is progressive and preserves the pending email code", async () => {
  const requests = [];
  const { root, context } = browser(async (path, options) => {
    requests.push({path, body: JSON.parse(options.body)});
    return {ok:false,status:403,json:async()=>({code: requests.length === 1 ? "TWO_FACTOR_REQUIRED" : "TWO_FACTOR_INVALID"})};
  });
  context.renderSignIn(root, {}, {step:"verify",email:"staff@example.com"});
  let form = formIn(root);
  assert.equal(form.querySelectorAll("input").length, 2);
  form.querySelectorAll("input")[1].value = "A1234";
  await submit(form);
  form = formIn(root);
  const [, code, totp] = form.querySelectorAll("input");
  assert.equal(code.value, "A1234");
  assert.equal(totp.focused, true);
  totp.value = "123456";
  await submit(form);
  assert.equal(formIn(root).querySelectorAll("input")[1].value, "A1234");
  assert.deepEqual(requests.map(r=>r.path), ["/api/auth/otp/verify", "/api/auth/otp/verify"]);
  assert.deepEqual(requests[1].body, {email:"staff@example.com",code:"A1234",totp_code:"123456"});
});

test("requesting a new code requires an explicit subsequent submit", () => {
  const { root, context } = browser(() => { throw new Error("unexpected request"); });
  context.renderSignIn(root, {}, {step:"verify",email:"staff@example.com"});
  formIn(root).querySelectorAll("button").find(b=>b.textContent==="Request a new email code").handlers.click();
  assert.equal(formIn(root).querySelectorAll("input").length, 1);
  assert.equal(formIn(root).querySelectorAll("input")[0].value, "staff@example.com");
});
