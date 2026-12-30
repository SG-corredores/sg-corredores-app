import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url));
test('el logotipo SVG y el PNG de facturas usan la misma imagen',()=>{
 const img=read('sg10/logo-premium.svg').toString().match(/data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
 assert.ok(img);assert.deepEqual(Buffer.from(img[1],'base64'),read('sg10/logotipo.png'));
});
test('ambos accesos web usan los dos tamaños del logo vigente',()=>{
 for(const file of ['manifest.webmanifest','portal.webmanifest']){
  const manifest=JSON.parse(read(file));
  for(const size of [192,512]){
   const icon=manifest.icons.find(x=>x.sizes===size+'x'+size);
   assert.ok(icon);assert.match(icon.src,/\?v=184$/);
   const png=read(icon.src.split('?')[0]);
   assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
  }
 }
});
test('los diálogos, estados de factura y radar se mantienen en el ámbito privado',()=>{
 const css=read('sg10/esmeralda/owner-theme.css').toString().split('/* Capa de presentación común:')[1];
 assert.ok(css); assert.match(css,/@media screen/);
 for (const selector of ['.sgs-row small.ok','.sgs-row small.warn','.sgs-status.bad','dialog.sg-radar-refined','dialog::backdrop','.sg-mail-row.unread']) {
  assert.ok(css.split('\n').some(line=>line.includes(selector)&&line.includes('body.sg-esmeralda-owner')));
 }
});
