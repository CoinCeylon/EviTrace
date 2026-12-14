// Printable ASCII keeps the built-in Courier font and PDF byte offsets deterministic.
export function reportPdf(transfer:string,author:string,version:number,body:string){
    if(!body.trim() || body.length>16000 || /[^\x20-\x7e\r\n]/.test(body+transfer+author))
        throw Error('Use plain English text or attach an externally prepared PDF for other scripts.')
    const escape=(s:string)=>s.replace(/[()\\]/g,'\\$&')
    const lines=body.replace(/\r\n?/g,'\n').split('\n').flatMap(line=>line.match(/.{1,77}(?:\s|$)|.{1,77}/g)||[''])
    const count=Math.ceil(lines.length/42)
    const objects=['<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count '+count+' /Kids ['+Array.from({length:count},(_,i)=>(4+2*i)+' 0 R').join(' ')+'] >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>']
    for(let i=0;i<count;i++){
        const content=['BT /F 16 Tf 48 786 Td (EviTrace   /   Forensic report) Tj',
            '/F 10 Tf 0 -26 Td (CONFIDENTIAL   /   INTERNAL REVIEW   /   UNISSUED) Tj',
            '0 -22 Td (Transfer: '+escape(transfer.slice(0,72))+') Tj',
            '0 -14 Td ('+escape(transfer.slice(72))+') Tj',
            '0 -16 Td (Examiner: '+escape(author.slice(0,72))+') Tj',
            '0 -14 Td ('+escape(author.slice(72))+') Tj',
            '0 -16 Td (Version '+version+'   /   Page '+(i+1)+' of '+count+') Tj',
            '0 -16 Td 14 TL',...lines.slice(i*42,i*42+42).map(line=>"T* ("+escape(line)+") Tj"),'ET',''].join('\n')
        objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> >> /Contents '+(5+i*2)+' 0 R >>',
            '<< /Length '+content.length+' >>\nstream\n'+content+'endstream')
    }
    let pdf='%PDF-1.4\n'
    const offsets=objects.map((obj,i)=>{
        const offset=pdf.length
        pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
        return String(offset).padStart(10,'0')+' 00000 n \n'
    })
    const n=objects.length+1
    return pdf+'xref\n0 '+n+'\n0000000000 65535 f \n'+offsets.join('')+'trailer\n<< /Size '+n+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n'
}
