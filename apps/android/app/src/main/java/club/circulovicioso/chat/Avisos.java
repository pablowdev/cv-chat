package club.circulovicioso.chat;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

// Los avisos que manda el servidor por Firebase. Llegan cerrados para este celular ("enc", Sellado/Claves): se abren
// aca y se muestran como los de la pagina (sw.js): titulo, texto, el mismo "tag" reemplaza al anterior y tocarlo abre
// la app en ese canal o en esa direccion (Lanzador, ACCION_AVISO).
public class Avisos extends FirebaseMessagingService {
    static final String CANAL = "avisos";
    private static final int ID = 1;
    private static Bitmap icono;
    private static String iconoDe;

    static void crearCanal(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CANAL, c.getString(R.string.canal_avisos), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(c.getString(R.string.canal_avisos_detalle));
        ch.enableVibration(true);
        ch.setShowBadge(true);
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    // Si los avisos pueden verse: el permiso (Android 13 o mas) y que no esten apagados en los ajustes de Android
    static boolean habilitados(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = c.getSystemService(NotificationManager.class).getNotificationChannel(CANAL);
            if (ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    @Override
    public void onNewToken(String token) {
        getSharedPreferences("cvchat", MODE_PRIVATE).edit().putString("fcm", token).apply();
        // (si la app esta abierta, la pagina lo anota en el servidor enseguida; si no, la proxima vez que se abra)
        Lanzador.avisarALaPagina("cvapp-token");
    }

    @Override
    public void onMessageReceived(RemoteMessage m) {
        String titulo = null, texto = null, url = null, canal = null, tag = null, icono = null;
        Map<String, String> d = m.getData();
        String enc = d.get("enc");
        if (enc != null) {
            try {
                JSONObject j = new JSONObject(new String(Claves.de(this).abrir(enc), StandardCharsets.UTF_8).trim());
                titulo = valor(j, "title");
                texto = valor(j, "body");
                url = valor(j, "url");
                canal = valor(j, "channelCode");
                tag = valor(j, "tag");
                icono = valor(j, "icon");
            } catch (Exception e) {
                Log.w("CVChat", "aviso que no se pudo abrir: " + e.getMessage());
            }
        }
        if (titulo == null && texto == null && m.getNotification() != null) {
            titulo = m.getNotification().getTitle();
            texto = m.getNotification().getBody();
        }
        // (no se pudo abrir: un aviso sin el contenido, antes que perderlo)
        if (titulo == null && texto == null) texto = getString(R.string.aviso_generico);
        if (titulo == null) titulo = "CV Chat";
        if (texto == null) texto = "";
        mostrar(this, titulo, texto, url, canal, tag, icono);
    }

    private static String valor(JSONObject j, String k) {
        if (!j.has(k) || j.isNull(k)) return null;
        String s = j.optString(k, null);
        return s == null || s.isEmpty() ? null : s;
    }

    static void mostrar(Context c, String titulo, String texto, String url, String canal, String tag, String iconoUrl) {
        if (!habilitados(c)) return;
        Intent abrir = new Intent(c, Lanzador.class)
            .setAction(Lanzador.ACCION_AVISO)
            .putExtra("url", url)
            .putExtra("canal", canal)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        String clave = tag != null ? tag : "aviso-" + System.currentTimeMillis();
        PendingIntent pi = PendingIntent.getActivity(c, clave.hashCode(), abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CANAL)
            .setSmallIcon(R.drawable.ic_notificacion)
            .setColor(c.getColor(R.color.acento))
            .setContentTitle(titulo)
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setShowWhen(true)
            .setWhen(System.currentTimeMillis())
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL);
        Bitmap grande = iconoGrande(iconoUrl);
        if (grande != null) b.setLargeIcon(grande);
        try {
            NotificationManagerCompat.from(c).notify(tag, ID, b.build());
        } catch (SecurityException e) {
            // (sin permiso: no se muestra)
        }
    }

    // La imagen del aviso (la del club, como en las notificaciones de la pagina). Solo del sitio; se guarda la ultima
    private static synchronized Bitmap iconoGrande(String ruta) {
        if (ruta == null || ruta.isEmpty()) return null;
        String url = ruta.startsWith("/") && !ruta.startsWith("//") ? Lanzador.CASA + ruta : ruta;
        if (!url.startsWith(Lanzador.CASA + "/")) return null;
        if (url.equals(iconoDe)) return icono;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(url).openConnection();
            con.setConnectTimeout(3000);
            con.setReadTimeout(3000);
            try (InputStream in = con.getInputStream()) {
                Bitmap b = BitmapFactory.decodeStream(in);
                if (b != null) { icono = b; iconoDe = url; }
                return b;
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    // La pagina ya mostro ese canal (leido en otro lado): se saca su aviso, como hace sw.js
    static void cerrar(Context c, String tag) {
        if (tag == null || tag.isEmpty()) return;
        NotificationManagerCompat.from(c).cancel(tag, ID);
    }
}
