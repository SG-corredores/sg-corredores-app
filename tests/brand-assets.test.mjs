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
   assert.ok(icon);assert.match(icon.src,/\?v=188$/);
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
test('arranque nativo solo muestra el escudo grande sobre verde oscuro',()=>{
 const code=read('android/app/src/main/java/es/sgcorredores/mobile/MainActivity.java').toString();
 const startup=code.slice(code.indexOf('private void showStartup()'),code.indexOf('private void dismissStartup()'));
 assert.match(startup,/0xff041b14/);assert.match(startup,/widthPixels\*\.76f/);
 assert.match(startup,/R\.drawable\.sglogo/);assert.doesNotMatch(startup,/TextView|ProgressBar/);
 assert.match(startup,/dismissStartup,6000/);
 const os=read('android/app/src/main/res/values-v31/styles.xml').toString();
 assert.match(os,/windowSplashScreenBackground">#041b14/);assert.match(os,/windowSplashScreenAnimatedIcon">@drawable\/sglogo/);
 assert.match(read('android/app/build.gradle').toString(),/versionCode 69/);
});
test('icono adaptativo Android y web con fondo de marca, sin modificar arranque',()=>{
 const manifest=read('android/app/src/main/AndroidManifest.xml').toString();
 assert.match(manifest,/android:icon="@mipmap\/sg_launcher"/);assert.match(manifest,/android:roundIcon="@mipmap\/sg_launcher"/);
 const adaptive=read('android/app/src/main/res/mipmap-anydpi-v26/sg_launcher.xml').toString();
 assert.match(adaptive,/<adaptive-icon/);assert.match(adaptive,/@color\/sg_launcher_background/);assert.match(adaptive,/@drawable\/sg_launcher_foreground/);
 assert.match(read('android/app/src/main/res/values/launcher_colors.xml').toString(),/>#041b14</);
 assert.match(read('android/app/src/main/res/values-v31/styles.xml').toString(),/windowSplashScreenAnimatedIcon">@drawable\/sglogo/);
 for(const file of ['manifest.webmanifest','portal.webmanifest']){
  const icon=JSON.parse(read(file)).icons.find(x=>x.purpose==='maskable');
  assert.equal(icon.src,'icon-maskable-512.png?v=190');const png=read('icon-maskable-512.png');assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
 }
});
