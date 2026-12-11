import {randomBytes} from "node:crypto";
import {lstatSync,existsSync,writeFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import path from "node:path";
import {DEFAULT_STAGING_DIR} from "./blockchain/staging-persistence.mjs";
process.umask(0o077);
const dir=path.resolve(process.env.GAD_CARDANO_DATA_DIR||DEFAULT_STAGING_DIR);
const stat=lstatSync(dir);
if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o077)!==0)throw new Error("Private staging directory required");
const file=path.join(dir,"confidential.key");
if(existsSync(file))throw new Error("Key exists; never replace it");
const dbFile=path.join(dir,"cardano-staging.sqlite");
if(existsSync(dbFile)){
    const info=lstatSync(dbFile);
    if(!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077)!==0)throw new Error("Private database required");
    const db=new DatabaseSync(dbFile,{readOnly:true});
    try {
        if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='gad_confidential_records'").get()&&db.prepare("SELECT 1 FROM gad_confidential_records LIMIT 1").get())throw new Error("Encrypted records already exist; restore the original key from backup");
    }finally{db.close();}
}
writeFileSync(file,randomBytes(32),{flag:"wx",mode:0o600});
console.log("Private confidential.key created. Back it up securely, separately from the database. Never commit or share it.");
