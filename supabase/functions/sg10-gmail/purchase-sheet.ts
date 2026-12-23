// Reads the office's own «RELACION DE COMPRAS» sheets (PDF made with Excel, with real text). No AI: the figures are taken literally.
export type Cell = { x: number; right: number; y: number; text: string };
export type SheetLine = { n: number; boxes: number|null; tare: number|null; kg: number|null; product: string; stall: string;
  price: number|null; net: number|null; gross: number|null; paid: boolean; commission: number|null };
export type Sheet = { buyer: string; day: string; kg: number; commission: number; lines: SheetLine[] };

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu,"").toUpperCase().replace(/\s+/g," ").trim();
const cents = (value: number) => Math.round(value*100)/100;
export function spanishNumber(value: string): number|null {
  const text = value.replace(/[€\s]/g,"");
  if (!/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(text)) return null;
  return Number(text.replace(/\./g,"").replace(",","."));
}
const months = ["ENE","FEB","MAR","ABR","MAY","JUN","JUL","AGO","SEP","OCT","NOV","DIC"];
// «JUEVESS 17 DE DIICEMBRE 2026»: the month is recognised by its first letters, ignoring doubled ones. The day must be close to the day of the e-mail.
export function sheetDay(text: string, received: string): string|null {
  const match = plain(text).replace(/([A-Z])\1+/g,"$1").match(/(\d{1,2})\s*(?:DE\s*)?([A-Z]{3})[A-Z]*\s*(?:DEL?\s*)?(\d{4})/);
  if (!match) return null;
  const month = months.indexOf(match[2])+1;
  if (!month) return null;
  const day = match[3]+"-"+String(month).padStart(2,"0")+"-"+match[1].padStart(2,"0");
  const date = new Date(day+"T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10)!==day) return null;
  const distance = (Date.parse(received+"T00:00:00Z")-date.getTime())/86_400_000;
  return distance>=-1 && distance<=31 ? day : null;
}

function rows(cells: Cell[]): Cell[][] {
  const result: Cell[][] = [];
  for (const cell of [...cells].sort((a,b) => b.y-a.y || a.x-b.x)) {
    const row = result.at(-1);
    if (row && Math.abs(row[0].y-cell.y)<4) row.push(cell); else result.push([cell]);
  }
  return result.map(row => row.sort((a,b) => a.x-b.x));
}

// The PDF reader sometimes joins neighbouring cells («2.875,00 UVA SWEET», «PRECIO IMPORTE»). They are separated by position again.
function split(cell: Cell, pattern: RegExp): Cell[] {
  const width = (cell.right-cell.x)/Math.max(1,cell.text.length);
  return [...cell.text.matchAll(pattern)].filter(match => match[0].trim()).map(match => {
    const start = match.index+match[0].length-match[0].trimStart().length;
    return { ...cell, text:match[0].trim(), x:cell.x+start*width, right:cell.x+(start+match[0].trim().length)*width };
  });
}
const headings = /IMPORTE \+ IVA|BULTOS|TARA|KG|MERCANCIAS?|ASENTADOR|PRECIO|IMPORTE|COMISION|PRE/g;
function separate(row: Cell[], product: number, stall: number): Cell[] {
  return row.flatMap(cell => {
    if (cell.x<product-8 && /\s/.test(cell.text)) {
      const match = cell.text.match(/^((?:-?[\d.,]+\s+)+)(?=[^\d\s])(.*)$/);
      const numbers = split({...cell,text:match ? match[1].trim() : cell.text,right:match ? product-3 : cell.right},/\S+/g);
      return match ? [...numbers,{...cell,x:product,text:match[2]}] : numbers;
    }
    if (cell.x>=stall-6) {
      const match = cell.text.match(/^(.*?)((?:\s*-?[\d.]+,\d+\s*€)+)$/);
      if (match && (match[1].trim() || (match[2].match(/€/g)??[]).length>1)) {
        const width = (cell.right-cell.x)/cell.text.length, from = cell.x+match[1].length*width;
        return [...(match[1].trim() ? [{...cell,text:match[1].trim(),right:from}] : []),
          ...split({...cell,x:from,text:match[2]},/-?[\d.]+,\d+\s*€/g)];
      }
    }
    return [cell];
  });
}

function readPage(cells: Cell[], received: string): Sheet|null {
  const table = rows(cells);
  const text = (row: Cell[]) => row.map(cell => cell.text).join(" ");
  const title = table.map(text).find(row => /RELACION DE COMPRAS/.test(plain(row)));
  if (!title) return null;
  const buyer = plain(title).match(/EFECTUADAS POR\s*:?\s*(.+)$/)?.[1].trim();
  const day = table.map(text).filter(row => /FECHA/.test(plain(row))).map(row => sheetDay(row,received)).find(Boolean);
  const header = table.find(row => /MERCANCIAS?/.test(plain(text(row))) && /ASENTADOR/.test(plain(text(row))))
    ?.flatMap(cell => split({...cell,text:plain(cell.text)},headings));
  const at = (name: RegExp) => header?.find(cell => name.test(plain(cell.text)));
  const [tare,kg,product,stall,printedPrice,net,gross,commission] = [/^TARA/,/^KG/,/^MERCANCIA/,/^ASENTADOR/,/^PRECIO/,/^IMPORTE$/,/IVA/,/^COMISION/].map(at);
  const price = printedPrice ?? (net && {...net,x:net.x-36});
  const total = (name: RegExp) => {
    const row = table.find(cells => name.test(plain(text(cells))));
    return row ? spanishNumber(plain(text(row)).replace(/^.*TOTAL (KILOS|COMIS\w*)/,"").match(/-?[\d.]+(,\d+)?/)?.[0] ?? "") : null;
  };
  const totalKg = total(/TOTAL KILOS/), totalCommission = total(/TOTAL COMIS/);
  // The workbook prints its unused pages too, with every total at zero.
  if (totalKg===0 && totalCommission===0) return null;
  if (!buyer || !day || !header || !tare || !kg || !product || !stall || !price || !net || !gross || !commission) {
    throw Error("Hoja de compra sin cabecera o fecha legible");
  }
  if (totalKg==null || totalCommission==null) throw Error("Hoja de compra sin totales legibles");
  const lines: SheetLine[] = [];
  for (const joined of table) {
    if (joined[0].y>=header[0].y-2 || /\bTOTAL\b/.test(plain(text(joined)))) continue;
    const row = separate(joined,product.x,stall.x);
    const words = (from: number, to: number) => row.filter(cell => cell.x>=from && cell.x<to).map(cell => cell.text.trim()).join(" ").trim();
    const figure = (from: number, to: number) => spanishNumber(row.filter(cell => cell.right>from && cell.right<=to && cell.x>=from-30)
      .map(cell => cell.text).join(""));
    const name = words(product.x-8,stall.x-6);
    const left = row.filter(cell => cell.right<=product.x+2 && cell.x<product.x-8);
    const pick = (from: number, to: number) => spanishNumber(left.filter(cell => cell.right>from && cell.right<=to).map(cell => cell.text).join(""));
    const weight = pick(kg.x+3,Infinity);
    const fee = figure(commission.x+4,commission.right+7);
    if (!name || (weight==null && !fee)) continue;
    const line = { n:lines.length+1, boxes:pick(-Infinity,tare.x+3), tare:pick(tare.x+3,kg.x+3), kg:weight, product:name,
      stall:words(stall.x-6,price.x-6), price:figure(price.x,net.x+2), net:figure(net.x+2,gross.x+1), gross:figure(gross.x+1,commission.x+4),
      paid:/PAGAD/.test(plain(text(row))), commission:fee };
    lines.push(line);
  }
  // The printed total is what the office settles. Cents of rounding go to the largest line; anything bigger is shown as its own line.
  const difference = cents(totalCommission-lines.reduce((sum,line) => sum+(line.commission??0),0));
  const missingKg = cents(totalKg-lines.reduce((sum,line) => sum+(line.kg??0),0));
  const largest = lines.reduce<SheetLine|null>((top,line) => line.commission!=null && line.commission>(top?.commission??0) ? line : top,null);
  if (!missingKg && Math.abs(difference)<=0.1 && largest) largest.commission = cents(largest.commission!+difference);
  else if (difference || missingKg) lines.push({ n:lines.length+1, boxes:null, tare:null, kg:missingKg || null, product:"Ajuste al total de la hoja",
    stall:"Hoja de la oficina", price:null, net:null, gross:null, paid:false, commission:difference });
  return { buyer, day, kg:totalKg, commission:totalCommission, lines };
}

// One sheet per buyer and day: the pages of a workbook are added together.
export function readSheets(pages: Cell[][], received: string): Sheet[] {
  const sheets: Sheet[] = [];
  for (const page of pages) {
    const found = readPage(page,received);
    if (!found) continue;
    const same = sheets.find(sheet => sheet.day===found.day && sheet.buyer.replace(/[^A-Z0-9]/g,"")===found.buyer.replace(/[^A-Z0-9]/g,""));
    if (!same) { sheets.push(found); continue; }
    same.kg = cents(same.kg+found.kg);
    same.commission = cents(same.commission+found.commission);
    for (const line of found.lines) same.lines.push({...line,n:same.lines.length+1});
  }
  return sheets;
}

const words = (value: string) => plain(value).split(/[^A-Z]+/).filter(word => word.length>=4 && !/^(FRUTAS?|FRUTERIA|VERDURAS?|HORT.*)$/.test(word));
function near(a: string, b: string): boolean {
  // One wrong, missing or extra letter.
  if (Math.abs(a.length-b.length)>1) return false;
  let i = 0;
  while (i<a.length && a[i]===b[i]) i++;
  return a.slice(i)===b.slice(i) || a.slice(i+1)===b.slice(i+1) || a.slice(i+1)===b.slice(i) || a.slice(i)===b.slice(i+1);
}
// The office writes the client by hand («HUERTA LOS NARAJOS», «J,AORTEGA»). Accepted only when a single client fits best.
export function sheetClient(buyer: string, clients: {id: string; name: string}[]): string|null {
  const written = words(buyer);
  const scores = clients.map(client => ({ id:client.id,
    hits:words(client.name).filter(word => written.some(other => near(word,other) || (word.length>=5 && other.endsWith(word)))).length }));
  const best = Math.max(0,...scores.map(score => score.hits));
  const fits = scores.filter(score => score.hits===best);
  return best && fits.length===1 ? fits[0].id : null;
}
