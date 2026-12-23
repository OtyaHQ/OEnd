import test from "node:test";
import assert from "node:assert/strict";
import {assessSyntheticProviderStatus} from "../src/portable/mobile-provider-evidence.mjs";
test("MTN and Airtel synthetic status evidence requires exact matching and never permits booking or retry",()=>{
  for(const provider of ["mtn","airtel"]){
    for(const kind of ["collection","disbursement"]){
      const intent={provider,kind,referenceId:"synthetic-reference",amountUgx:1500,currency:"UGX",msisdn:"+256700000000",merchantAccount:"synthetic-merchant",providerReference:"synthetic-provider-ref"};
      const evidence={...intent,source:"synthetic_authenticated_status_query",status:"succeeded"};
      assert.deepEqual(assessSyntheticProviderStatus(intent,evidence),{kind:"synthetic_match",status:"succeeded",mayRetry:false,mayPost:false});
      assert.equal(assessSyntheticProviderStatus(intent,{...evidence,status:"pending"}).mayRetry,false);
      for(const [key,value] of [["provider","interswitch"],["kind","other"],["referenceId","another-reference"],["amountUgx",1501],["currency","USD"],["msisdn","+256700000001"],["merchantAccount","other"],["providerReference","wrong"]]){
        const result=assessSyntheticProviderStatus(intent,{...evidence,[key]:value});
        assert.equal(result.kind,"unknown");assert.equal(result.mayRetry,false);assert.equal(result.mayPost,false);
      }
      assert.equal(assessSyntheticProviderStatus(intent,{...evidence,source:"webhook"}).kind,"unknown");
      assert.equal(assessSyntheticProviderStatus(intent,null).kind,"unknown");
    }
  }
});
