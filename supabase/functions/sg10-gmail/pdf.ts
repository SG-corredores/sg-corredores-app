import { getDocumentProxy } from "npm:unpdf@0.12.1";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import type { Cell } from "./purchase-sheet.ts";

// The reader takes ownership of the bytes it receives, so it always works on a copy.
export async function countPages(bytes: Uint8Array): Promise<number> {
  try { return (await getDocumentProxy(bytes.slice())).numPages; } catch { return 1; }
}
export async function textCells(bytes: Uint8Array): Promise<Cell[][]> {
  let pdf;
  try { pdf = await getDocumentProxy(bytes.slice()); } catch { return []; }
  const pages: Cell[][] = [];
  for (let number=1; number<=pdf.numPages; number++) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(content.items.filter((item: any) => item.str?.trim())
      .map((item: any) => ({ x:item.transform[4], right:item.transform[4]+item.width, y:item.transform[5], text:item.str })));
  }
  return pages;
}
// One PDF per group of pages. Fixed dates keep the same bytes, and so the same fingerprint, every time.
export async function extractPages(bytes: Uint8Array, groups: number[][]): Promise<Uint8Array[]> {
  const source = await PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false});
  const files: Uint8Array[] = [];
  for (const group of groups) {
    const file = await PDFDocument.create({updateMetadata:false});
    for (const page of await file.copyPages(source,group)) file.addPage(page);
    files.push(await file.save());
  }
  return files;
}
