import {randomBytes, createCipheriv, createDecipheriv, createHash, createHmac, timingSafeEqual} from "node:crypto";
import {openSync, closeSync, fstatSync, readFileSync, constants} from "node:fs";
import path from "node:path";

export const MAX_PDF_BYTES = 1024 * 1024;
export const MAX_PRIVATE_JSON_BYTES = 1500000;
const kinds = new Set(["inspection", "rejection", "findings", "report", "review", "ingress"]);
const id = x => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
function requireThat(ok,message){if(!ok)throw new Error(message);}

// Raw 32-byte key, never stored in SQLite, returned to clients, or committed.
// Missing key leaves confidential features unavailable. Invalid key file aborts startup.
export function loadConfidentialKey(directory) {
    let fd;
    try { fd = openSync(path.join(directory,"confidential.key"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
    catch(e){if(e.code === "ENOENT")return null;throw e;}
    try {
        const stat=fstatSync(fd);
        requireThat(stat.isFile() && stat.uid===process.getuid() && (stat.mode&0o077)===0 && stat.size===32,"Invalid confidential key file");
        const key=readFileSync(fd);
        requireThat(key.length===32,"Invalid confidential key length");
        return key;
    } finally {closeSync(fd);}
}

export function decodeReportPdf(base64) {
    requireThat(typeof base64 === "string" && base64.length <= Math.ceil(MAX_PDF_BYTES/3)*4 && base64.length%4===0 && /^[A-Za-z0-9+/]*={0,2}$/.test(base64), "Invalid PDF encoding");
    const pdf=Buffer.from(base64,"base64");
    requireThat(pdf.length>=16 && pdf.length<=MAX_PDF_BYTES && pdf.toString("base64")===base64 && pdf.subarray(0,5).toString()==="%PDF-" && /%%EOF\s*$/.test(pdf.subarray(-1024).toString("latin1")),"Invalid PDF envelope");
    return pdf;
}

// Random salt prevents public dictionary attacks on predictable report contents.
// This is a proposed GAD-local commitment scheme; agree its encoding with the team before publishing.
export function reportCommitment(transferId,version,pdf,salt) {
    requireThat(id(transferId)&&Number.isSafeInteger(version)&&version>0&&Buffer.isBuffer(pdf)&&Buffer.isBuffer(salt)&&salt.length===32,"Invalid commitment inputs");
    return createHash("sha256").update(JSON.stringify(["EviTrace/GAD/report/v1",transferId,version,salt.toString("hex"),createHash("sha256").update(pdf).digest("hex")])).digest("hex");
}

export function createConfidentialRecords({db,key}={}) {
    requireThat(db&&Buffer.isBuffer(key)&&key.length===32,"Trusted private record key required");
    const secret=Buffer.from(key);
    db.exec(`CREATE TABLE IF NOT EXISTS gad_confidential_records (
        transfer_id TEXT NOT NULL, kind TEXT NOT NULL, version INTEGER NOT NULL,
        nonce BLOB NOT NULL, ciphertext BLOB NOT NULL, tag BLOB NOT NULL,
        PRIMARY KEY (transfer_id,kind,version), UNIQUE(nonce),
        FOREIGN KEY (transfer_id) REFERENCES gad_cardano_receipts(transfer_id)
    )`);
    function validate(transferId,kind){requireThat(id(transferId)&&kinds.has(kind),"Invalid private record identity");}
    function aad(transferId,kind,version){return Buffer.from(JSON.stringify(["EviTrace/GAD/private/v1",transferId,kind,version]));}
    function decrypt(row){
        if(!row)return null;
        const decipher=createDecipheriv("aes-256-gcm",secret,row.nonce);
        decipher.setAAD(aad(row.transfer_id,row.kind,row.version));decipher.setAuthTag(row.tag);
        const value=JSON.parse(Buffer.concat([decipher.update(row.ciphertext),decipher.final()]).toString("utf8"));
        return {...value,version:row.version};
    }
    function latest(transferId,kind){validate(transferId,kind);return decrypt(db.prepare("SELECT * FROM gad_confidential_records WHERE transfer_id=? AND kind=? ORDER BY version DESC LIMIT 1").get(transferId,kind));}
    function get(transferId,kind,version){validate(transferId,kind);requireThat(Number.isSafeInteger(version)&&version>0,"Invalid version");return decrypt(db.prepare("SELECT * FROM gad_confidential_records WHERE transfer_id=? AND kind=? AND version=?").get(transferId,kind,version));}
    // Synchronous, called inside the service's SQLite transaction for state-changing actions.
    function append(transferId,kind,expectedVersion,value){
        validate(transferId,kind);
        requireThat(Number.isSafeInteger(expectedVersion)&&expectedVersion>=0,"Invalid expected version");
        const previous=latest(transferId,kind);
        requireThat((previous?.version??0)===expectedVersion,"Private record changed; reload");
        const version=expectedVersion+1;
        const plaintext=Buffer.from(JSON.stringify(value));
        requireThat(plaintext.length<=MAX_PRIVATE_JSON_BYTES,"Private record too large");
        const nonce=randomBytes(12);
        const cipher=createCipheriv("aes-256-gcm",secret,nonce);cipher.setAAD(aad(transferId,kind,version));
        const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final()]);
        db.prepare("INSERT INTO gad_confidential_records VALUES (?,?,?,?,?,?)").run(transferId,kind,version,nonce,ciphertext,cipher.getAuthTag());
        return {...value,version};
    }
    // Provisional local event commitments. Never expose the encryption key or publish before team agreement.
    // Derive a domain-separated HMAC key; the event fields stay private.
    const eventKey=createHmac("sha256",secret).update("EviTrace/GAD/local-event-key/v1").digest();
    function commitEvent(parts){return createHmac("sha256",eventKey).update(JSON.stringify(["EviTrace/GAD/local-event/v1",...parts])).digest("hex");}
    return Object.freeze({latest,get,append,commitEvent});
}

export function verifyStoredReport(transferId,report){
    if(!report||!hash(report.commitment)||!hash(report.salt))throw new Error("Invalid stored report identity");
    const pdf=decodeReportPdf(report.pdfBase64);
    const expected=reportCommitment(transferId,report.version,pdf,Buffer.from(report.salt,"hex"));
    requireThat(timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(report.commitment,"hex")),"Report integrity mismatch");
    return pdf;
}
