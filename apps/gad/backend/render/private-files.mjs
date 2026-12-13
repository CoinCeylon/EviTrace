import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
export const files=['deployment.json','wallet-bindings.json','confidential.key'];
export const fingerprint=data=>createHash('sha256').update(data).digest('hex');
export function restore(read,expected){
    const dir=mkdtempSync(join(tmpdir(),'gad-staging-'));
    const clean=()=>rmSync(dir,{recursive:true,force:true});
    try{
        for(const name of files){
            const encoded=read(name).trim();
            const data=Buffer.from(encoded,'base64');
            try{
                if(!encoded||data.toString('base64')!==encoded)throw Error('Encoding');
                if(name==='deployment.json'&&fingerprint(data)!==expected)throw Error('Deployment');
                if(name==='confidential.key'){
                    if(data.length!==32)throw Error('Key length');
                }else JSON.parse(data.toString('utf8'));
                writeFileSync(join(dir,name),data,{flag:'wx',mode:0o600});
            }finally{data.fill(0);}
        }
        return {dir,clean};
    }catch(e){clean();throw e;}
}
export const readSecret=name=>readFileSync(join('/etc/secrets',name+'.b64'),'utf8');
