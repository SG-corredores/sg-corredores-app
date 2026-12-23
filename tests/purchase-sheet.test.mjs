import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

const code = stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/sg10-gmail/purchase-sheet.ts",import.meta.url),"utf8"));
const {readSheets,sheetClient,sheetDay} = await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const cell=(x,y,text,right=x+text.length*5)=>({x,y,text,right});
const end=(right,y,text)=>cell(right-text.length*5,y,text,right);
const head=y=>[cell(23,y,"BULTOS",56),cell(49,y-1,"TARA",72),cell(84,y,"KG",96),cell(131,y,"MERCANCIAS",187),cell(224,y,"ASENTADOR",276),
  cell(317,y,"PRECIO IMPORTE",392),cell(422,y,"IMPORTE + IVA",485),cell(494,y,"COMISION",538),cell(547,y,"PRE",563)];
const line=(y,[boxes,tare,kg,product,stall,price,net,gross,fee])=>[end(46,y,boxes),end(81,y,tare),end(128,y,kg),cell(131,y,product),cell(224,y,stall),
  end(349,y,price+" €"),end(418,y,net+" €"),gross==="F.PAGADAS"?cell(422,y,gross):end(491,y,gross+" €"),end(544,y,fee+" €"),cell(552,y,"0,04",572)];
const page=(buyer,date,lines,kg,fee)=>[cell(120,790,"RELACION DE COMPRAS EFECTUADAS POR: "+buyer),cell(150,775,"FECHA: "+date),...head(730),
  ...lines.flatMap((row,i)=>line(714-i*14,row)),cell(120,100,"TOTAL KILOS "+kg),cell(120,86,"TOTAL COMISION "+fee+" €")];
const rows=[["10","2,00","1.100,00","TOMATE PERA","PUESTO UNO C","1,50","1.650,00","1.716,00","38,50"],
  ["4","0,00","40,00","LIMA 5,8","PUESTO DOS","3,00","120,00","F.PAGADAS","1,40"]];

test("reads the lines and keeps the printed total",()=>{
  const [sheet]=readSheets([page("CLIENTE PRUEBA","MIERCOLES 20 DE MAYO 2037",rows,"1.140,00","39,90")],"2037-05-20");
  assert.equal(sheet.day,"2037-05-20"); assert.equal(sheet.kg,1140); assert.equal(sheet.commission,39.9);
  assert.deepEqual(sheet.lines[0],{n:1,boxes:10,tare:2,kg:1100,product:"TOMATE PERA",stall:"PUESTO UNO C",price:1.5,net:1650,gross:1716,paid:false,commission:38.5});
  assert.equal(sheet.lines[1].product,"LIMA 5,8"); assert.equal(sheet.lines[1].paid,true); assert.equal(sheet.lines[1].gross,null);
});
test("pages of the same client and day are added and unused pages are ignored",()=>{
  const day="MIERCOLES 20 DE MAYO 2037";
  const [sheet,...rest]=readSheets([page("CLIENTE PRUEBA",day,rows,"1.140,00","39,90"),page("CLIENTE PRUEBA",day,rows.slice(1),"40,00","1,40"),page("","",[],"0,00","0,00")],"2037-05-21");
  assert.equal(rest.length,0); assert.equal(sheet.commission,41.3); assert.equal(sheet.lines.length,3);
});
test("a total that the lines do not explain is shown as its own line",()=>{
  const [sheet]=readSheets([page("CLIENTE PRUEBA","20 DE MAYO 2037",rows,"1.240,00","43,40")],"2037-05-20");
  assert.deepEqual([sheet.lines.at(-1).kg,sheet.lines.at(-1).commission],[100,3.5]);
});
test("cents of rounding never change the total",()=>{
  const [sheet]=readSheets([page("CLIENTE PRUEBA","20 DE MAYO 2037",rows,"1.140,00","39,88")],"2037-05-20");
  assert.equal(sheet.lines.length,2); assert.equal(Math.round(sheet.lines.reduce((n,l)=>n+l.commission,0)*100),3988);
});
test("a sheet without a readable date is rejected and other documents are not sheets",()=>{
  assert.throws(()=>readSheets([page("CLIENTE PRUEBA","MIERCOLES",rows,"1.140,00","39,90")],"2037-05-20"));
  assert.deepEqual(readSheets([[cell(10,700,"FACTURA 1")]],"2037-05-20"),[]);
});
test("dates tolerate misspelt months but not another year",()=>{
  assert.equal(sheetDay("JUEVESS 17 DE DIICEMBRE 2037","2037-12-18"),"2037-12-17");
  assert.equal(sheetDay("MARTES 22 DE DICIEBRE DEL 2037","2037-12-22"),"2037-12-22");
  assert.equal(sheetDay("17 DE DICIEMBRE 2036","2037-12-18"),null);
});
test("a client is accepted only when a single one fits",()=>{
  const clients=[["1","Huerta azul"],["2","Ortiz moreno"],["3","Frutas llano"],["4","Llano verde"]].map(([id,name])=>({id,name}));
  assert.equal(sheetClient("HUERTA AZL",clients),"1"); assert.equal(sheetClient("J,AORTIZ MORENO",clients),"2");
  assert.equal(sheetClient("FTAS LLANO",clients),null); assert.equal(sheetClient("OTRO",clients),null);
});
