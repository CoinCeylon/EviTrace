import {checkInbound} from './policy.mjs';
import {restore,readSecret} from './private-files.mjs';
process.umask(0o077);
const env=process.env;
try{
    if(env.RENDER!=='true'||env.NODE_ENV==='test'||!env.GAD_POSTGRES_URL||
       env.GAD_RELEASE_POLICY!=='CARDANO_ONLY')throw Error('Cardano staging required');
    checkInbound(env);
    env.GAD_PUBLIC_ORIGIN=env.GAD_PUBLIC_ORIGIN||env.RENDER_EXTERNAL_URL;
    const origin=new URL(env.GAD_PUBLIC_ORIGIN);
    if(origin.protocol!=='https:'||origin.origin!==env.GAD_PUBLIC_ORIGIN)throw Error('Origin');
    const {dir,clean}=restore(readSecret,env.GAD_APPROVED_DEPLOYMENT_SHA256);
    env.GAD_CARDANO_DATA_DIR=dir;
    process.once('exit',clean);
    await import('../cardano-cloud-main.mjs');
}catch{
    console.error('Hosted staging blocked. Check Render secrets, origin, release policy and inbound settings.');
    process.exitCode=1;
}
