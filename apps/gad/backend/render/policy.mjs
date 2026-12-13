// No outbound dispatch or transaction submission on startup.
// The two incoming protocols have separate credentials and trust levels.
export function checkInbound(env){
    const peer=env.GAD_ENABLE_PEER_BRIDGE;
    const signed=env.GAD_ENABLE_POLICE_B_TRANSPORT;
    const flag=v=>v===undefined||v==='0'||v==='1';
    if(!flag(peer)||!flag(signed)||env.GAD_PUSH_ONCE)throw Error('Invalid transport mode');
    if(peer==='1'&&!/^[!-~]{24,256}$/.test(env.INTER_INSTITUTION_API_KEY||''))throw Error('Missing peer key');
    if(signed==='1'&&(
        env.GAD_POLICE_B_PROTOCOL_APPROVED!=='1'||env.GAD_REPORT_COMMITMENT_APPROVED!=='1'||
        !/^[a-f0-9]{64}$/.test(env.GAD_POLICE_B_SECRET_HEX||'')||
        env.GAD_POLICE_B_SECRET_HEX===env.INTER_INSTITUTION_API_KEY||
        env.GAD_POLICE_B_SECRET_HEX===env.OVERSIGHT_API_KEY||
        !/^preprod[a-zA-Z0-9]+$/.test(env.BLOCKFROST_PROJECT_ID||'')
    ))throw Error('Missing protocol approval or separate credentials');
}
