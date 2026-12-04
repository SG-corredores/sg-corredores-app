package es.sgcorredores.mobile;
import android.app.*;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
public class OrderMessagingService extends FirebaseMessagingService {
 @Override public void onMessageReceived(RemoteMessage message){
  String kind=message.getData().get("kind");
  if("mensaje_cliente".equals(kind)){AutoMessageActions.post(this,message.getData());return;}
  if(!"nuevo_pedido".equals(kind)&&!"pedido_cliente".equals(kind))return;
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
  NotificationManager manager=getSystemService(NotificationManager.class);
  if(manager==null||!manager.areNotificationsEnabled())return;
  String id=message.getData().get("event");
  if(id==null||!id.matches("[0-9]{1,18}"))return;
  int number=id.hashCode()&0x7fffffff;
  Intent intent=new Intent(this,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent tap=PendingIntent.getActivity(this,number,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification note=new Notification.Builder(this,"sg_new_orders_v1").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("SG Corredores").setContentText("Nuevo pedido recibido").setContentIntent(tap).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build();
  manager.notify("sg-order-"+id,number,note);
 }
}
