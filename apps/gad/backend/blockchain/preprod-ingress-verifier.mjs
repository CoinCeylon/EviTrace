import {fromAssetUnit} from '@evitrace/blockchain-sdk';
import {fetchEvidenceState} from './state.mjs';
import {createBlockfrostObserver} from './blockfrost-observer.mjs';
import {createPoliceBLedgerVerifier} from './preprod-checks.mjs';
// Composition for the existing persistent.createIngress({authenticateSender,verifyLedger}).
// An authenticated wire protocol and team-approved deployment are explicit prerequisites.
export function createPreprodIngressVerifier({deployment,provider,projectId,verifyManifest,minimumConfirmations,approvedSharedDeployment}={}){
    if(approvedSharedDeployment!==true||typeof provider?.fetchAddressUTxOs!=='function')throw new Error('Approved deployment and trusted provider required');
    const observer=createBlockfrostObserver({projectId});
    return createPoliceBLedgerVerifier({deployment,readCurrentEvidence:assetUnit=>fetchEvidenceState(provider,deployment,fromAssetUnit(assetUnit)),observeTransaction:observer.observeTransaction,verifyManifest,minimumConfirmations});
}
