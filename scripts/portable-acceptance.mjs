// Interactive, temporary acceptance environment. No live data or cloud credentials.
import {mkdtempSync,mkdirSync,rmSync,readFileSync,realpathSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {createInterface} from "node:readline";
import {createSyntheticOidRuntime} from "../auth-worker/portable/runtime.mjs";
import {createOidLoopback,createPortableGateway} from "../src/portable/oend-gateway.mjs";
import {openMailOutbox} from "../src/portable/mail-outbox.mjs";
import {openPrivateRecords} from "../src/portable/private-records.mjs";
import {shareSyntheticRetailReceipt} from "../src/portable/customer-receipt-share.mjs";
import {createPortableAtlasWeb,createPortableCustomerHttps} from "../apps/oweb/portable/https-host.mjs";

const emails=Object.freeze({staff:"synthetic-owner@local.invalid",customer:"synthetic-customer@local.invalid",visitor:"synthetic-visitor@local.invalid"});
const ids=Object.freeze({staff:"3id12345",customer:"3id54321",visitor:"3id67890"});
const key=()=>randomBytes(32).toString("hex");
export async function startAcceptance(atlasSource){
  const root=realpathSync(atlasSource);
  const load=p=>import(pathToFileURL(join(root,"backend",p)).href);
  const {openRehearsalDatabase}=await load("portable/sqlite-d1.mjs");
  const {bootstrapRehearsal}=await load("portable/bootstrap.mjs");
  const {createBranchManagementAtlasHost,oidVerificationBinding}=await load("portable/http-host.mjs");
  const {default:worker}=await load("src/index.mjs");
  const dir=mkdtempSync(join(tmpdir(),"otya-acceptance-"));
  let oid,runtime,atlas,web,app,gateway,db,mail,records,closing;
  const close=()=>closing??=(async()=>{
    const errors=[];
    for(const resource of [app,web,gateway,atlas,oid,runtime,db,records,mail]){
      try{await resource?.close();}catch(e){errors.push(e);}
    }
    if(errors.length)throw new AggregateError(errors,"Could not close acceptance resources");
    rmSync(dir,{recursive:true,force:true});
  })();
  try{
    for(const name of ["oid","mail","records"])mkdirSync(join(dir,name),{mode:0o700});
    mail=openMailOutbox(join(dir,"mail"),{key:key()});
    records=openPrivateRecords(join(dir,"records"),{key:key()});
    const password=key(),owner="synthetic-owner",customer="synthetic-customer";
    runtime=await createSyntheticOidRuntime({directory:join(dir,"oid"),jwtKey:key(),encryptionKey:key(),mailTransport:mail.transport,
      accounts:Object.entries(emails).map(([role,email])=>({id:email.split("@")[0],email,otyaId:ids[role],password}))});
    oid=createOidLoopback(runtime);const oidOrigin=await oid.listen();
    const login=async role=>{
      const response=await fetch(oidOrigin+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({identifier:ids[role],password})});
      if(!response.ok)throw new Error("Synthetic login failed");
      return (await response.json()).access_token;
    };
    const staffToken=await login("staff"),customerToken=await login("customer");
    const file=join(dir,"atlas.sqlite");db=openRehearsalDatabase(file);bootstrapRehearsal(db.sqlite);
    const env={DB:db.DB,OID:oidVerificationBinding(oidOrigin),OTYAPOINT_BOOTSTRAP_OWNER_ID:owner,
      PAYMENT_EXECUTION_ENABLED:"false",PROVIDER_EXECUTION_ENABLED:"false",PHONE_VERIFICATION_ENABLED:"false",ACCOUNT_EVENT_EMAIL_ENABLED:"false",AI_ENABLED:"false"};
    const post=async(path,body,id,companyId,branchId)=>{
      const headers={authorization:"Bearer "+staffToken,"content-type":"application/json","idempotency-key":id,
        ...(companyId?{"x-company-id":companyId}:{}),...(branchId?{"x-branch-id":branchId}:{})};
      const response=await worker.fetch(new Request("https://atlas.invalid"+path,{method:"POST",headers,body:JSON.stringify(body)}),env);
      if(response.status!==201)throw new Error("Synthetic fixture failed: "+path+" ("+response.status+")");
      return (await response.json()).data;
    };
    const {company,branch}=await post("/v1/companies",{displayName:"Otya Test Company",branchName:"Main",ownerName:"Test Owner"},"acceptance-company-001");
    db.sqlite.prepare("UPDATE companies SET status='ACTIVE' WHERE id=?").run(company.id);
    const op=(path,body,id)=>post(path,body,id,company.id,branch.id);
    const product=await op("/v1/products",{sku:"DEMO-001",name:"Demo product",costAmount:1000,sellingAmount:1500},"acceptance-product-001");
    await op("/v1/stock/opening",{productId:product.id,quantity:5,reason:"Synthetic opening stock"},"acceptance-stock-001");
    const drawer=await db.DB.prepare("SELECT id FROM cash_accounts WHERE company_id=?1").bind(company.id).first();
    const cash=await op("/v1/cash/sessions",{cashAccountId:drawer.id,openingAmount:0},"acceptance-cash-001");
    const sale=await op("/v1/sales",{paymentMethod:"CASH",cashSessionId:cash.id,items:[{productId:product.id,quantity:2}]},"acceptance-sale-001");
    db.close();db=null;chmodSync(file,0o600);
    atlas=createBranchManagementAtlasHost({database:file,oidOrigin,catalogManagement:true});const atlasOrigin=await atlas.listen();
    gateway=createPortableGateway({oidOrigin,atlasOrigin,records});const gatewayOrigin=await gateway.listen();
    records.publishNotice(customer,"demo-notice","Welcome to your isolated Otya acceptance environment.");
    records.putObject(customer,"demo-record",Buffer.from("This is a synthetic private document."));
    await shareSyntheticRetailReceipt({records,oidOrigin,atlasOrigin,staffToken,customerToken,companyId:company.id,saleId:sale.id,confirmed:true});
    const keyFile=join(dir,"tls.key"),certFile=join(dir,"tls.crt");
    execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",keyFile,"-out",certFile],{stdio:"ignore"});
    chmodSync(keyFile,0o600);chmodSync(certFile,0o600);
    const tls={key:readFileSync(keyFile),cert:readFileSync(certFile)};
    web=createPortableAtlasWeb({oidOrigin,atlasOrigin,branchManagement:true,catalogManagement:true,...tls});
    app=createPortableCustomerHttps({gatewayOrigin,...tls});
    const atlasWeb=await web.listen(),customerApi=await app.listen();
    return Object.freeze({atlasWeb,customerApi,certFile,emails,
      code(role){
        if(!Object.hasOwn(emails,role))throw new Error("Unknown synthetic role");
        const latest=mail.syntheticInbox().filter(m=>m.subject==="Your Otya sign-in code"&&m.to.includes(emails[role])).at(-1);
        return latest?.text.match(/\b[A-Z][0-9]{4}\b/)?.[0]??null;
      },close});
  }catch(e){await close();throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==4||process.argv[2]!=="--synthetic-rehearsal"){
    console.error("Usage: node scripts/portable-acceptance.mjs --synthetic-rehearsal /path/to/reviewed/Atlas-Otya");
    process.exitCode=2;
  }else{
    let environment,terminal;
    try{
      environment=await startAcceptance(process.argv[3]);
      console.log(JSON.stringify({mode:"synthetic temporary loopback",atlasWeb:environment.atlasWeb,customerApi:environment.customerApi,certFile:environment.certFile,accounts:environment.emails}));
      console.log("Request a sign-in code in the test UI, then type: code staff | code customer | code visitor. Type quit to stop and remove temporary data.");
      terminal=createInterface({input:process.stdin,output:process.stdout,terminal:process.stdin.isTTY});
      const stop=()=>{terminal.close();environment.close().catch(()=>{console.error("Acceptance shutdown failed.");process.exitCode=1;});};
      terminal.on("line",line=>{
        if(line.trim()==="quit"){stop();return;}
        const role=/^code (staff|customer|visitor)$/.exec(line.trim())?.[1];
        if(!role){console.log("Use code staff, code customer, code visitor, or quit.");return;}
        console.log(environment.code(role)??"No active synthetic code; request one first.");
      });
      terminal.once("close",stop);
      process.once("SIGINT",stop);process.once("SIGTERM",stop);
    }catch(e){await environment?.close();console.error("Acceptance startup failed: "+e.message);process.exitCode=1;}
  }
}
