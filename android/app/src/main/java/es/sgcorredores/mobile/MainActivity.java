package es.sgcorredores.mobile;
import android.app.*;import android.os.*;import android.webkit.*;import android.content.*;import android.content.pm.PackageManager;import android.net.Uri;import android.Manifest;
public class MainActivity extends Activity {
 private android.widget.FrameLayout root; private android.view.View startup; private final Handler startupHandler=new Handler(Looper.getMainLooper());
 WebView web; long updateId=-1; ValueCallback<Uri[]> files; PermissionRequest pending; String photoRequestId; Uri captureUri;
 public void onCreate(Bundle b){super.onCreate(b);createOrderChannel();getWindow().setStatusBarColor(0xff092c20);web=new WebView(this);root=new android.widget.FrameLayout(this);root.setBackgroundColor(0xff092c20);root.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(root);if(b==null)showStartup();web.getSettings().setJavaScriptEnabled(true);web.getSettings().setUserAgentString(web.getSettings().getUserAgentString()+" SGCorredoresAndroid/1.6 SGNativeAlerts/1 SGNativeFCM/1 SGNativeImmersive/1 SGNativeCarVoice/1 SGNativeLiveCall/1");web.getSettings().setDomStorageEnabled(true);CookieManager.getInstance().setAcceptCookie(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(true);web.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);getWindow().setNavigationBarColor(0xff092c20);web.getSettings().setMediaPlaybackRequiresUserGesture(false);web.setWebViewClient(new WebViewClient(){public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){carVoiceArmed=false;setLiveCall(false);super.onPageStarted(v,url,icon);}public void onPageCommitVisible(WebView v,String url){super.onPageCommitVisible(v,url);dismissStartup();}public void onPageFinished(WebView v,String url){super.onPageFinished(v,url);dismissStartup();CookieManager.getInstance().flush();v.evaluateJavascript("(function(){var s=document.createElement('style');s.textContent='#sgBackBar{display:none!important}';document.head.appendChild(s);var oldUpdate=document.getElementById('sgNativeUpdate');if(oldUpdate)oldUpdate.remove();var e=document.getElementById('email');if(e&&!document.getElementById('sgNativeEmailLink')){var a=document.createElement('a');a.id='sgNativeEmailLink';a.href='https://sg-corredores.github.io/sg-corredores-app/native-email-login';a.textContent='Abrir enlace del correo en la APK';a.style.cssText='display:block;padding:12px;text-align:center';e.parentElement.appendChild(a);}})()",null);}public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){Uri u=r.getUrl();if(!r.isForMainFrame())return false;if("https".equals(u.getScheme())&&"sg-corredores.github.io".equals(u.getHost())){if("/sg-corredores-app/native-paste".equals(u.getPath())&&r.isForMainFrame()){String id=u.getQueryParameter("id");if(trustedOrderPage()&&id!=null&&id.matches("[0-9a-fA-F-]{36}"))pasteNativeText(id);return true;}if("/sg-corredores-app/native-photos".equals(u.getPath())&&r.isForMainFrame()){String id=u.getQueryParameter("id");if(trustedOrderPage()&&id!=null&&id.matches("[0-9a-fA-F-]{36}"))openNativePhotos(id);return true;}if("/sg-corredores-app/native-print".equals(u.getPath())&&r.isForMainFrame()){if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443))printPreparedDocument();return true;}if("/sg-corredores-app/native-fcm-token".equals(u.getPath())&&r.isForMainFrame()){String id=u.getQueryParameter("id");if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)&&id!=null&&id.matches("[0-9a-fA-F-]{36}"))requestFcmToken(id);return true;}if("/sg-corredores-app/native-alert-test".equals(u.getPath())&&r.isForMainFrame()){if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443))testOrderAlert();return true;}if("/sg-corredores-app/native-alert-settings".equals(u.getPath())&&r.isForMainFrame()){if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443))openOrderAlertSettings();return true;}if("/sg-corredores-app/native-car-fullscreen".equals(u.getPath())&&r.isForMainFrame()){if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)){String flag=u.getQueryParameter("enabled");if("1".equals(flag)||"0".equals(flag)){carVoiceArmed="1".equals(flag);getPreferences(0).edit().putBoolean("sgCarImmersive","1".equals(flag)).apply();applyCarImmersive();}}return true;}if("/sg-corredores-app/native-live-call".equals(u.getPath())&&r.isForMainFrame()){if(trustedOrderPage()&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)){String flag=u.getQueryParameter("active");if("1".equals(flag)||"0".equals(flag))setLiveCall("1".equals(flag));}return true;}if("/sg-corredores-app/native-update".equals(u.getPath())){checkUpdate();return true;}if("/sg-corredores-app/native-email-login".equals(u.getPath())){openEmailLink();return true;}return false;}if("https".equals(u.getScheme())&&"zyzcnosaavvcijsmcowq.supabase.co".equals(u.getHost())&&"/auth/v1/verify".equals(u.getPath())&&"https://sg-corredores.github.io/sg-corredores-app/Index.html".equals(u.getQueryParameter("redirect_to"))&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443))return false;if(r.hasGesture()&&("https".equals(u.getScheme())||"http".equals(u.getScheme())||"whatsapp".equals(u.getScheme())||"mailto".equals(u.getScheme())||"tel".equals(u.getScheme()))){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){android.util.Log.w("SGStartup","External link unavailable",e);}}return true;} @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){if(v!=web)return false;showWebRecovery(v,detail.didCrash());return true;}});
 web.setWebChromeClient(new WebChromeClient(){public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){if(files!=null){ValueCallback<Uri[]> previous=files;files=null;previous.onReceiveValue(null);}files=cb;captureUri=null;try{String[] types=p.getAcceptTypes();if(p.isCaptureEnabled()&&trustedOrderPage()&&types!=null&&types.length==1){String type=types[0].toLowerCase(java.util.Locale.ROOT);if(type.startsWith("image/")||type.startsWith("video/")){boolean video=type.startsWith("video/");captureUri=CameraCaptureProvider.create(MainActivity.this,video);Intent capture=new Intent(video?android.provider.MediaStore.ACTION_VIDEO_CAPTURE:android.provider.MediaStore.ACTION_IMAGE_CAPTURE);capture.putExtra(android.provider.MediaStore.EXTRA_OUTPUT,captureUri);capture.setClipData(ClipData.newRawUri("Captura SG",captureUri));capture.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);if(video){capture.putExtra(android.provider.MediaStore.EXTRA_DURATION_LIMIT,30);capture.putExtra(android.provider.MediaStore.EXTRA_VIDEO_QUALITY,1);}startActivityForResult(capture,12);return true;}}boolean images=types!=null&&types.length>0; if(images){for(String type:types){if(type==null||!type.toLowerCase(java.util.Locale.ROOT).startsWith("image/")){images=false;break;}}}Intent picker;if(images){picker=new Intent(Intent.ACTION_OPEN_DOCUMENT);picker.addCategory(Intent.CATEGORY_OPENABLE);picker.setType("image/*");picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);}else{picker=p.createIntent();}startActivityForResult(picker,12);return true;}catch(Exception e){try{startActivityForResult(p.createIntent(),12);return true;}catch(Exception fallback){ValueCallback<Uri[]> failed=files;files=null;if(failed!=null)failed.onReceiveValue(null);android.widget.Toast.makeText(MainActivity.this,"No se pudo abrir el selector de archivos",android.widget.Toast.LENGTH_LONG).show();return true;}}}public void onPermissionRequest(PermissionRequest r){runOnUiThread(()->{if(!trustedMediaOrigin(r.getOrigin())){r.deny();return;}pending=r;java.util.ArrayList<String> perms=new java.util.ArrayList<>();for(String x:r.getResources()){if(x.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE))perms.add(Manifest.permission.RECORD_AUDIO);else if(x.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE))perms.add(Manifest.permission.CAMERA);else{r.deny();pending=null;return;}}if(perms.stream().allMatch(p->checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED)){r.grant(r.getResources());pending=null;}else requestPermissions(perms.toArray(new String[0]),13);});}public void onPermissionRequestCanceled(PermissionRequest r){runOnUiThread(()->{if(pending==r)pending=null;});}});
 String invite=inviteUrl(getIntent());web.loadUrl(invite!=null?invite:"https://sg-corredores.github.io/sg-corredores-app/Index.html?apk=62&refresh="+System.currentTimeMillis());}
 // An invitation opened from the web page: https://sg-corredores.github.io/sg-corredores-app/abrir-app?k=acceso&t=<64 hex>.
 // Only that exact address and a well-formed code are accepted; the code goes to the app's own page, as in the browser.
 private String inviteUrl(Intent i){
  if(i==null||!Intent.ACTION_VIEW.equals(i.getAction()))return null;
  Uri u=i.getData();
  if(u==null||!"https".equals(u.getScheme())||!"sg-corredores.github.io".equals(u.getHost())||!"/sg-corredores-app/abrir-app".equals(u.getPath()))return null;
  String k=u.getQueryParameter("k"),t=u.getQueryParameter("t");
  if(t==null||!t.matches("[a-f0-9]{64}")||!("acceso".equals(k)||"invitacion".equals(k)))return null;
  return "https://sg-corredores.github.io/sg-corredores-app/Index.html?apk=62&refresh="+System.currentTimeMillis()+"#sg-"+k+"="+t;
 }
 protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);String invite=inviteUrl(i);if(invite!=null&&web!=null)web.loadUrl(invite);}


 private boolean carVoiceArmed=false,carCenterConsumed=false;
 private final Runnable liveHangUp=()->runOnUiThread(()->{if(web!=null&&!isDestroyed()&&trustedOrderPage())web.evaluateJavascript("window.sgLiveHangUp&&window.sgLiveHangUp()",null);});
 // Keeps the microphone and the voice call alive while the screen is off or another app is open.
 private void setLiveCall(boolean active){
  if(!active){
   getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   if(LiveCallService.hangUp==liveHangUp){LiveCallService.hangUp=null;stopService(new Intent(this,LiveCallService.class));}
   return;
  }
  if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)return;
  LiveCallService.hangUp=liveHangUp;
  try{startService(new Intent(this,LiveCallService.class));}
  catch(RuntimeException e){android.util.Log.w("SGLive","Call service unavailable",e);LiveCallService.hangUp=null;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}
 }
 private void showWebRecovery(WebView failed,boolean crashed){
  android.util.Log.e("SGStartup",crashed?"WebView renderer crashed":"WebView renderer stopped");
  startupHandler.removeCallbacksAndMessages(null);startup=null;carVoiceArmed=false;setLiveCall(false);
  root.removeAllViews();web=null;failed.destroy();
  android.widget.LinearLayout panel=new android.widget.LinearLayout(this);panel.setOrientation(android.widget.LinearLayout.VERTICAL);panel.setGravity(android.view.Gravity.CENTER);panel.setPadding(dp(24),dp(24),dp(24),dp(24));
  panel.addView(brandText("SG Corredores",25,0xfff1d59a,0));
  panel.addView(brandText("El navegador interno se ha detenido. Tus datos no se han borrado.",16,0xffffffff,0));
  android.widget.Button retry=new android.widget.Button(this);retry.setText("Volver a abrir");retry.setOnClickListener(v->recreate());panel.addView(retry);
  android.widget.Button browser=new android.widget.Button(this);browser.setText("Abrir en navegador");browser.setOnClickListener(v->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://sg-corredores.github.io/sg-corredores-app/Index.html")));}catch(Exception e){android.widget.Toast.makeText(this,"No hay navegador disponible",android.widget.Toast.LENGTH_LONG).show();}});panel.addView(browser);
  root.addView(panel,new android.widget.FrameLayout.LayoutParams(-1,-1));
 }
 private void applyCarImmersive(){
  boolean enabled=getPreferences(0).getBoolean("sgCarImmersive",false);
  if(Build.VERSION.SDK_INT>=30){
   android.view.WindowInsetsController controller=getWindow().getInsetsController();
   if(controller!=null){controller.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);if(enabled)controller.hide(android.view.WindowInsets.Type.systemBars());else controller.show(android.view.WindowInsets.Type.systemBars());}
  }else{
   getWindow().getDecorView().setSystemUiVisibility(enabled?(android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|android.view.View.SYSTEM_UI_FLAG_FULLSCREEN|android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION):0);
  }
 }
 @Override public void onWindowFocusChanged(boolean hasFocus){super.onWindowFocusChanged(hasFocus);if(hasFocus&&web!=null&&getPreferences(0).getBoolean("sgCarImmersive",false)){try{applyCarImmersive();}catch(RuntimeException e){android.util.Log.w("SGStartup","Immersive mode unavailable",e);}}}
 @Override public boolean dispatchKeyEvent(android.view.KeyEvent event){
  if(event.getKeyCode()==android.view.KeyEvent.KEYCODE_DPAD_CENTER){
   if(event.getAction()==android.view.KeyEvent.ACTION_UP&&carCenterConsumed){carCenterConsumed=false;return true;}
   if(event.getAction()==android.view.KeyEvent.ACTION_DOWN&&carVoiceArmed&&web!=null&&trustedOrderPage()){
    carCenterConsumed=true;
    if(event.getRepeatCount()==0)web.evaluateJavascript("window.sgCarNativeInput&&window.sgCarNativeInput('KEYCODE_DPAD_CENTER')",null);
    return true;
   }
  }
  if(web!=null&&getPreferences(0).getBoolean("sgCarImmersive",false)&&trustedOrderPage()&&event.getAction()==android.view.KeyEvent.ACTION_DOWN&&event.getRepeatCount()==0){
   int code=event.getKeyCode();
   if(code==android.view.KeyEvent.KEYCODE_DPAD_UP||code==android.view.KeyEvent.KEYCODE_DPAD_DOWN||code==android.view.KeyEvent.KEYCODE_DPAD_LEFT||code==android.view.KeyEvent.KEYCODE_DPAD_RIGHT||code==android.view.KeyEvent.KEYCODE_DPAD_CENTER||code==android.view.KeyEvent.KEYCODE_BACK){
    web.evaluateJavascript("window.sgCarNativeInput&&window.sgCarNativeInput("+org.json.JSONObject.quote(android.view.KeyEvent.keyCodeToString(code))+")",null);
   }
  }
  return super.dispatchKeyEvent(event);
 }
 private void requestFcmToken(String id){
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},14);deliverFcmToken(id,"","Permite las notificaciones y vuelve a activar los avisos.");return;}
  NotificationManager manager=getSystemService(NotificationManager.class);
  if(manager==null||!manager.areNotificationsEnabled()){deliverFcmToken(id,"","Activa las notificaciones de Android.");return;}
  try{com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this,task->{if(task.isSuccessful())deliverFcmToken(id,task.getResult(),"");else deliverFcmToken(id,"","No se pudo registrar Firebase en este dispositivo.");});}catch(Exception e){deliverFcmToken(id,"","Firebase no disponible.");}
 }
 private void deliverFcmToken(String id,String token,String error){
  if(!trustedOrderPage()||isFinishing()||isDestroyed())return;
  web.evaluateJavascript("window.sgNativeFcmReceive&&window.sgNativeFcmReceive("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(token)+","+org.json.JSONObject.quote(error)+")",null);
 }
 private static final String ORDER_CHANNEL="sg_new_orders_v1";
 private void createOrderChannel(){
  NotificationManager manager=getSystemService(NotificationManager.class);
  if(manager==null)return;
  NotificationChannel channel=new NotificationChannel(ORDER_CHANNEL,"Pedidos nuevos",NotificationManager.IMPORTANCE_HIGH);
  channel.setDescription("Avisos sonoros de pedidos nuevos de SG Corredores");
  channel.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION),new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).build());
  channel.enableVibration(true);channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
  manager.createNotificationChannel(channel);
 }
 private void openOrderAlertSettings(){
  try{Intent intent=new Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);intent.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName());intent.putExtra(android.provider.Settings.EXTRA_CHANNEL_ID,ORDER_CHANNEL);startActivity(intent);}catch(Exception e){android.widget.Toast.makeText(this,"Abre Ajustes > Aplicaciones > SG Corredores > Notificaciones.",android.widget.Toast.LENGTH_LONG).show();}
 }
 private void testOrderAlert(){
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},14);android.widget.Toast.makeText(this,"Permite las notificaciones y vuelve a probar.",android.widget.Toast.LENGTH_LONG).show();return;}
  NotificationManager manager=getSystemService(NotificationManager.class);
  if(manager==null||!manager.areNotificationsEnabled()){openOrderAlertSettings();return;}
  Intent intent=new Intent(this,MainActivity.class);intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent tap=PendingIntent.getActivity(this,190,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification note=new Notification.Builder(this,ORDER_CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("SG Corredores · prueba de sonido").setContentText("Prueba local del canal de pedidos nuevos. No es un pedido real.").setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build();
  manager.notify(190,note);
 }
 private WebView printWeb; private android.print.PrintJob printJob; private boolean printLoading;
 private void printError(String message){android.widget.Toast.makeText(this,message,android.widget.Toast.LENGTH_LONG).show();}
 private void clearPrintWeb(){if(printWeb!=null){printWeb.destroy();printWeb=null;}printJob=null;printLoading=false;}
 private void printPreparedDocument(){
  if(!trustedOrderPage()||isFinishing()||isDestroyed())return;
  if(printLoading||(printJob!=null&&!printJob.isCompleted()&&!printJob.isCancelled()&&!printJob.isFailed())){printError("Hay otra impresión en curso.");return;}
  clearPrintWeb();printLoading=true;
  web.evaluateJavascript("(function(){if(typeof window.sg10NativePrintDocument!=='function')return '';var html=window.sg10NativePrintDocument();if(!html)return '';var doc=new DOMParser().parseFromString(html,'text/html');return JSON.stringify(Array.from(doc.querySelectorAll('main > article,main > section')).map(function(page){return Array.from(page.querySelectorAll('table')).map(function(t){return {title:t.querySelector('h2')?.textContent||'',date:t.querySelector('.sg-print-client p')?.textContent||'',headers:Array.from(t.tHead.rows[t.tHead.rows.length-1].cells).map(c=>c.textContent),rows:Array.from(t.tBodies[0].rows).map(r=>({bold:r.classList.contains('sg-work-print-group')||r.cells[0].tagName==='TH',cells:Array.from(r.cells).map(c=>({text:(c.textContent||'').trim(),span:c.colSpan,strike:!!c.querySelector('s'),noLoad:!!c.querySelector('s')&&!!c.querySelector('b')}))}))};});}));})()",result->{
   if(isFinishing()||isDestroyed()){printLoading=false;return;}
   try{
    Object value=new org.json.JSONTokener(result==null?"null":result).nextValue();
    if(!(value instanceof String)||((String)value).length()<3||((String)value).length()>3000000||!trustedOrderPage())throw new Exception("Documento vacío");
    org.json.JSONArray data=new org.json.JSONArray((String)value);
    SGFixedPrint adapter=new SGFixedPrint(data);
    android.print.PrintManager manager=(android.print.PrintManager)getSystemService(PRINT_SERVICE);
    if(manager==null)throw new Exception("Servicio de impresión no disponible");
    android.print.PrintAttributes attributes=new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4.asLandscape()).setMinMargins(android.print.PrintAttributes.Margins.NO_MARGINS).setColorMode(android.print.PrintAttributes.COLOR_MODE_COLOR).build();
    printJob=manager.print("SG Corredores",adapter,attributes);printLoading=false;
    final android.print.PrintJob job=printJob;final Handler handler=new Handler(Looper.getMainLooper());
    handler.postDelayed(new Runnable(){public void run(){if(isFinishing()||isDestroyed()||printJob!=job)return;if(job.isCompleted()||job.isCancelled()||job.isFailed())clearPrintWeb();else handler.postDelayed(this,2000);}},2000);
   }catch(Exception e){android.util.Log.e("SGPrint","Could not prepare fixed A4 PDF",e);clearPrintWeb();printError("No se pudo preparar el PDF. Recarga la versión web.");}
  });
 }

 @Override protected void onDestroy(){setLiveCall(false);clearPrintWeb();super.onDestroy();}
 private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
 private android.widget.TextView brandText(String value,float size,int color,float spacing){
  android.widget.TextView t=new android.widget.TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(color);t.setGravity(android.view.Gravity.CENTER);t.setLetterSpacing(spacing);t.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.NORMAL));return t;
 }
 private void showStartup(){
  android.widget.FrameLayout panel=new android.widget.FrameLayout(this);
  android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR,new int[]{0xff124534,0xff092c20,0xff061d16});panel.setBackground(bg);
  android.widget.LinearLayout column=new android.widget.LinearLayout(this);column.setOrientation(android.widget.LinearLayout.VERTICAL);column.setGravity(android.view.Gravity.CENTER);column.setPadding(dp(20),0,dp(20),0);
  android.widget.FrameLayout.LayoutParams center=new android.widget.FrameLayout.LayoutParams(-1,-2,android.view.Gravity.CENTER);panel.addView(column,center);
  android.widget.ImageView logo=new android.widget.ImageView(this);logo.setImageResource(R.drawable.sglogo);logo.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);logo.setContentDescription("SG Corredores");
  int side=Math.min(dp(224),Math.min((int)(getResources().getDisplayMetrics().widthPixels*.62f),(int)(getResources().getDisplayMetrics().heightPixels*.34f)));
  column.addView(logo,new android.widget.LinearLayout.LayoutParams(side,side));
  android.widget.TextView name=brandText("SERRANO GAGO",25,0xfff1d59a,.13f);android.widget.LinearLayout.LayoutParams nameParams=new android.widget.LinearLayout.LayoutParams(-1,-2);nameParams.topMargin=dp(12);column.addView(name,nameParams);
  android.widget.TextView subtitle=brandText("CORREDORES",12,0xffd5b66e,.32f);android.widget.LinearLayout.LayoutParams subParams=new android.widget.LinearLayout.LayoutParams(-1,-2);subParams.topMargin=dp(6);column.addView(subtitle,subParams);
  android.widget.ProgressBar progress=new android.widget.ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setIndeterminate(true);progress.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(0xffd5b66e));android.widget.LinearLayout.LayoutParams p=new android.widget.LinearLayout.LayoutParams(dp(96),dp(4));p.topMargin=dp(24);column.addView(progress,p);
  startup=panel;root.addView(panel,new android.widget.FrameLayout.LayoutParams(-1,-1));startupHandler.postDelayed(this::dismissStartup,6000);
 }
 private void dismissStartup(){
  if(startup==null)return;android.view.View panel=startup;startup=null;startupHandler.removeCallbacksAndMessages(null);panel.animate().alpha(0f).setDuration(180).withEndAction(()->root.removeView(panel)).start();
 }
 private void pasteNativeText(String id){
  if(!trustedOrderPage()||!hasWindowFocus())return;
  String value="",error="";
  try{
   android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
   ClipData clip=clipboard==null?null:clipboard.getPrimaryClip();
   StringBuilder text=new StringBuilder();
   if(clip!=null)for(int i=0;i<clip.getItemCount();i++){CharSequence part=clip.getItemAt(i).getText();if(part!=null){if(text.length()>0)text.append('\n');text.append(part);}}
   value=text.toString();if(value.trim().isEmpty())error="No hay texto copiado. Copia el mensaje de WhatsApp y vuelve a pulsar Pegar.";
   else if(value.length()>30000){error="El mensaje supera el límite. Cópialo en varias partes.";value="";}
  }catch(Exception e){error="Android no permitió leer el portapapeles. Mantén pulsado el campo y elige Pegar.";}
  if(trustedOrderPage())web.evaluateJavascript("window.sgNativePasteReceive ? window.sgNativePasteReceive("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(value)+","+org.json.JSONObject.quote(error)+") : false",null);
 }
 private boolean trustedMediaOrigin(Uri u){return u!=null&&"https".equals(u.getScheme())&&"sg-corredores.github.io".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null;}
 private boolean trustedOrderPage(){Uri u=Uri.parse(web.getUrl()==null?"":web.getUrl());return "https".equals(u.getScheme())&&"sg-corredores.github.io".equals(u.getHost())&&"/sg-corredores-app/Index.html".equals(u.getPath())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null;}
 private void openNativePhotos(String id){
  photoRequestId=id;
  try{
   if(Build.VERSION.SDK_INT>=33){
    Intent picker=new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES);
    picker.setType("image/*");
    int limit=Math.min(4,android.provider.MediaStore.getPickImagesMaxLimit());
    if(limit>1)picker.putExtra(android.provider.MediaStore.EXTRA_PICK_IMAGES_MAX,limit);
    try{startActivityForResult(picker,15);return;}catch(ActivityNotFoundException unavailable){/* use fallback below */}
   }
   Intent picker=new Intent(Intent.ACTION_GET_CONTENT);
   picker.addCategory(Intent.CATEGORY_OPENABLE);picker.setType("image/*");picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   try{startActivityForResult(picker,15);}catch(ActivityNotFoundException unavailable){
    picker.setAction(Intent.ACTION_OPEN_DOCUMENT);startActivityForResult(picker,15);
   }
  }catch(Exception e){photoRequestId=null;nativePhotoEvent(id,"error","Android no pudo abrir la galería. Prueba Otros archivos.",null);}
 }
 private void nativePhotoEvent(String id,String kind,String value,ValueCallback<String> callback){
  if(isFinishing()||isDestroyed()||!trustedOrderPage()){if(callback!=null)callback.onReceiveValue("false");return;}
  web.evaluateJavascript("window.sgNativePhotoReceive ? window.sgNativePhotoReceive("+org.json.JSONObject.quote(id)+","+org.json.JSONObject.quote(kind)+","+org.json.JSONObject.quote(value)+") : false",callback);
 }
 private android.graphics.Bitmap decodeSelectedPhoto(Uri uri) throws Exception{
  if(Build.VERSION.SDK_INT>=28){
   android.graphics.ImageDecoder.Source source=android.graphics.ImageDecoder.createSource(getContentResolver(),uri);
   return android.graphics.ImageDecoder.decodeBitmap(source,(decoder,info,src)->{int w=info.getSize().getWidth(),h=info.getSize().getHeight();double scale=Math.min(1.0,2600.0/Math.max(w,h));decoder.setTargetSize(Math.max(1,(int)Math.round(w*scale)),Math.max(1,(int)Math.round(h*scale)));decoder.setAllocator(android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE);});
  }
  android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();options.inJustDecodeBounds=true;
  try(java.io.InputStream in=getContentResolver().openInputStream(uri)){android.graphics.BitmapFactory.decodeStream(in,null,options);}
  options.inJustDecodeBounds=false;options.inSampleSize=1;while(Math.max(options.outWidth,options.outHeight)/options.inSampleSize>3000)options.inSampleSize*=2;
  try(java.io.InputStream in=getContentResolver().openInputStream(uri)){return android.graphics.BitmapFactory.decodeStream(in,null,options);}
 }
 private String encodeSelectedPhoto(Uri uri)throws Exception{
  android.graphics.Bitmap bitmap=decodeSelectedPhoto(uri);if(bitmap==null)throw new java.io.IOException("No se pudo leer la imagen");
  try{
   java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
   int quality=91;while(true){out.reset();if(!bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG,quality,out))throw new java.io.IOException("No se pudo convertir la imagen");
    if(out.size()<=950000)return android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
    if(quality>65){quality-=8;continue;}
    int w=Math.max(1,(int)(bitmap.getWidth()*.8)),h=Math.max(1,(int)(bitmap.getHeight()*.8));if(Math.max(w,h)<600)throw new java.io.IOException("Imagen demasiado grande");
    android.graphics.Bitmap smaller=android.graphics.Bitmap.createScaledBitmap(bitmap,w,h,true);if(smaller!=bitmap){bitmap.recycle();bitmap=smaller;}quality=82;
   }
  }finally{bitmap.recycle();}
 }
 private void sendNativePhotos(String id,java.util.List<String> data,int index,int offset){
  if(index>=data.size()){nativePhotoEvent(id,"done","",null);return;}
  String encoded=data.get(index);
  if(offset<0){nativePhotoEvent(id,"start","",r->{if("true".equals(r))sendNativePhotos(id,data,index,0);});return;}
  if(offset>=encoded.length()){nativePhotoEvent(id,"end","",r->{if("true".equals(r))sendNativePhotos(id,data,index+1,-1);});return;}
  int end=Math.min(encoded.length(),offset+48000);
  nativePhotoEvent(id,"chunk",encoded.substring(offset,end),r->{if("true".equals(r))sendNativePhotos(id,data,index,end);});
 }
 private void receiveNativePhotos(int result,Intent intent){
  String id=photoRequestId;photoRequestId=null;if(id==null)return;
  if(result!=RESULT_OK||intent==null){nativePhotoEvent(id,"done","",null);return;}
  java.util.LinkedHashSet<Uri> uris=new java.util.LinkedHashSet<>();ClipData clip=intent.getClipData();
  if(clip!=null)for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();if(u!=null&&"content".equals(u.getScheme()))uris.add(u);}
  Uri one=intent.getData();if(one!=null&&"content".equals(one.getScheme()))uris.add(one);
  if(uris.isEmpty()||uris.size()>4){nativePhotoEvent(id,"error",uris.isEmpty()?"Android no entregó ninguna foto.":"Selecciona un máximo de cuatro fotos.",null);return;}
  new Thread(()->{try{java.util.ArrayList<String> data=new java.util.ArrayList<>();for(Uri u:uris)data.add(encodeSelectedPhoto(u));runOnUiThread(()->sendNativePhotos(id,data,0,-1));}catch(Exception e){runOnUiThread(()->nativePhotoEvent(id,"error","No se pudo leer la foto seleccionada. Prueba con otra imagen o una captura.",null));}}).start();
 }
 private void checkUpdate(){
 new Thread(()->{try{
 java.net.URL url=new java.net.URL("https://api.github.com/repos/SG-corredores/sg-corredores-app/releases/latest");
 java.net.HttpURLConnection c=(java.net.HttpURLConnection)url.openConnection();c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setRequestProperty("Accept","application/vnd.github+json");
 String json;try(java.io.InputStream in=c.getInputStream();java.util.Scanner sc=new java.util.Scanner(in,"UTF-8")){json=sc.useDelimiter("\\A").next();}finally{c.disconnect();}
 org.json.JSONObject release=new org.json.JSONObject(json);String tag=release.getString("tag_name");String current=getPackageManager().getPackageInfo(getPackageName(),0).versionName;
 if(!tag.matches("android-10\\.0\\.0-rc\\.[0-9]+")||!current.matches("10\\.0\\.0-rc\\.[0-9]+"))throw new Exception("Versión no reconocida");
 if(Integer.parseInt(tag.substring(tag.lastIndexOf('.')+1))<=Integer.parseInt(current.substring(current.lastIndexOf('.')+1))){runOnUiThread(()->new AlertDialog.Builder(this).setMessage("Ya tienes la última versión publicada.").setPositiveButton("Aceptar",null).show());return;}
 String apk="https://github.com/SG-corredores/sg-corredores-app/releases/download/"+tag+"/SG-Corredores.apk";
 runOnUiThread(()->new AlertDialog.Builder(this).setTitle("Nueva actualización").setMessage(tag).setNegativeButton("Cancelar",null).setPositiveButton("Descargar",(d,w)->downloadUpdate(apk)).show());
 }catch(Exception e){runOnUiThread(()->new AlertDialog.Builder(this).setMessage("No se pudo consultar una actualización publicada.").setPositiveButton("Aceptar",null).show());}}).start();
 }
 private void downloadUpdate(String apk){
 if(!getPackageManager().canRequestPackageInstalls()){new AlertDialog.Builder(this).setMessage("Autoriza instalar aplicaciones desde SG Corredores y vuelve a buscar la actualización.").setPositiveButton("Permitir",(d,w)->startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName())))).setNegativeButton("Cancelar",null).show();return;}
 try{DownloadManager dm=(DownloadManager)getSystemService(DOWNLOAD_SERVICE);DownloadManager.Request req=new DownloadManager.Request(Uri.parse(apk));req.setTitle("SG Corredores");req.setMimeType("application/vnd.android.package-archive");req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);updateId=dm.enqueue(req);getPreferences(0).edit().putLong("updateId",updateId).apply();pollUpdate();}catch(Exception e){android.widget.Toast.makeText(this,"No se pudo descargar",1).show();}
 }
 private void pollUpdate(){if(updateId<0)return;DownloadManager dm=(DownloadManager)getSystemService(DOWNLOAD_SERVICE);try(android.database.Cursor c=dm.query(new DownloadManager.Query().setFilterById(updateId))){if(!c.moveToFirst())return;int status=c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));if(status==DownloadManager.STATUS_SUCCESSFUL){Uri uri=dm.getUriForDownloadedFile(updateId);updateId=-1;getPreferences(0).edit().remove("updateId").apply();Intent i=new Intent(Intent.ACTION_VIEW);i.setDataAndType(uri,"application/vnd.android.package-archive");i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivity(i);return;}if(status==DownloadManager.STATUS_FAILED){updateId=-1;getPreferences(0).edit().remove("updateId").apply();android.widget.Toast.makeText(this,"Descarga fallida",1).show();return;}}catch(Exception e){return;}new Handler(Looper.getMainLooper()).postDelayed(()->{if(!isFinishing()&&!isDestroyed())pollUpdate();},1500);}
 private void openEmailLink(){ final android.widget.EditText field=new android.widget.EditText(this);field.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);field.setHint("Pega el enlace de acceso del correo");new AlertDialog.Builder(this).setTitle("Acceder desde el correo").setMessage("Copia el enlace del correo sin abrirlo y pégalo aquí.").setView(field).setNegativeButton("Cancelar",null).setPositiveButton("Abrir",(d,w)->{Uri u=Uri.parse(field.getText().toString().trim());if("https".equals(u.getScheme())&&"zyzcnosaavvcijsmcowq.supabase.co".equals(u.getHost())&&"/auth/v1/verify".equals(u.getPath())&&"https://sg-corredores.github.io/sg-corredores-app/Index.html".equals(u.getQueryParameter("redirect_to"))&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)){web.loadUrl(u.toString());}else new AlertDialog.Builder(this).setMessage("Enlace de acceso no válido. Solicita uno nuevo desde la aplicación.").setPositiveButton("Aceptar",null).show();}).show();}
 public void onRequestPermissionsResult(int r,String[] p,int[] g){super.onRequestPermissionsResult(r,p,g);if(r==13&&pending!=null){boolean ok=g.length>0;for(int x:g)ok&=x==PackageManager.PERMISSION_GRANTED;PermissionRequest request=pending;pending=null;if(ok&&trustedMediaOrigin(request.getOrigin()))request.grant(request.getResources());else request.deny();}}
 protected void onActivityResult(int r,int c,Intent d){super.onActivityResult(r,c,d);if(r==15){receiveNativePhotos(c,d);return;}if(r==12&&files!=null){ValueCallback<Uri[]> callback=files;files=null;java.util.LinkedHashSet<Uri> selected=new java.util.LinkedHashSet<>();Uri output=captureUri;captureUri=null;if(c==RESULT_OK&&d!=null){ClipData clip=d.getClipData();if(clip!=null){for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();if(u!=null&&"content".equals(u.getScheme()))selected.add(u);}}Uri single=d.getData();if(single!=null&&"content".equals(single.getScheme()))selected.add(single);if(selected.isEmpty()){Uri[] parsed=WebChromeClient.FileChooserParams.parseResult(c,d);if(parsed!=null)for(Uri u:parsed)if(u!=null&&"content".equals(u.getScheme()))selected.add(u);}}if(c==RESULT_OK&&selected.isEmpty()&&output!=null){try(android.database.Cursor size=getContentResolver().query(output,new String[]{android.provider.OpenableColumns.SIZE},null,null,null)){if(size!=null&&size.moveToFirst()&&size.getLong(0)>0)selected.add(output);}catch(Exception ignored){}}if(output!=null)revokeUriPermission(output,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);callback.onReceiveValue(selected.isEmpty()?null:selected.toArray(new Uri[0]));if(c==RESULT_OK&&selected.isEmpty())android.widget.Toast.makeText(this,"No se recibió la foto. Vuelve a seleccionarla.",android.widget.Toast.LENGTH_LONG).show();}}
 protected void onPause(){CookieManager.getInstance().flush();super.onPause();}
 public void onBackPressed(){if(web==null){super.onBackPressed();return;}web.evaluateJavascript("(function(){var m=document.getElementById('sgImport');if(m&&m.style.display==='block'){if(confirm('¿Cerrar la importación del pedido?'))m.style.display='none';return true;}var b=document.getElementById('sgBackBtn');if(b&&!b.disabled&&typeof window.sg10Back==='function'){window.sg10Back();return true;}return false;})()",result->{if(!"true".equals(result)){new AlertDialog.Builder(this).setMessage("¿Salir de SG Corredores?").setNegativeButton("Cancelar",null).setPositiveButton("Salir",(d,w)->finish()).show();}});}
}