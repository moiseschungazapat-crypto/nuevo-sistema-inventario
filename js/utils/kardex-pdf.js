// Small offline PDF writer. One row may continue on another page so long
// notes and the complete filtered history remain visible in the download.
const safe = value => String(value ?? '').normalize('NFC')
 .replace(/[\u2010-\u2015]/g,'-').replace(/[\u2018\u2019]/g,"'")
 .replace(/[\u201c\u201d]/g,'"').replace(/\u2026/g,'...')
 .replace(/[^\x20-\x7e\xa0-\xff]/g,'?');
const literal = value => safe(value).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
const num = value => Number(value||0).toLocaleString('es-PE',{minimumFractionDigits:0,maximumFractionDigits:3});
const date = value => new Date(value).toLocaleString('es-PE',{timeZone:'America/Lima'});
const widths=[75,70,70,80,80,60,60,60,227];
const labels=['Fecha','Movimiento','Lote','Documento','Responsable','Entrada','Salida','Saldo','Motivo'];
const left=30,top=595,threshold=46;
const words = (value, max) => {
 const text=safe(value||'-'),lines=[];
 for(const paragraph of text.split(/\r?\n/)){
  let line='';
  for(const word of paragraph.split(/\s+/)){
   if(!word)continue;
   if((line+' '+word).trim().length>max&&line){lines.push(line);line='';}
   for(let start=0;start<word.length;start+=max){
    const part=word.slice(start,start+max);
    if(part.length===max){if(line){lines.push(line);line='';}lines.push(part);}
    else line+=(line?' ':'')+part;
   }
  }
  lines.push(line||'-');
 }
 return lines;
};
const text=(value,x,y,size=8,bold=false,color='0.10 0.19 0.25')=>
 `${color} rg BT /${bold?'F2':'F1'} ${size} Tf ${x} ${y} Td (${literal(value)}) Tj ET\n`;
const box=(x,y,w,h,color)=>`${color} rg ${x} ${y} ${w} ${h} re f\n`;

export function createKardexPdf({product,site,lot,range,unit,apertura,cierre,total,rows}) {
 const pages=[];let content='',cursor=0,pageNumber=0;
 const startPage=()=>{
  if(pageNumber)pages.push(content);
  pageNumber++;content=box(0,top-92,842,92,'0.04 0.15 0.20');
  content+=box(30,top-27,3,13,'0.86 0.59 0.34');
  content+=text('LA LIGURIA S.A.  |  KARDEX FISICO',40,top-25,16,true,'1 1 1');
  content+=text('Inventario por producto  -  cantidades en '+unit,40,top-44,9,false,'0.78 0.84 0.87');
  content+=text('Producto: '+product+'   |   Sede: '+site,30,top-111,10,true);
  content+=text('Lote: '+lot+'   |   Periodo: '+range,30,top-128,9);
  content+=text('Saldo inicial: '+num(apertura)+' '+unit+'    |    Saldo final: '+num(cierre)+' '+unit+'    |    Movimientos: '+total,30,top-146,9,true);
  content+=box(left,top-176,782,20,'0.13 0.30 0.39');
  let x=left;
  labels.forEach((label,i)=>{content+=text(label,x+4,top-169,7,true,'1 1 1');x+=widths[i];});
  cursor=top-179;
 };
 startPage();
 if(!rows.length)content+=text('No hubo movimientos en este periodo. El saldo corresponde al inventario registrado.',left+4,cursor-20,10);
 let band=0;
 for(const row of rows){
  const values=[date(row.fecha),row.tipo,row.lote,row.documento||'-',row.responsable||'-',
   Number(row.entrada)?num(row.entrada):'-',Number(row.salida)?num(row.salida):'-',num(row.saldo),row.motivo||'-'];
  const lines=values.map((value,i)=>words(value,Math.max(8,Math.floor((widths[i]-8)/3.6))));
  while(lines.some(parts=>parts.length)){
   let capacity=Math.floor((cursor-threshold-10)/10);
   if(capacity<1){startPage();capacity=Math.floor((cursor-threshold-10)/10);}
   const count=Math.min(capacity,Math.max(...lines.map(parts=>parts.length)));
   const height=count*10+8;
   if(band%2===0)content+=box(left,cursor-height,782,height,'0.94 0.96 0.97');
   let x=left;
   lines.forEach((parts,i)=>{
    for(let n=0;n<count;n++)if(parts[n])content+=text(parts[n],x+4,cursor-12-n*10,7.5,i===7);
    parts.splice(0,count);x+=widths[i];
   });
   cursor-=height;band++;
   if(lines.some(parts=>parts.length))startPage();
  }
 }
 pages.push(content);

 const objects=['','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const kids=[];
 pages.forEach((body,index)=>{
  const page=objects.length+1,stream=page+1;kids.push(`${page} 0 R`);
  body+=text(`Pagina ${index+1} de ${pages.length}  |  Generado: ${new Date().toLocaleString('es-PE',{timeZone:'America/Lima'})}`,left,20,7);
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${stream} 0 R >>`);
  objects.push(`<< /Length ${body.length} >>\nstream\n${body}endstream`);
 });
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';
 objects[1]=`<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];
 objects.forEach((object,index)=>{offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${object}\nendobj\n`;});
 const xref=pdf.length;
 pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 offsets.slice(1).forEach(offset=>{pdf+=String(offset).padStart(10,'0')+' 00000 n \n';});
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return Uint8Array.from(pdf,c=>c.charCodeAt(0));
}

export function downloadKardexPdf(filename,data){
 const url=URL.createObjectURL(new Blob([createKardexPdf(data)],{type:'application/pdf'}));
 const link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
