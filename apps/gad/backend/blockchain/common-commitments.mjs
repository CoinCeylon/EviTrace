import {createHash,randomBytes} from 'node:crypto';
export const CANONICAL_PROFILE='canonical-json-v1';
export const LEGACY_PROFILE='police-b-braces-free-v1';
const domains=new Set(['evitrace:evidence:v1','evitrace:case-link:v1','evitrace:event:v1','evitrace:report:v1']);
const need=(ok,message)=>{if(!ok)throw new Error(message);};
export function canonicalJson(value){
    if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
    if(typeof value==='bigint')return JSON.stringify(value.toString());
    if(typeof value==='number'){
        need(Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value)),'Unsupported JSON number');
        return JSON.stringify(value);
    }
    if(Array.isArray(value)){
        return '['+Array.from(value,canonicalJson).join(',')+']';
    }
    need(value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)),'Unsupported canonical JSON value');
    return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalJson(value[key])).join(',')+'}';
}
export function canonicalCommitment(domain,payload,salt){
    need(domains.has(domain),'Unknown commitment domain');
    need(payload!==null&&typeof payload==='object'&&!Array.isArray(payload),'Object payload required');
    need(typeof salt==='string'&&/^[a-f0-9]{64}$/.test(salt),'Invalid 32-byte salt');
    return createHash('sha256').update(domain,'utf8').update(Buffer.from([0])).update(canonicalJson(payload),'utf8').update(Buffer.from([0])).update(Buffer.from(salt,'hex')).digest('hex');
}
export function createCanonicalOpening(domain,payload){
    const salt=randomBytes(32).toString('hex');
    return {salt,commitment:canonicalCommitment(domain,payload,salt)};
}
