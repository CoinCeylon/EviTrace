import { isDeepStrictEqual } from 'node:util';
const hash=(x,n)=>typeof x==='string'&&x.length===n&&/^[0-9a-f]+$/.test(x);
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
export function publicRef(ref){
  const transactionId=ref?.transactionId??ref?.txHash;
  need(hash(transactionId,64)&&Number.isSafeInteger(ref?.outputIndex)&&ref.outputIndex>=0,'Invalid output reference');
  return {transactionId,outputIndex:ref.outputIndex};
}
const refKey=r=>{const x=publicRef(r);return `${x.transactionId}#${x.outputIndex}`;};
const norm=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v));
export function inspectTreasuryUtxos(utxos,address,{seed,collateral}={}){
  need(typeof address==='string'&&address.startsWith('addr_test1')&&Array.isArray(utxos),'Invalid Treasury query');
  const seen=new Set(); let total=0n;const adaOnly=[];
  for(const item of utxos){
    const ref=publicRef(item.input),key=refKey(ref),assets=item.output?.amount;
    need(!seen.has(key)&&item.output?.address===address&&Array.isArray(assets)&&assets.length>0,'Invalid or duplicated Treasury output');seen.add(key);
    const coins=assets.filter(a=>a.unit==='lovelace');
    need(coins.length===1&&typeof coins[0].quantity==='string'&&/^[0-9]+$/.test(coins[0].quantity)&&BigInt(coins[0].quantity)>0n,'Invalid Treasury lovelace');
    total+=BigInt(coins[0].quantity);
    if(assets.length===1)adaOnly.push({...ref,lovelace:coins[0].quantity});
  }
  const find=r=>r?adaOnly.find(a=>refKey(a)===refKey(r))??null:null;
  const s=find(seed),c=find(collateral);
  return {totalLovelace:total.toString(),outputCount:utxos.length,adaOnly,seedAvailable:!!s,collateralAvailable:!!c,distinctSeedAndCollateral:!!s&&!!c&&refKey(s)!==refKey(c),ordinaryFundingCount:adaOnly.filter(a=>(!seed||refKey(a)!==refKey(seed))&&(!collateral||refKey(a)!==refKey(collateral))).length};
}
// This is only the ledger half of ingress verification. A team-agreed, authenticated
// manifest/commitment verifier is mandatory and must verify the exact confidential fields.
export function createPoliceBLedgerVerifier({deployment,readCurrentEvidence,observeTransaction,verifyManifest,minimumConfirmations}={}){
  const institution=id=>deployment?.institutions?.filter(x=>x.id===id)??[];
  const b=institution('police-b'),g=institution('gad');
  need(deployment?.network==='preprod'&&deployment.networkId===0&&b.length===1&&g.length===1&&hash(deployment.evidence?.policyId,56)&&typeof deployment.evidence?.address==='string','Shared Preprod deployment required');
  need(hash(b[0].institution?.treasury,56)&&hash(g[0].institution?.treasury,56)&&b[0].institution.treasury!==g[0].institution.treasury,'Distinct institution identities required');
  need([readCurrentEvidence,observeTransaction,verifyManifest].every(f=>typeof f==='function')&&Number.isSafeInteger(minimumConfirmations)&&minimumConfirmations>0,'Trusted verification services required');
  return async function verify(envelope){
    need(hash(envelope?.assetUnit,120)&&envelope.assetUnit.slice(0,56)===deployment.evidence.policyId,'Unexpected evidence policy');
    const ref=publicRef(envelope.evidenceRef),asset=envelope.assetUnit;
    function stateOk(state){
      const d=state?.datum,u=state?.utxo;
      return !!u&&refKey(u.input)===refKey(ref)&&u.output?.address===deployment.evidence.address&&Array.isArray(u.output.amount)&&u.output.amount.filter(a=>a.unit===asset).length===1&&u.output.amount.some(a=>a.unit===asset&&a.quantity==='1')&&typeof u.output.plutusData==='string'&&u.output.plutusData.length>0&&d?.assetName===asset.slice(56)&&d.custodian===b[0].institution.treasury&&d.pendingRecipient===g[0].institution.treasury&&hash(d.eventCommitment,64);
    }
    const first=await readCurrentEvidence(asset);
    need(stateOk(first),'Police B pending custody state mismatch');
    const observed=await observeTransaction(ref.transactionId);
    need(observed?.transactionId===ref.transactionId&&observed.validContract===true&&Number.isSafeInteger(observed.confirmations)&&observed.confirmations>=minimumConfirmations&&Array.isArray(observed.outputs),'Transfer not confirmed');
    const outputs=observed.outputs.filter(u=>u.output?.amount?.some(a=>a.unit===asset));
    need(outputs.length===1&&refKey(outputs[0].input)===refKey(ref)&&outputs[0].output.address===first.utxo.output.address&&outputs[0].output.plutusData===first.utxo.output.plutusData&&outputs[0].output.amount.filter(a=>a.unit===asset).length===1&&outputs[0].output.amount.some(a=>a.unit===asset&&a.quantity==='1'),'Confirmed evidence output mismatch');
    need(await verifyManifest(structuredClone(envelope),structuredClone(first.datum))===true,'Authenticated manifest commitment mismatch');
    const latest=await readCurrentEvidence(asset);
    need(stateOk(latest)&&isDeepStrictEqual(norm(first),norm(latest)),'Evidence changed during verification');
    return true;
  };
}
