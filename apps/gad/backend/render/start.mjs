import {restore,readSecret} from './private-files.mjs';
process.umask(0o077);
const env=process.env;
try{
    if(env.RENDER!=='true'||env.NODE_ENV==='test'||!env.GAD_POSTGRES_URL||
       env.GAD_RELEASE_POLICY!=='CARDANO_ONLY'||env.GAD_PUSH_ONCE||
       env.GAD_ENABLE_PEER_BRIDGE==='1'||env.GAD_ENABLE_POLICE_B_TRANSPORT==='1')
        throw Error('Initial staging only');
    env.GAD_PUBLIC_ORIGIN=env.GAD_PUBLIC_ORIGIN||env.RENDER_EXTERNAL_URL;
    const origin=new URL(env.GAD_PUBLIC_ORIGIN);
    if(origin.protocol!=='https:'||origin.origin!==env.GAD_PUBLIC_ORIGIN)throw Error('Origin');
    const {dir,clean}=restore(readSecret,env.GAD_APPROVED_DEPLOYMENT_SHA256);
    env.GAD_CARDANO_DATA_DIR=dir;
    process.once('exit',clean);
    await import('../cardano-cloud-main.mjs');
}catch{
    console.error('Initial staging blocked. Check Render secrets, origin, release policy and disabled transport.');
    process.exitCode=1;
}
