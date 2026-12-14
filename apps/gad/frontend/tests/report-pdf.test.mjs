import test from 'node:test'
import assert from 'node:assert/strict'
import {reportPdf} from '../src/reportPdf.ts'

test('Review PDF keeps literal punctuation and valid byte offsets across pages',()=>{
 const pdf=reportPdf('TR-001','EXAMINER',2,'(sample) \\ test\n'+'sample\n'.repeat(48)+'END')
 assert.ok(pdf.includes('UNISSUED'))
 assert.ok(pdf.includes('Page 2 of 2'))
 assert.ok(pdf.includes('\\(sample\\) \\\\ test'))
 assert.ok(pdf.includes('(END)'))
 const offset=Number(pdf.split('startxref\n')[1].split('\n')[0])
 assert.equal(pdf.slice(offset,offset+4),'xref')
 const entries=[...pdf.matchAll(/(\d{10}) 00000 n /g)]
 entries.forEach(([_,start],i)=>assert.ok(pdf.slice(Number(start)).startsWith((i+1)+' 0 obj')))
 assert.equal(entries.length,7)
})
test('Review PDF refuses unsupported text and empty input',()=>{
 for(const input of ['  ','é','x'.repeat(16001)])assert.throws(()=>reportPdf('TR-001','EXAMINER',1,input))
})
