package es.sgcorredores.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public class CameraCaptureProvider extends ContentProvider {
 private static File folder(android.content.Context c){return new File(c.getCacheDir(),"camera-captures");}
 static Uri create(android.content.Context c, boolean video) throws java.io.IOException {
  File dir=folder(c);
  if(!dir.exists()&&!dir.mkdirs())throw new java.io.IOException("No se pudo preparar la cámara");
  File[] old=dir.listFiles();if(old!=null)for(File f:old)if(System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
  File file=File.createTempFile("capture-",video?".mp4":".jpg",dir);
  return new Uri.Builder().scheme("content").authority(c.getPackageName()+".camera").appendPath(file.getName()).build();
 }
 private File file(Uri uri){
  String name=uri.getLastPathSegment();
  if(uri.getPathSegments().size()!=1||name==null||!name.matches("capture-[A-Za-z0-9_-]+\\.(jpg|mp4)"))throw new SecurityException("Invalid capture URI");
  return new File(folder(getContext()),name);
 }
 public boolean onCreate(){return true;}
 public String getType(Uri uri){return file(uri).getName().endsWith(".mp4")?"video/mp4":"image/jpeg";}
 public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
  File f=file(uri);String[] cols=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
  MatrixCursor cursor=new MatrixCursor(cols);Object[] row=new Object[cols.length];
  for(int i=0;i<cols.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(cols[i]))row[i]=f.getName();else if(OpenableColumns.SIZE.equals(cols[i]))row[i]=f.length();}
  cursor.addRow(row);return cursor;
 }
 public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{return ParcelFileDescriptor.open(file(uri),ParcelFileDescriptor.parseMode(mode));}
 public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
 public int update(Uri uri,ContentValues values,String selection,String[] args){throw new UnsupportedOperationException();}
 public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
}
