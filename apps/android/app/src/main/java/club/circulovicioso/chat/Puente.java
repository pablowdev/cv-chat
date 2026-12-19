package club.circulovicioso.chat;

import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

// El puente entre la pagina y la app: window.CVApp (res/raw/cvapp.js). Android pone el objeto CVAppNativo y el script
// solo en las paginas de circulovicioso.club (y sus subdominios), nunca en otras; los pedidos llegan aca como mensajes.
final class Puente implements WebViewCompat.WebMessageListener {
    static final Set<String> ORIGENES = new HashSet<>(Arrays.asList("https://circulovicioso.club", "https://*.circulovicioso.club"));

    private final Lanzador app;
    private JavaScriptReplyProxy principal; // el de la pagina principal, para avisarle cosas (eventos)

    Puente(Lanzador app) {
        this.app = app;
    }

    // Sin las funciones nuevas del WebView (uno muy viejo, sin actualizar) no hay puente: la app anda igual, sin avisos
    static boolean disponible() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
            && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
    }

    boolean instalar(WebView web) {
        if (!disponible()) return false;
        try {
            WebViewCompat.addWebMessageListener(web, "CVAppNativo", ORIGENES, this);
            WebViewCompat.addDocumentStartJavaScript(web, script(), ORIGENES);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String script() {
        try (InputStream in = app.getResources().openRawResource(R.raw.cvapp)) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return new String(b.toByteArray(), StandardCharsets.UTF_8).replace("__VERSION__", BuildConfig.VERSION_NAME);
        } catch (Exception e) {
            return "";
        }
    }

    @Override
    public void onPostMessage(WebView vista, WebMessageCompat mensaje, Uri origen, boolean esPrincipal, JavaScriptReplyProxy respuesta) {
        if (!Lanzador.esNuestro(origen)) return;
        JSONObject m;
        try {
            m = new JSONObject(String.valueOf(mensaje.getData()));
        } catch (Exception e) {
            return;
        }
        if (esPrincipal) principal = respuesta;
        final String id = m.optString("id", "");
        JSONObject datos = m.optJSONObject("datos");
        if (datos == null) datos = new JSONObject();
        switch (m.optString("tipo", "")) {
            case "info":
                app.info((r) -> responder(respuesta, id, r));
                break;
            case "permiso":
                app.pedirPermisoAvisos((p) -> responder(respuesta, id, objeto("permiso", p)));
                break;
            case "ajustes":
                app.abrirAjustesAvisos();
                responder(respuesta, id, objeto("ok", true));
                break;
            case "cerrar":
                Avisos.cerrar(app, datos.optString("tag", ""));
                responder(respuesta, id, objeto("ok", true));
                break;
            case "compartir":
                responder(respuesta, id, objeto("ok", app.compartir(datos)));
                break;
            case "descarga":
                app.guardarDescarga(datos);
                break;
            case "lista":
                // (1.1.5) el chat ya muestra los mensajes: se va el logo de la tapa (solo la pagina principal)
                if (esPrincipal) app.paginaLista();
                break;
            default:
                responder(respuesta, id, null);
        }
    }

    private static JSONObject objeto(String k, Object v) {
        JSONObject o = new JSONObject();
        try { o.put(k, v); } catch (Exception e) { /* nada */ }
        return o;
    }

    private void responder(JavaScriptReplyProxy r, String id, JSONObject valor) {
        if (r == null || id.isEmpty()) return;
        JSONObject m = new JSONObject();
        try {
            m.put("id", id);
            m.put("r", valor == null ? JSONObject.NULL : valor);
        } catch (Exception e) {
            return;
        }
        app.runOnUiThread(() -> {
            try { r.postMessage(m.toString()); } catch (Exception e) { /* la pagina ya no esta */ }
        });
    }

    // Un aviso para la pagina principal (window.dispatchEvent(nombre)), si esta abierta
    void evento(String nombre, JSONObject detalle) {
        JavaScriptReplyProxy r = principal;
        if (r == null) return;
        JSONObject m = new JSONObject();
        try {
            m.put("evento", nombre);
            if (detalle != null) m.put("detalle", detalle);
        } catch (Exception e) {
            return;
        }
        app.runOnUiThread(() -> {
            try { r.postMessage(m.toString()); } catch (Exception e) { /* la pagina ya no esta */ }
        });
    }
}
