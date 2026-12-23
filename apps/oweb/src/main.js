import { readPublicConfig } from "./config.js";

function element(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createHeader() {
  const header = element("header", "site-header");
  const brand = element("a", "brand", "Atlas");
  brand.href = "#top";
  brand.setAttribute("aria-label", "Atlas workspace home");

  const nav = element("nav", "site-nav");
  nav.setAttribute("aria-label", "Workspace navigation");
  for (const [href, label] of [["#workspace", "Workspace"], ["#security", "Security"]]) {
    const item = element("a", "", label);
    item.href = href;
    nav.append(item);
  }

  header.append(brand, nav, element("span", "header-note", "Atlas browser workspace"));
  return header;
}

function createFooter() {
  const footer = element("footer", "site-footer");
  footer.append(
    element("span", "", "Atlas · Business application"),
    element("span", "", "Private browser workspace"),
  );
  return footer;
}

function pageShell(root) {
  root.replaceChildren();
  const skip = element("a", "skip-link", "Skip to content");
  skip.href = "#top";
  root.append(skip, createHeader());
  const main = element("main", "page-shell");
  main.id = "top";
  main.tabIndex = -1;
  root.append(main, createFooter());
  return main;
}

function renderError(root, title, message) {
  const main = pageShell(root);
  const panel = element("section", "panel");
  panel.append(
    element("p", "eyebrow", "Atlas · CONNECTION STATUS"),
    element("h1", "", title),
    element("p", "body-copy", message),
    element(
      "p",
      "helper-copy",
      "Try again in a moment. If the problem continues, contact your Otya administrator.",
    ),
  );
  const retry = element("button", "secondary-button", "Retry");
  retry.addEventListener("click", () => location.reload());
  panel.append(retry);
  main.append(panel);
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    ...options,
  });
  const body = await response.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    if (!response.ok) return { response, body: {} };
    throw new Error("invalid_server_response");
  }
  return { response, body };
}

function friendlyError(error) {
  const messages = {
    invalid_or_expired_sign_in_code: "The code is invalid or has expired. Request a new code and try again.",
    sign_in_rate_limited: "Too many sign-in attempts. Wait a little before requesting another code.",
    identity_service_unavailable: "The identity service is temporarily unavailable. Your existing session has not been cleared.",
    company_service_unavailable: "The Atlas business service is temporarily unavailable.",
    company_membership_response_invalid: "The Atlas business service returned an unexpected response. Your company access could not be checked.",
    company_access_denied: "Your company access is no longer available. Refresh your account or contact the Otya owner.",
    authentication_required: "Your session has expired. Sign in again.",
    service_bindings_unavailable: "The workspace is temporarily unavailable. Contact your Otya administrator.",
  };
  return messages[error] || "The request could not be completed. Try again or contact your Atlas administrator.";
}

function renderSignIn(root, config, initial = {}) {
  const main = pageShell(root);
  const profileName = "OTYA INTERNAL WORKSPACE";
  const panel = element("section", "panel");
  panel.id = "workspace";
  panel.append(
    element("p", "eyebrow", profileName),
    element("h1", "", "Sign in to Atlas"),
    element(
      "p",
      "body-copy",
      "Use your verified Otya Account email. A one-time code will be sent to the address. Accounts with two-step verification also require an authenticator or recovery code.",
    ),
  );

  const status = element("p", "helper-copy", initial.notice || "");
  status.setAttribute("role", "status");
  const error = element("p", "error-copy", initial.error || "");
  error.setAttribute("role", "alert");
  panel.append(status, error);

  const form = element("form", "auth-form");
  const emailLabel = element("label", "auth-label", "Email address");
  emailLabel.htmlFor = "oweb-email";
  const email = element("input", "auth-input");
  email.id = "oweb-email";
  email.type = "email";
  email.name = "email";
  email.autocomplete = "email";
  email.required = true;
  email.maxLength = 254;
  email.value = initial.email || "";
  email.placeholder = "name@example.com";
  form.append(emailLabel, email);

  let code;
  let totp;
  let recovery;
  if (initial.step === "verify") {
    email.readOnly = true;
    code = element("input", "auth-input");
    code.id = "oweb-code";
    code.name = "code";
    code.type = "text";
    code.inputMode = "text";
    code.autocomplete = "one-time-code";
    code.minLength = 5;
    code.maxLength = 5;
    code.pattern = "[A-Za-z][0-9]{4}";
    code.required = true;
    code.placeholder = "A1234";
    code.value = initial.code || "";

    const codeLabel = element("label", "auth-label", "Email sign-in code");
    codeLabel.htmlFor = "oweb-code";
    form.append(codeLabel, code);

    if (initial.factorRequired) {
    totp = element("input", "auth-input");
    totp.id = "oweb-totp";
    totp.type = "text";
    totp.inputMode = "numeric";
    totp.autocomplete = "one-time-code";
    totp.maxLength = 6;
    totp.pattern = "[0-9]{6}";
    totp.placeholder = "6-digit authenticator code";

    const totpLabel = element("label", "auth-label", "Authenticator code");
    totpLabel.htmlFor = "oweb-totp";
    form.append(totpLabel, totp);

    recovery = element("input", "auth-input");
    recovery.id = "oweb-recovery";
    recovery.type = "text";
    recovery.autocomplete = "off";
    recovery.maxLength = 128;
    recovery.placeholder = "Recovery code";

    const recoveryLabel = element("label", "auth-label", "Or use a recovery code");
    recoveryLabel.htmlFor = "oweb-recovery";
    form.append(recoveryLabel, recovery);

    totp.addEventListener("input", () => {
      if (totp.value) recovery.value = "";
    });
    recovery.addEventListener("input", () => {
      if (recovery.value) totp.value = "";
    });
    }
  }

  const submit = element("button", "primary-button", initial.step === "verify" ? "Verify and continue" : "Send sign-in code");
  submit.type = "submit";
  form.append(submit);

  if (initial.step === "verify") {
    const back = element("button", "secondary-button", "Use a different email");
    back.type = "button";
    back.addEventListener("click", () => renderSignIn(root, config));
    const resend = element("button", "secondary-button", "Request a new email code");
    resend.type = "button";
    resend.addEventListener("click", () => renderSignIn(root, config, { email: email.value, notice: "Request a new code only if you have not received one or it has expired." }));
    form.append(resend, back);
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    error.textContent = "";
    const submittedEmail = email.value.trim().toLowerCase();
    const fields = Array.from(form.querySelectorAll("input, button"));
    fields.forEach(field => { field.disabled = true; });
    form.setAttribute("aria-busy", "true");
    submit.textContent = initial.step === "verify" ? "Verifying…" : "Sending…";

    try {
      if (initial.step !== "verify") {
        const { response, body } = await requestJson("/api/auth/otp/request", {
          method: "POST",
          body: JSON.stringify({ email: submittedEmail }),
        });
        if (!response.ok || body.ok !== true) {
          error.textContent = friendlyError(body.error);
          return;
        }
        renderSignIn(root, config, {
          step: "verify",
          email: submittedEmail,
          notice: "Check your email for the most recent sign-in code.",
        });
        return;
      }

      const payload = {
        email: submittedEmail,
        code: code.value.trim().toUpperCase(),
      };
      if (totp?.value.trim()) payload.totp_code = totp.value.trim();
      if (recovery?.value.trim()) payload.recovery_code = recovery.value.trim();

      const { response, body } = await requestJson("/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!response.ok || body.ok !== true) {
        if (body.code === "TWO_FACTOR_REQUIRED" || body.code === "TWO_FACTOR_INVALID") {
          renderSignIn(root, config, { step: "verify", email: submittedEmail, code: payload.code, factorRequired: true,
            error: body.code === "TWO_FACTOR_INVALID" ? "That authenticator or recovery code was not accepted. Try again." : "",
            notice: "Complete two-step verification with your authenticator or recovery code." });
          return;
        }
        error.textContent = friendlyError(body.error);
        return;
      }
      await loadSession(root, config);
    } catch (failure) {
      error.textContent = failure?.message === "invalid_server_response"
        ? "The server returned an unexpected response. Check your connection and try again."
        : "The Atlas server could not be reached. Check the connection and try again.";
    } finally {
      fields.forEach(field => { field.disabled = false; });
      form.removeAttribute("aria-busy");
      submit.textContent = initial.step === "verify" ? "Verify and continue" : "Send sign-in code";
    }
  });

  panel.append(form);
  panel.append(
    element(
      "p",
      "helper-copy",
      "Codes are short-lived. Never share an email code, authenticator code or recovery code with another person.",
    ),
  );
  main.append(panel);
  if (totp) totp.focus();
  else if (code) code.focus();
}

function membershipName(membership) {
  if (typeof membership.company_name === "string" && membership.company_name.trim()) {
    return membership.company_name.trim();
  }
  if (membership.company && typeof membership.company.name === "string") {
    return membership.company.name;
  }
  return "Atlas company";
}

const businessViews = [
  { label: "Business overview", path: "overview", fields: [["Metric", "metric"], ["Value", "value"]], limit: 10, managementOnly: true },
  { label: "Branches", path: "branches", fields: [["Branch", "name"], ["Code", "branch_code"], ["District", "district"], ["Status", "status"]], limit: 100 },
  { label: "Product catalog", path: "products", fields: [["Product", "name"], ["SKU", "sku"], ["Unit", "unit_of_measure"], ["Status", "status"]], limit: 100 },
  { label: "My assignments", path: "workforce/my-assignments", fields: [["Branch", "branch_name"], ["Work area", "work_area"], ["Duty", "duty_role"], ["Status", "status"]], limit: 100 },
  { label: "Staff directory", path: "staff", fields: [["Name", "display_name"], ["Role", "role_key"], ["Branch", "branch_name"], ["Status", "membership_status"]], limit: 250, managementOnly: true },
];

function createBusinessWorkspace(root, config, memberships, branchManagementEnabled=false, catalogManagementEnabled=false) {
  const section = element("section", "business-workspace");
  section.append(element("h3", "", "Business workspace"));
  const companyLabel = element("label", "auth-label", "Company");
  companyLabel.htmlFor = "company-select";
  const company = element("select", "auth-input");
  company.id = "company-select";
  for (const member of memberships) {
    const option = element("option", "", membershipName(member));
    option.value = member.company_id;
    company.append(option);
  }
  const note = element("p", "helper-copy");
  const controls = element("div", "workspace-controls");
  const results = element("div", "workspace-results");
  results.setAttribute("aria-live", "polite");
  // Otya is already provisioned. Only show a picker if more than one verified
  // membership is returned; the scoped server request still includes companyId.
  if (memberships.length > 1) section.append(companyLabel, company);
  section.append(note, controls, results);
  let generation = 0;

  async function load(view, button) {
    const selected = company.value;
    const version = ++generation;
    for (const control of controls.children) control.setAttribute("aria-pressed", String(control === button));
    results.replaceChildren(element("p", "helper-copy", `Loading ${view.label.toLowerCase()}…`));
    try {
      const query = new URLSearchParams({ companyId: selected });
      const { response, body } = await requestJson(`/api/opoint/${view.path}?${query}`);
      if (version !== generation || !section.isConnected) return;
      if (response.status === 401 && body.error === "authentication_required") {
        renderSignIn(root, config, { error: friendlyError(body.error) });
        return;
      }
      if (!response.ok) {
        results.replaceChildren(element("p", "error-copy", response.status === 403
          ? "This view is not available with your current company permissions."
          : friendlyError(body.error)));
        return;
      }
      if (view.path === "overview") {
        const source = body.data;
        const values = [
          ["Products", source?.products?.total],
          ["Active products", source?.products?.active],
          ["Sales", source?.sales?.total],
          ["Completed sales (UGX)", source?.sales?.completedAmountUGX],
        ];
        if (!values.every(([, value]) => Number.isSafeInteger(value) && value >= 0)) {
          throw new Error("invalid_company_response");
        }
        body.data = values.map(([metric, value]) => ({ metric, value }));
      }
      if (!Array.isArray(body.data) || !body.data.every(row => row && typeof row === "object" && !Array.isArray(row))) {
        throw new Error("invalid_company_response");
      }
      results.replaceChildren(element("h4", "", view.label));
      if (!body.data.length) {
        results.append(element("p", "helper-copy", "No records are available for this view."));
        return;
      }
      const scroll = element("div", "workspace-table-scroll");
      scroll.tabIndex = 0;
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", view.label);
      const table = element("table", "workspace-table");
      const head = element("thead");
      const headers = element("tr");
      for (const [label] of view.fields) {
        const th = element("th", "", label);
        th.scope = "col";
        headers.append(th);
      }
      head.append(headers);
      const tbody = element("tbody");
      for (const row of body.data) {
        const tr = element("tr");
        for (const [, field] of view.fields) {
          const value = row[field];
          tr.append(element("td", "", typeof value === "string" || typeof value === "number" ? String(value) : "—"));
        }
        tbody.append(tr);
      }
      table.append(head, tbody);
      scroll.append(table);
      results.append(scroll, element("p", "helper-copy", `${body.data.length} records shown.${body.data.length >= view.limit ? " This view may be limited to the first " + view.limit + " records." : ""}`));
    } catch {
      if (version === generation && section.isConnected) {
        results.replaceChildren(element("p", "error-copy", "Could not load this view. Select it again to retry."));
      }
    }
  }

  function resetViews() {
    generation++;
    controls.replaceChildren();
    results.replaceChildren(element("p", "helper-copy", "Choose a business view."));
    const member = memberships.find(entry => entry.company_id === company.value);
    note.textContent = member?.company_status === "SETUP"
      ? "Operational readiness review is pending. Ask the Otya owner about enabled operations."
      : "Select a view to see current business records.";
    if(branchManagementEnabled&&["OWNER","ADMIN"].includes(member?.role_key)){
      const add=element("button","secondary-button","Create branch");
      add.type="button";
      add.addEventListener("click",()=>{
        const version=++generation;
        const form=element("form","auth-form");
        const inputs={};
        for(const [key,label,max] of [["branchCode","Branch code",16],["name","Branch name",100],["reason","Reason for creation",300]]){
          const field=element("input","auth-input");field.id="branch-"+key;field.required=true;field.maxLength=max;
          const caption=element("label","auth-label",label);caption.htmlFor=field.id;
          inputs[key]=field;form.append(caption,field);
        }
        const submit=element("button","primary-button","Create branch");submit.type="submit";
        const status=element("p","helper-copy");status.setAttribute("aria-live","polite");
        form.append(submit,status);results.replaceChildren(form);
        let key=crypto.randomUUID(),previous="";
        form.addEventListener("submit",async event=>{
          event.preventDefault();if(submit.disabled)return;
          const payload={companyId:company.value,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]))};
          const body=JSON.stringify(payload);if(previous&&previous!==body)key=crypto.randomUUID();previous=body;
          submit.disabled=true;Object.values(inputs).forEach(v=>v.disabled=true);
          try{
            const {response,body:reply}=await requestJson("/api/opoint/branches",{method:"POST",headers:{"content-type":"application/json","idempotency-key":key},body});
            if(version!==generation)return;
            status.textContent=response.ok&&reply.data?.branch?"Branch created. Open Branches to verify.": "Creation not confirmed. Retry unchanged for the same request.";
            if(response.ok&&reply.data?.branch){submit.textContent="Branch created";return;}
          }catch{status.textContent="Result unknown. Retry unchanged to avoid duplicate creation.";}
          finally{if(submit.textContent!=="Branch created"){submit.disabled=false;Object.values(inputs).forEach(v=>v.disabled=false);}}
        });
      });
      controls.append(add);
    }
    if(catalogManagementEnabled&&["OWNER","ADMIN"].includes(member?.role_key)){
      const add=element("button","secondary-button","Create product");add.type="button";
      add.addEventListener("click",()=>{
        const version=++generation,form=element("form","auth-form"),inputs={};
        for(const [key,label,max] of [["sku","SKU",40],["name","Product name",160],["unitOfMeasure","Unit",24],["costAmount","Cost (UGX)",12],["sellingAmount","Selling price (UGX)",12]]){
          const field=element("input","auth-input");field.id="product-"+key;field.required=true;field.maxLength=max;
          if(key.endsWith("Amount"))field.inputMode="numeric";
          if(key==="unitOfMeasure")field.value="piece";
          const caption=element("label","auth-label",label);caption.htmlFor=field.id;inputs[key]=field;form.append(caption,field);
        }
        const submit=element("button","primary-button","Create product");submit.type="submit";
        const status=element("p","helper-copy");status.setAttribute("aria-live","polite");
        form.append(submit,status);results.replaceChildren(form);
        form.addEventListener("submit",async event=>{
          event.preventDefault();if(submit.disabled)return;
          const payload={companyId:company.value,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]))};
          for(const key of ["costAmount","sellingAmount"]){
            if(!/^\d{1,12}$/.test(payload[key])){status.textContent="Enter whole UGX amounts.";return;}
            payload[key]=Number(payload[key]);
          }
          submit.disabled=true;Object.values(inputs).forEach(v=>v.disabled=true);
          try{
            const {response,body}=await requestJson("/api/opoint/products",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
            if(version!==generation)return;
            status.textContent=response.ok&&body.data?.id?"Product created. Open Product catalog to verify.":response.status===409?"SKU already exists. Check Product catalog.":"Creation not confirmed. Check Product catalog before trying again.";
          }catch{if(version===generation)status.textContent="Result unknown. Check Product catalog before trying again.";}
          // Never automatically replay. A new form requires an explicit action.
        });
      });controls.append(add);
    }
    for (const view of businessViews) {
      if (view.managementOnly && !["OWNER", "ADMIN"].includes(member?.role_key)) continue;
      const button = element("button", "secondary-button", view.label);
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => load(view, button));
      controls.append(button);
    }
  }
  company.addEventListener("change", resetViews);
  resetViews();
  return section;
}

function renderAuthenticated(root, config, session) {
  const main = pageShell(root);
  const hero = element("section", "hero");
  hero.append(
    element("span", "eyebrow", "AUTHENTICATED ATLAS WORKSPACE"),
    element("h1", "", config.productName),
    element("p", "hero-copy", config.tagline),
    element("p", "body-copy", "Your identity and company memberships have been verified by the OID and Atlas services for this installation."),
  );

  const panel = element("section", "panel");
  panel.id = "workspace";
  panel.append(
    element("p", "eyebrow", "SIGNED-IN ACCOUNT"),
    element("h2", "", session.user.email),
    element("p", "status-pill", "Verified identity session"),
  );

  const memberships = Array.isArray(session.memberships) ? session.memberships : [];
  const heading = element("h3", "", "Company access");
  panel.append(heading);

  if (memberships.length === 0) {
    panel.append(element(
      "p",
      "body-copy",
      "No active company membership is available for this account. Ask the company owner to review your Atlas access.",
    ));
  } else {
    const list = element("ul", "membership-list");
    for (const membership of memberships) {
      const item = element("li", "membership-item");
      const name = element("strong", "", membershipName(membership));
      const role = typeof membership.role_key === "string" && membership.role_key.trim()
        ? membership.role_key.trim()
        : typeof membership.role === "string" && membership.role.trim() ? membership.role.trim() : "Member";
      const status = typeof membership.status === "string" ? membership.status : "Assigned";
      item.append(name, element("span", "membership-meta", `${role} · ${status}`));
      list.append(item);
    }
    panel.append(list);
  }

  if (memberships.length) panel.append(createBusinessWorkspace(root, config, memberships,session.branchManagementEnabled===true,session.catalogManagementEnabled===true));
  panel.append(element("p", "helper-copy", session.branchManagementEnabled||session.catalogManagementEnabled?"Synthetic management rehearsal. Cash, stock, sales and payment writes are disabled.":"Read-only workspace. Stock movements, sales, payments and staff changes remain in the approved Atlas application."));

  const logout = element("button", "secondary-button", "Sign out");
  logout.id = "security";
  logout.type = "button";
  logout.addEventListener("click", async () => {
    logout.disabled = true;
    logout.textContent = "Signing out…";
    try {
      const { response, body } = await requestJson("/api/logout", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (!response.ok || body.ok !== true) {
        renderError(root, "Could not complete sign out", friendlyError(body.error));
        return;
      }
      renderSignIn(root, config, { notice: "You have signed out." });
    } catch {
      renderError(root, "Could not complete sign out", "The identity service could not be reached. Your session could not be confirmed as revoked; retry sign out.");
    } finally {
      logout.disabled = false;
    }
  });
  panel.append(logout);

  main.append(hero, panel);
}

async function loadSession(root, config) {
  try {
    const { response, body } = await requestJson("/api/session");
    if (response.status === 404 || body.error === "route_not_found") {
      renderError(
        root,
        "Atlas server authentication is not configured",
        "This host is serving static files without the same-origin Atlas backend. Configure the same-origin Atlas backend with its private identity and business-service connections before accepting sign-in details.",
      );
      return;
    }
    if (!response.ok || body.ok !== true || typeof body.authenticated !== "boolean") {
      renderError(root, "Atlas services are unavailable", friendlyError(body.error));
      return;
    }
    if (body.authenticated === true && body.user && typeof body.user.email === "string") {
      renderAuthenticated(root, config, body);
      return;
    }
    if (body.authenticated === false) {
      renderSignIn(root, config);
      return;
    }
    renderError(root, "Atlas services are unavailable", "The server returned an incomplete session. Try again.");
  } catch {
    renderError(
      root,
      "Atlas server could not be reached",
      "Sign-in requires this installation's same-origin Atlas backend. This page will not send credentials to a separate API host.",
    );
  }
}

const root = document.getElementById("app");
if (!root) throw new Error("OWeb root element was not found.");

try {
  await loadSession(root, readPublicConfig());
} catch (error) {
  renderError(
    root,
    "This Atlas installation needs valid configuration",
    error instanceof Error ? error.message : "The public configuration could not be loaded.",
  );
}
