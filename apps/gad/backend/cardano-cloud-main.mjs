import {liveRuntime,liveConfig} from './blockchain/preprod-live.mjs'
import {LEGACY_PROFILE,CANONICAL_PROFILE} from './blockchain/common-commitments.mjs'
import {createPeerHandler,policeClient,dispatch} from './blockchain/peer-bridge.mjs';
import {readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import * as sdk from '@evitrace/blockchain-sdk';
import {createGad} from './server.mjs';
import {openPersistentStaging} from './blockchain/staging-persistence.mjs';
import {attachStagingFrontend} from './blockchain/staging-frontend.mjs';
import {createBlockfrostObserver} from './blockchain/blockfrost-observer.mjs';
import {fetchEvidenceState} from './blockchain/state.mjs';
import {verifyConfirmedOutput} from './blockchain/confirmation.mjs';
import {createPoliceBHandoffReceiver} from './blockchain/police-b-handoff.mjs';
import {createInstitutionHttp} from './blockchain/institution-http.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
process.umask(0o077);
let app,persistent;
try{
    if(process.env.RENDER==='true')need(process.env.GAD_POSTGRES_URL||process.env.GAD_PERSISTENT_SQLITE==='1','Explicit persistent storage required');
    const origin=process.env.GAD_PUBLIC_ORIGIN;
    const url=new URL(origin);
    need(url.protocol==='https:'&&url.origin===origin,'Exact HTTPS origin required');
    const directory=process.env.GAD_CARDANO_DATA_DIR;
    need(directory&&path.isAbsolute(directory)&&!directory.includes('gad-pre-midnight-local'),'Dedicated persistent directory required');
    // Deployment fingerprint is supplied by the institution after comparing the team-approved JSON.
    const deploymentHash=process.env.GAD_APPROVED_DEPLOYMENT_SHA256;
    need(hex(deploymentHash,64)&&process.env.GAD_RELEASE_POLICY==='CARDANO_ONLY','Explicit shared deployment and release policy required');
    const raw=readFileSync(path.join(directory,'deployment.json'));
    need(createHash('sha256').update(raw).digest('hex')===deploymentHash,'Approved deployment fingerprint mismatch');
    need(lstatSync(path.join(directory,'confidential.key')).isFile(),'Private encryption key required');
    persistent=openPersistentStaging({postgresUrl:process.env.GAD_POSTGRES_URL,directory,allowedOrigin:origin,releasePolicy:"CARDANO_ONLY"});
    const deployment=persistent.deployment;
    const gad=deployment.institutions.find(x=>x.id==='gad');
    need(persistent.confidentialApi,'Confidential storage unavailable');
    const port=Number(process.env.PORT||10000);
    need(Number.isSafeInteger(port)&&port>=1024&&port<=65535,'Invalid service port');
    const live=liveConfig(process.env)
    let transport, peerHandler, push, getPackage,send
    const commitmentProfile=process.env.GAD_HANDOFF_PROFILE||LEGACY_PROFILE
    need([LEGACY_PROFILE,CANONICAL_PROFILE].includes(commitmentProfile),'Unsupported commitment profile')
    const operator=Object.freeze({});
    if(process.env.GAD_ENABLE_POLICE_B_TRANSPORT==='1'){
        need(process.env.GAD_POLICE_B_PROTOCOL_APPROVED==='1'&&process.env.GAD_REPORT_COMMITMENT_APPROVED==='1','Team protocol and commitment approval required');
        const projectId=process.env.BLOCKFROST_PROJECT_ID;
        need(/^preprod[a-zA-Z0-9]+$/.test(projectId??'')&&hex(process.env.GAD_POLICE_B_SECRET_HEX,64),'Private provider and transport credentials required');
        const secret=Buffer.from(process.env.GAD_POLICE_B_SECRET_HEX,'hex');
        const min=Number(process.env.GAD_MIN_CONFIRMATIONS||3);
        need(Number.isSafeInteger(min)&&min>=2&&min<=100,'Invalid confirmation policy');
        const ids=(process.env.GAD_POLICE_B_REPORT_IDS||'').split(',').filter(Boolean);
        need(ids.every(x=>/^[A-Za-z0-9_-]{1,128}$/.test(x)),'Invalid approved report scope');
        const scope=new Set(ids);
        need(typeof sdk.createCardanoAuditClient==='function','Synchronize the latest team Cardano SDK first');
        const auditor=sdk.createCardanoAuditClient({projectId,deployment,minimumConfirmations:min});
        const provider=sdk.createCardanoProvider(projectId);
        const observer=createBlockfrostObserver({projectId});
        const receiver=createPoliceBHandoffReceiver({commitmentProfile,persistent,deployment,readCurrentEvidence:unit=>fetchEvidenceState(provider,deployment,sdk.fromAssetUnit(unit)),observeTransaction:observer.observeTransaction,minimumConfirmations:min,secret,approvedProtocol:true,approvedSharedDeployment:true});
        const allowReport=id=>scope.has(id)&&persistent.hasVerifiedPoliceBIngress(id);
        const release=persistent.createReportRelease({policy:'CARDANO_ONLY',cardanoOnlyApproved:true,treasuryKeyHash:gad.institution.treasury,
            authorizeRelease:(session,request)=>(session===operator||transport?.isSender(session)===true)&&allowReport(request.transferId),
            async verifySignatures(record){
                if(typeof record.signedTx!=='string'||typeof record.unsignedTx!=='string')return false;
                const status=await sdk.verifyRequiredSignatures(record.signedTx);
                return await sdk.getTransactionBodyHash(record.unsignedTx)===record.expectedTxId&&status.transactionId===record.expectedTxId&&status.isComplete===true&&status.missingSigners.length===0&&isDeepStrictEqual([...status.requiredSigners].sort(),[...record.requiredSigners].sort())&&isDeepStrictEqual([...status.signedBy].sort(),[...record.requiredSigners].sort());
            },
            async verifyCardano(record){
                try{
                    if(record.expectedState?.assetUnit?.slice(0,56)!==deployment.evidence.policyId||record.expectedState?.address!==deployment.evidence.address)return false;
                    const verified=verifyConfirmedOutput(record,await observer.observeTransaction(record.expectedTxId),min);
                    if(verified.pending||!isDeepStrictEqual(verified.outputReference,record.confirmedOutput.outputReference)||!isDeepStrictEqual(verified.datum,record.confirmedOutput.datum))return false;
                    // The expected commitment comes from the separately verified encrypted PDF.
                    const current=await auditor.verifyReportCommitment({assetUnit:record.expectedState.assetUnit,reportCommitment:record.expectedState.datum.reportCommitment});
                    return current.verified===true;
                }catch{return false;}
            }});
        transport=createInstitutionHttp({receiver,outbox:persistent.notificationOutbox,release,secret,approvedProtocol:true,allowReport,hasIngress:persistent.hasVerifiedPoliceBIngress});
        getPackage=id=>release.getPackage(operator,id);
        secret.fill(0);
    }
    if(process.env.GAD_ENABLE_PEER_BRIDGE==='1'){
        const store=persistent.openPeerStore();
        const key=process.env.INTER_INSTITUTION_API_KEY;
        peerHandler=createPeerHandler({store,peerKey:key,oversightKey:process.env.OVERSIGHT_API_KEY,
            scope:(process.env.GAD_AUDIT_TRANSFER_IDS||'').split(',').filter(Boolean)});
        if(live&&process.env.POLICE_B_API_URL){
            need(process.env.POLICE_B_API_URL==='https://evitrace-police-b.onrender.com','Unexpected Police B origin')
            const client=policeClient({origin:process.env.POLICE_B_API_URL,key})
            send=(id,kind)=>dispatch({id,kind,store,client,outbox:persistent.notificationOutbox,getPackage})
        }
        if(process.env.GAD_PUSH_ONCE){
            const [kind,id,...extra]=process.env.GAD_PUSH_ONCE.split('/');
            need(transport&&extra.length===0&&id&&['receipt','report'].includes(kind),'Invalid push configuration');
            const client=policeClient({origin:process.env.POLICE_B_API_URL,key});
            push=()=>dispatch({id,kind,store,client,outbox:persistent.notificationOutbox,getPackage});
        }
    }
    app=await createGad({mode:'cardano-staging',cardanoRuntime:live?liveRuntime(persistent,live,send):persistent.runtime});
    attachStagingFrontend({server:app.server,directory:fileURLToPath(new URL('../frontend/dist/',import.meta.url)),allowedOrigin:origin,peerHandler,integrationHandler:transport?.handler});
    app.server.requestTimeout=30000;app.server.headersTimeout=15000;app.server.maxHeadersCount=64;
    await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(port,'0.0.0.0',resolve);});
    console.log('GAD Preprod operations '+(live?'enabled':'disabled')+', signed transport '+(transport?'configured':'disabled'));
    if(push)push().then(state=>console.log('Peer dispatch',state)).catch(()=>console.error('Peer dispatch incomplete. Reconcile with Police B before retrying.'));
    let closing=false;async function stop(){if(closing)return;closing=true;try{await app.close();}finally{persistent.close();}}
    process.once('SIGTERM',stop);process.once('SIGINT',stop);
}catch{if(app)await app.close();if(persistent)persistent.close();console.error('Hosted GAD startup blocked. Check approved configuration, private files, SDK build and service settings locally.');process.exitCode=1;}
