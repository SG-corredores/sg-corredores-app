package es.sgcorredores.mobile;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * Draft adapter for real customer messages only. The server must issue distinct,
 * short-lived action capabilities; never treat an event ID as authorization.
 * Do not enable the producer until its scoped action endpoint is implemented.
 */
public final class AutoMessageActions extends BroadcastReceiver {
 private static final String CHANNEL="sg_client_chat_v1";
 private static final String REPLY="es.sgcorredores.mobile.AUTO_REPLY";
 private static final String READ="es.sgcorredores.mobile.AUTO_READ";
 private static final String INPUT="sg_auto_reply";
 private static final String ENDPOINT="https://zyzcnosaavvcijsmcowq.supabase.co/functions/v1/sg10-auto-message-action";
 private static boolean event(String s){return s!=null&&s.matches("[0-9]{1,18}");}
 private static boolean capability(String s){return s!=null&&s.matches("[a-f0-9]{64}");}
 private static boolean permitted(Context c){
  return Build.VERSION.SDK_INT<33||c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED;
 }
 private static PendingIntent action(Context c,String kind,String id,String cap,boolean reply){
  Intent i=new Intent(c,AutoMessageActions.class).setAction(kind)
   .setData(Uri.parse("sg-auto://action/"+(reply?"reply/":"read/")+id))
   .putExtra("event",id).putExtra("capability",cap);
  return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_UPDATE_CURRENT|
   (reply&&Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:reply?0:PendingIntent.FLAG_IMMUTABLE));
 }
 static void post(Context c,Map<String,String> payload){
  String id=payload.get("event"),sender=payload.get("sender"),body=payload.get("body");
  String read=payload.get("read_capability"),reply=payload.get("reply_capability");
  if(!event(id)||sender==null||sender.trim().isEmpty()||sender.length()>120||body==null||body.trim().isEmpty()||body.length()>800||
     !capability(read)||!capability(reply)||read.equals(reply)||!permitted(c))return;
  NotificationManager manager=c.getSystemService(NotificationManager.class);
  if(manager==null||!manager.areNotificationsEnabled())return;
  NotificationChannel channel=new NotificationChannel(CHANNEL,"Mensajes de clientes",NotificationManager.IMPORTANCE_DEFAULT);
  manager.createNotificationChannel(channel);
  Person me=new Person.Builder().setName("SG Corredores").build();
  Person from=new Person.Builder().setName(sender).build();
  NotificationCompat.MessagingStyle style=new NotificationCompat.MessagingStyle(me).addMessage(body,System.currentTimeMillis(),from);
  RemoteInput input=new RemoteInput.Builder(INPUT).setLabel("Responder al cliente").build();
  NotificationCompat.Action answer=new NotificationCompat.Action.Builder(android.R.drawable.ic_menu_send,"Responder",action(c,REPLY,id,reply,true))
   .addRemoteInput(input).setAllowGeneratedReplies(false).setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build();
  NotificationCompat.Action mark=new NotificationCompat.Action.Builder(android.R.drawable.ic_menu_view,"Marcar leído",action(c,READ,id,read,false))
   .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build();
  PendingIntent open=PendingIntent.getActivity(c,id.hashCode(),new Intent(c,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification note=new NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_email)
   .setCategory(NotificationCompat.CATEGORY_MESSAGE).setStyle(style).addAction(answer).addInvisibleAction(mark)
   .setContentIntent(open).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(false).build();
  manager.notify("sg-chat-"+id,0,note);
 }
 @Override public void onReceive(Context c,Intent intent){
  String action=intent.getAction(),id=intent.getStringExtra("event"),cap=intent.getStringExtra("capability");
  boolean reply=REPLY.equals(action);
  if((!reply&&!READ.equals(action))||!event(id)||!capability(cap))return;
  String body="";
  if(reply){android.os.Bundle data=RemoteInput.getResultsFromIntent(intent);CharSequence value=data==null?null:data.getCharSequence(INPUT);
   if(value==null)return;body=value.toString().trim();if(body.isEmpty()||body.length()>800)return;}
  final String message=body;
  final PendingResult pending=goAsync();
  new Thread(()->{
   HttpURLConnection conn=null;
   try{
    JSONObject json=new JSONObject().put("event",id).put("action",reply?"reply":"read").put("capability",cap);
    if(reply)json.put("body",message);
    conn=(HttpURLConnection)new URL(ENDPOINT).openConnection();
    conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(3500);conn.setReadTimeout(3500);
    conn.setRequestMethod("POST");conn.setDoOutput(true);conn.setRequestProperty("Content-Type","application/json");
    try(java.io.OutputStream out=conn.getOutputStream()){out.write(json.toString().getBytes(StandardCharsets.UTF_8));}
    if(conn.getResponseCode()==200){
     // Only explicit server acknowledgement counts as success.
     String response;
     try(java.io.InputStream in=conn.getInputStream()){byte[] bytes=new byte[512];int n=in.read(bytes);response=n>0?new String(bytes,0,n,StandardCharsets.UTF_8):"";}
     if(new JSONObject(response).optBoolean("ok",false)){NotificationManager manager=c.getSystemService(NotificationManager.class);if(manager!=null)manager.cancel("sg-chat-"+id,0);}
    }
   }catch(Exception ignored){/* Keep original notification on failure; never report delivery. */}
   finally{if(conn!=null)conn.disconnect();pending.finish();}
  },"sg-auto-action").start();
 }
}
