package es.sgcorredores.mobile;
import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.*;
// Ongoing notification that lets Android keep the microphone open during a voice call with Aguacatín.
public class LiveCallService extends Service {
 static volatile Runnable hangUp;
 private static final String CHANNEL="sg_live_call_v1",HANG_UP="es.sgcorredores.mobile.HANG_UP";
 private static final long LIMIT=17*60_000L;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private PowerManager.WakeLock awake;
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent!=null&&HANG_UP.equals(intent.getAction())){Runnable end=hangUp;if(end!=null)end.run();stopSelf();return START_NOT_STICKY;}
  try{
   NotificationManager manager=getSystemService(NotificationManager.class);
   NotificationChannel channel=new NotificationChannel(CHANNEL,"Llamada con Aguacatín",NotificationManager.IMPORTANCE_LOW);
   channel.setDescription("Se muestra mientras hablas con Aguacatín");
   manager.createNotificationChannel(channel);
   Intent open=new Intent(this,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
   PendingIntent tap=PendingIntent.getActivity(this,191,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   PendingIntent end=PendingIntent.getService(this,192,new Intent(this,LiveCallService.class).setAction(HANG_UP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   Notification.Builder note=new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("Hablando con Aguacatín").setContentText("El micrófono está abierto").setContentIntent(tap).setOngoing(true).setVisibility(Notification.VISIBILITY_PUBLIC)
    .addAction(new Notification.Action.Builder(null,"Colgar",end).build());
   if(Build.VERSION.SDK_INT>=31)note.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
   if(Build.VERSION.SDK_INT>=30)startForeground(191,note.build(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);else startForeground(191,note.build());
  }catch(RuntimeException e){android.util.Log.w("SGLive","Could not keep the call in background",e);stopSelf();return START_NOT_STICKY;}
  if(awake==null){awake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"sgcorredores:live");awake.setReferenceCounted(false);}
  awake.acquire(LIMIT);
  handler.removeCallbacksAndMessages(null);
  handler.postDelayed(()->{Runnable end=hangUp;if(end!=null)end.run();stopSelf();},LIMIT);
  return START_NOT_STICKY;
 }
 @Override public void onDestroy(){handler.removeCallbacksAndMessages(null);if(awake!=null&&awake.isHeld())awake.release();super.onDestroy();}
}
