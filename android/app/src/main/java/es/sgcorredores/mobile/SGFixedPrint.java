package es.sgcorredores.mobile;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import org.json.*;
import java.util.*;
import java.io.FileOutputStream;

/** Device-independent A4 landscape print geometry, in PDF points (72/in). */
final class SGFixedPrint extends PrintDocumentAdapter {
    private static final int WIDTH=842, HEIGHT=595;
    private static final float COL=368.5f, GAP=16f, LEFT=(WIDTH-2*COL-GAP)/2f;
    private static final float TOP=24f, BOTTOM=571f, FONT=11f, LINE=14f, PAD=2f;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final ArrayList<Sheet> sheets=new ArrayList<>();
    private static class Cell {
        String text; int span; boolean strike;
        Cell(String t,int n,boolean s){text=t;span=n;strike=s;}
    }
    private static class Row {
        ArrayList<Cell> cells=new ArrayList<>(); boolean bold;
    }
    private static class Table {
        String title,date; float[] widths; Row headers; ArrayList<Row> rows=new ArrayList<>();
    }
    private static class Fragment {
        Row row; int start,count; Fragment(Row r,int s,int n){row=r;start=s;count=n;}
    }
    private static class Column {
        Table table; ArrayList<Fragment> parts=new ArrayList<>();
        Column(Table t){table=t;}
    }
    private static class Sheet { Column left,right; }
    SGFixedPrint(JSONArray data) throws JSONException {
        for(int i=0;i<data.length();i++){
            JSONArray group=data.getJSONArray(i);
            if(group.length()>2)throw new JSONException("Invalid print columns");
            ArrayList<Column> a=group.length()>0?paginate(parse(group.getJSONObject(0))):new ArrayList<>();
            ArrayList<Column> b=group.length()>1?paginate(parse(group.getJSONObject(1))):new ArrayList<>();
            for(int j=0;j<Math.max(a.size(),b.size());j++){
                Sheet page=new Sheet();if(j<a.size())page.left=a.get(j);if(j<b.size())page.right=b.get(j);sheets.add(page);
            }
        }
        if(sheets.isEmpty())throw new JSONException("No pages");
    }
    private Table parse(JSONObject data) throws JSONException {
        Table t=new Table();t.title=data.optString("title");t.date=data.optString("date");
        JSONArray h=data.getJSONArray("headers");if(h.length()!=2&&h.length()!=5)throw new JSONException("Invalid header");
        float[] weights=h.length()==2?new float[]{.72f,.28f}:new float[]{.15f,.36f,.15f,.18f,.16f};
        t.widths=new float[weights.length];for(int i=0;i<weights.length;i++)t.widths[i]=COL*weights[i];
        t.headers=new Row();t.headers.bold=true;
        for(int i=0;i<h.length();i++)t.headers.cells.add(new Cell(h.getString(i),1,false));
        JSONArray rows=data.getJSONArray("rows");
        for(int j=0;j<rows.length();j++){
            JSONObject item=rows.getJSONObject(j);Row row=new Row();row.bold=item.optBoolean("bold");
            JSONArray cells=item.getJSONArray("cells");int total=0;
            for(int k=0;k<cells.length();k++){
                JSONObject c=cells.getJSONObject(k);int span=Math.max(1,c.optInt("span",1));total+=span;
                row.cells.add(new Cell(c.optString("text"),span,c.optBoolean("strike")&&!c.optBoolean("noLoad")));
            }
            if(total!=t.widths.length)throw new JSONException("Invalid row span");
            t.rows.add(row);
        }
        return t;
    }
    private void font(float size,boolean bold){
        paint.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));paint.setTextSize(size);paint.setStyle(Paint.Style.FILL);paint.setColor(Color.BLACK);paint.setStrikeThruText(false);
    }
    private ArrayList<String> wrap(String text,float width,float size,boolean bold){
        font(size,bold);ArrayList<String> out=new ArrayList<>();
        for(String paragraph:text.split("\\r?\\n",-1)){
            String remaining=paragraph.trim();
            if(remaining.isEmpty()){out.add("");continue;}
            while(!remaining.isEmpty()){
                int n=paint.breakText(remaining,true,width,null);
                if(n<=0)n=Character.charCount(remaining.codePointAt(0));
                if(n<remaining.length()){
                    if(n>0&&Character.isHighSurrogate(remaining.charAt(n-1)))n--;
                    if(n==0)n=Character.charCount(remaining.codePointAt(0));
                    int space=remaining.lastIndexOf(' ',n-1);
                    if(space>0&&space>=n/2)n=space;
                }
                out.add(remaining.substring(0,n).trim());remaining=remaining.substring(n).trim();
            }
        }
        return out;
    }
    private float cellWidth(Table t,int first,int span){float w=0;for(int i=first;i<first+span;i++)w+=t.widths[i];return w;}
    private int lineCount(Table t,Row row){
        int max=1,index=0;for(Cell c:row.cells){max=Math.max(max,wrap(c.text,cellWidth(t,index,c.span)-2*PAD,FONT,row.bold).size());index+=c.span;}return max;
    }
    private float headerHeight(Table t){return 17f*wrap(t.title,COL-4,14f,true).size()+14f*wrap(t.date,COL-4,11f,false).size()+6f+lineCount(t,t.headers)*LINE+2*PAD;}
    private ArrayList<Column> paginate(Table t){
        ArrayList<Column> cols=new ArrayList<>();Column col=new Column(t);cols.add(col);
        float start=TOP+headerHeight(t), y=start;if(start+LINE+2*PAD>BOTTOM)throw new IllegalArgumentException("Print title too long");
        for(Row row:t.rows){
            int lines=lineCount(t,row),offset=0;
            if(lines*LINE+2*PAD<=BOTTOM-start&&y+lines*LINE+2*PAD>BOTTOM){col=new Column(t);cols.add(col);y=start;}
            while(offset<lines){
                int fit=(int)((BOTTOM-y-2*PAD)/LINE);
                if(fit<1){col=new Column(t);cols.add(col);y=start;continue;}
                int n=Math.min(fit,lines-offset);col.parts.add(new Fragment(row,offset,n));y+=n*LINE+2*PAD;offset+=n;
            }
        }return cols;
    }
    private float centered(Canvas canvas,String text,float x,float y,float size,float step,boolean bold,int color){
        for(String line:wrap(text,COL-4,size,bold)){font(size,bold);paint.setColor(color);canvas.drawText(line,x+(COL-paint.measureText(line))/2,y+size,paint);y+=step;}return y;
    }
    private float drawRow(Canvas canvas,Table table,Row row,float x,float y,int firstLine,int count){
        float h=count*LINE+2*PAD;int index=0;
        for(Cell cell:row.cells){
            float w=cellWidth(table,index,cell.span);
            paint.setStyle(Paint.Style.STROKE);paint.setColor(0xff777777);paint.setStrokeWidth(.45f);canvas.drawRect(x,y,x+w,y+h,paint);
            ArrayList<String> lines=wrap(cell.text,w-2*PAD,FONT,row.bold);
            font(FONT,row.bold);paint.setStrikeThruText(cell.strike);
            for(int j=0;j<count&&firstLine+j<lines.size();j++)canvas.drawText(lines.get(firstLine+j),x+PAD,y+PAD+FONT+j*LINE,paint);
            paint.setStrikeThruText(false);index+=cell.span;x+=w;
        }return y+h;
    }
    private void drawColumn(Canvas canvas,Column col,float x){
        if(col==null)return;Table t=col.table;float y=TOP;
        y=centered(canvas,t.title,x,y,14f,17f,true,0xff174b35);
        y=centered(canvas,t.date,x,y,11f,14f,false,Color.BLACK)+6f;
        y=drawRow(canvas,t,t.headers,x,y,0,lineCount(t,t.headers));
        for(Fragment part:col.parts)y=drawRow(canvas,t,part.row,x,y,part.start,part.count);
    }
    @Override public void onLayout(PrintAttributes oldAttributes,PrintAttributes newAttributes,CancellationSignal cancel,LayoutResultCallback callback,Bundle extras){
        if(cancel.isCanceled()){callback.onLayoutCancelled();return;}
        callback.onLayoutFinished(new PrintDocumentInfo.Builder("SG-Corredores.pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(sheets.size()).build(),true);
    }
    private boolean wanted(int page,PageRange[] ranges){for(PageRange r:ranges)if(page>=r.getStart()&&page<=r.getEnd())return true;return false;}
    @Override public void onWrite(PageRange[] ranges,ParcelFileDescriptor destination,CancellationSignal cancel,WriteResultCallback callback){
        new Thread(()->{
            ArrayList<PageRange> written=new ArrayList<>();
            PdfDocument pdf=new PdfDocument();
            try(FileOutputStream stream=new FileOutputStream(destination.getFileDescriptor())){
                for(int i=0;i<sheets.size();i++){
                    if(cancel.isCanceled()){callback.onWriteCancelled();return;}
                    if(!wanted(i,ranges))continue;
                    PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(WIDTH,HEIGHT,i+1).create());
                    Canvas canvas=page.getCanvas();canvas.drawColor(Color.WHITE);
                    Sheet sheet=sheets.get(i);drawColumn(canvas,sheet.left,LEFT);drawColumn(canvas,sheet.right,LEFT+COL+GAP);pdf.finishPage(page);
                    written.add(new PageRange(i,i));
                }
                if(cancel.isCanceled()){callback.onWriteCancelled();return;}
                pdf.writeTo(stream);stream.flush();callback.onWriteFinished(written.toArray(new PageRange[0]));
            }catch(Exception e){android.util.Log.e("SGPrint","Fixed PDF write failed",e);callback.onWriteFailed("No se pudo generar el PDF A4");}finally{try{pdf.close();}catch(Exception ignored){}}
        },"SG-FixedPrint").start();
    }
}
