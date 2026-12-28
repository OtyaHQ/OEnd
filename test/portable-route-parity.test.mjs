import test from "node:test";
import assert from "node:assert/strict";
import { createPortableGateway } from "../src/portable/oend-gateway.mjs";
import { loopbackHost } from "../src/portable/loopback-http.mjs";

test("portable Atlas canonical and compatibility routes share one authorization boundary", async () => {
  const seen = [];
  const oid = loopbackHost(() => Response.json({error:"unauthorized"},{status:401}));
  const atlas = loopbackHost(request => {
    seen.push({
      path: new URL(request.url).pathname,
      search: new URL(request.url).search,
      authorization: request.headers.get("authorization"),
      company: request.headers.get("x-company-id"),
      internal: request.headers.get("x-otya-service-token"),
    });
    return Response.json({ok:true});
  });
  let gateway;
  try {
    const [oidOrigin, atlasOrigin] = await Promise.all([oid.listen(), atlas.listen()]);
    gateway = createPortableGateway({oidOrigin, atlasOrigin});
    const origin = await gateway.listen();
    for (const name of ["atlas","opoint"]) {
      const r = await fetch(origin + "/v1/" + name + "/products?limit=3", {
        headers:{authorization:"Bearer synthetic", "x-company-id":"fixture-company", "x-otya-service-token":"spoofed"},
      });
      assert.equal(r.status, 200);
      assert.deepEqual(await r.json(), {ok:true});
      const preflight = await fetch(origin + "/v1/" + name + "/products", {
        method:"OPTIONS",headers:{origin:"https://otya.site","access-control-request-method":"GET","access-control-request-headers":"authorization,x-company-id"},
      });
      assert.equal(preflight.status,204);
      assert.equal(preflight.headers.get("access-control-allow-origin"),"https://otya.site");
    }
    assert.deepEqual(seen, Array(2).fill({path:"/v1/products",search:"?limit=3",authorization:"Bearer synthetic",company:"fixture-company",internal:null}));
    for (const path of ["/v1/atlas-extra/products","/v1/atlas/sales","/v1/opoint/sales","/v1/webhooks/egosms","/v1/auth/internal/notifications/oend/operational-report"]) {
      const r = await fetch(origin + path);
      assert.equal(r.status,404,path);
    }
    for (const name of ["atlas","opoint"]) {
      const r = await fetch(origin + "/v1/" + name + "/products",{method:"POST"});
      assert.equal(r.status,404);
      const bad = await fetch(origin + "/v1/" + name + "/products",{headers:{origin:"https://untrusted.invalid"}});
      assert.equal(bad.status,403);
    }
    assert.equal(seen.length,2);
  } finally {
    await gateway?.close();
    await Promise.all([atlas.close(),oid.close()]);
  }
});
