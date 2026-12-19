package club.circulovicioso.chat;

import android.Manifest;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.PixelCopy;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.animation.LinearInterpolator;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebBackForwardList;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;

// CV Chat: la pagina chat.circulovicioso.club/app en un WebView propio (desde la 1.1.0; antes era una Trusted Web
// Activity, o sea Chrome). La sesion es de la app, Android cuenta el uso para CV Chat y los avisos llegan por Firebase
// (Avisos). Lo que en Chrome venia hecho esta aca: los enlaces de afuera se abren afuera, elegir archivos y sacar fotos,
// el microfono y la camara de las llamadas, las descargas, compartir, el boton atras, el video a pantalla completa y la
// pantalla de "sin conexion". El nombre de la clase es el de antes: los iconos del inicio la siguen encontrando.
public class Lanzador extends ComponentActivity {
    static final String CASA = "https://chat.circulovicioso.club";
    static final String ACCION_AVISO = "club.circulovicioso.chat.AVISO";
    private static final String PREFS = "cvchat";
    private static WeakReference<Lanzador> viva = new WeakReference<>(null);

    private final Handler ui = new Handler(Looper.getMainLooper());
    private int fondo;
    private FrameLayout raiz;
    private WebView web;
    private Puente puente;
    private View tapa, sinRed;
    private ObjectAnimator giro; // (1.1.5) el logo de la tapa gira, como el de la pantalla de carga del chat
    private String fallo;
    private boolean cargada = false;
    private View completa;
    private WebChromeClient.CustomViewCallback alSalirDeCompleta;
    private Ventana ventana;
    private OnBackPressedCallback atras;

    private ValueCallback<Uri[]> archivos;
    private WebChromeClient.FileChooserParams parametros; // (el pedido de archivos, mientras se pide el permiso de la camara)
    private Uri foto;
    private PermissionRequest pedidoWeb;
    private List<String> recursosWeb;
    private Consumer<String> alPermisoAvisos;
    private Consumer<Boolean> alPermisoEscribir;

    private ActivityResultLauncher<Intent> elegir;
    // Las fotos del boton de fotos del chat: el selector de fotos de Android (1.1.2)
    private ActivityResultLauncher<PickVisualMediaRequest> elegirFoto, elegirFotos;
    private ActivityResultLauncher<String[]> permisosPagina;
    private ActivityResultLauncher<String> permisoAvisos, permisoEscribir, permisoCamara;

    // ── Arranque ──────────────────────────────────────────

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        viva = new WeakReference<>(this);
        fondo = getColor(R.color.fondo);
        registrarPedidos();

        // La pagina va entre las barras del sistema y el teclado (el margen lo pone el escucha de abajo); detras, el fondo
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat barras = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        barras.setAppearanceLightStatusBars(false);
        barras.setAppearanceLightNavigationBars(false);

        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(fondo);
        try {
            web = new WebView(this);
        } catch (Exception e) {
            // (el WebView del sistema se esta actualizando o no esta: no hay nada que mostrar)
            Toast.makeText(this, R.string.sin_red_texto, Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        Bitmap foto = fotoParaAbrir(getIntent());
        if (foto == null) {
            tapa = armarTapa();
            raiz.addView(tapa, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        setContentView(raiz);
        if (foto != null) ponerTapaFoto(foto);
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, ins) -> {
            if (completa != null) {
                v.setPadding(0, 0, 0, 0);
            } else {
                Insets b = ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                Insets t = ins.getInsets(WindowInsetsCompat.Type.ime());
                v.setPadding(b.left, b.top, b.right, Math.max(b.bottom, t.bottom));
            }
            return WindowInsetsCompat.CONSUMED;
        });

        configurar(web, true);
        puente = new Puente(this);
        puente.instalar(web);

        atras = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                volver(this);
            }
        };
        getOnBackPressedDispatcher().addCallback(this, atras);

        // (la tapa con el logo se va cuando el chat avisa que esta listo, o al cargar otra pagina; si tarda mucho, igual)
        ui.postDelayed(this::sacarTapa, 12000);
        cargarDesde(getIntent(), true);
    }

    private void registrarPedidos() {
        elegir = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), (r) -> archivosElegidos(r.getResultCode(), r.getData()));
        elegirFoto = registerForActivityResult(new ActivityResultContracts.PickVisualMedia(), (u) -> fotosElegidas(u == null ? null : new Uri[] { u }));
        elegirFotos = registerForActivityResult(new ActivityResultContracts.PickMultipleVisualMedia(10), (us) -> fotosElegidas(us == null || us.isEmpty() ? null : us.toArray(new Uri[0])));
        permisosPagina = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), (r) -> permisosDeLaPaginaListos());
        permisoAvisos = registerForActivityResult(new ActivityResultContracts.RequestPermission(), (ok) -> {
            Consumer<String> f = alPermisoAvisos;
            alPermisoAvisos = null;
            if (f != null) f.accept(Avisos.habilitados(this) ? "granted" : "denied");
        });
        permisoEscribir = registerForActivityResult(new ActivityResultContracts.RequestPermission(), (ok) -> {
            Consumer<Boolean> f = alPermisoEscribir;
            alPermisoEscribir = null;
            if (f != null) f.accept(ok);
        });
        permisoCamara = registerForActivityResult(new ActivityResultContracts.RequestPermission(), (ok) -> {
            abrirSelector(ok);
        });
    }

    // Lo mismo para el WebView principal y el de la ventana (Ventana)
    void configurar(WebView w, boolean principal) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // la voz de las llamadas y los sonidos del chat
        s.setAllowFileAccess(false);
        s.setSupportMultipleWindows(true); // window.open y target=_blank pasan por onCreateWindow
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUserAgentString(s.getUserAgentString() + " CVChatApp/" + BuildConfig.VERSION_NAME);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false);
        CookieManager c = CookieManager.getInstance();
        c.setAcceptCookie(true);
        c.setAcceptThirdPartyCookies(w, true);
        w.setBackgroundColor(fondo);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        w.setWebViewClient(principal ? new Cliente() : null);
        w.setWebChromeClient(new Cromo(w));
        w.setDownloadListener((url, ua, disposicion, tipo, largo) -> descargar(w, url, ua, disposicion, tipo));
    }

    // (1.1.5) La tapa es igual a la pantalla de carga del chat (app.html): el logo del mismo tamaño, el 62 % del lado
    // corto y como mucho 520 dp, girando una vuelta cada 2,4 s. Hasta la 1.1.4 era un logo chico y quieto
    private View armarTapa() {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(fondo);
        f.setClickable(true);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        logo.setAdjustViewBounds(true);
        android.util.DisplayMetrics dm = getResources().getDisplayMetrics();
        int lado = (int) Math.min(Math.min(dm.widthPixels, dm.heightPixels) * 0.62f, dp(520));
        f.addView(logo, new FrameLayout.LayoutParams(lado, lado, Gravity.CENTER));
        giro = ObjectAnimator.ofFloat(logo, View.ROTATION, 0f, 360f);
        giro.setDuration(2400);
        giro.setInterpolator(new LinearInterpolator());
        giro.setRepeatCount(ValueAnimator.INFINITE);
        giro.start();
        return f;
    }

    private void sacarTapa() {
        if (tapa == null) return;
        View t = tapa;
        tapa = null;
        // (1.1.6: 150 ms; hasta la 1.1.5, 250)
        t.animate().alpha(0f).setDuration(150).withEndAction(() -> {
            ViewGroup padre = (ViewGroup) t.getParent();
            if (padre != null) padre.removeView(t);
            if (giro != null) { giro.cancel(); giro = null; }
        }).start();
    }

    // ── La foto de la ultima pantalla (1.1.6) ─────────────
    // Al irse la app (onPause) se le pregunta a la pagina si lo que se ve es lo que va a aparecer la proxima vez que se
    // abra (window.cvAppFotoOk, cv-celu-atras.js: un canal comun, el ultimo que se abrio, abajo de todo, sin nada encima
    // ni el teclado). Si es asi, se guarda una foto de la pantalla, y al abrir la app desde el icono la tapa es esa foto
    // en vez del logo: el chat se ve al instante y cuando la pagina avisa que esta lista ("lista") se va la foto. Nunca
    // de un mensaje directo, un grupo, el foro ni nada abierto encima: antes de preguntar se borra la anterior. Solo
    // desde Android 8 (PixelCopy); antes, el logo de siempre (19/12/2026)
    private static final String FOTO = "ultima-pantalla.jpg";
    private static final long FOTO_VENCE_MS = 3L * 24 * 3600 * 1000;

    private SharedPreferences fotoDatos() {
        return getSharedPreferences("foto", MODE_PRIVATE);
    }

    // Lo que tiene que ser igual para que la foto sirva: la version de la app, el modo oscuro, la densidad, el tamaño
    // de la letra y la orientacion (el tamaño de la ventana se mira al dibujar: ponerTapaFoto)
    private String fotoClave() {
        android.content.res.Configuration c = getResources().getConfiguration();
        return BuildConfig.VERSION_CODE + ":" + (c.uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) + ":" + c.densityDpi + ":" + c.fontScale + ":" + c.orientation;
    }

    private void borrarFoto() {
        try { new File(getFilesDir(), FOTO).delete(); } catch (Exception e) { /* no estaba */ }
        fotoDatos().edit().clear().apply();
    }

    private Bitmap fotoParaAbrir(Intent i) {
        if (Build.VERSION.SDK_INT < 26) return null;
        // (solo al abrirla desde el icono o desde las apps recientes: un aviso o un enlace abren otra cosa)
        if (i != null && (i.getData() != null || ACCION_AVISO.equals(i.getAction()))) return null;
        SharedPreferences p = fotoDatos();
        if (!fotoClave().equals(p.getString("clave", null))) return null;
        if (System.currentTimeMillis() - p.getLong("en", 0) > FOTO_VENCE_MS) return null;
        File f = new File(getFilesDir(), FOTO);
        if (!f.isFile()) return null;
        try { return BitmapFactory.decodeFile(f.getPath()); } catch (Throwable e) { return null; }
    }

    // La foto sobre toda la ventana (asi se saco). Si la ventana no tiene el mismo tamaño (otra disposicion, la pantalla
    // dividida, un plegable), antes de dibujar nada se cambia por el logo
    private void ponerTapaFoto(Bitmap foto) {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(fondo);
        f.setClickable(true);
        ImageView img = new ImageView(this);
        img.setImageBitmap(foto);
        img.setScaleType(ImageView.ScaleType.FIT_XY);
        f.addView(img, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        tapa = f;
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        decor.addView(f, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        f.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                f.getViewTreeObserver().removeOnPreDrawListener(this);
                if (f.getWidth() == foto.getWidth() && f.getHeight() == foto.getHeight()) return true;
                decor.removeView(f);
                if (tapa == f) {
                    tapa = armarTapa();
                    raiz.addView(tapa, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                }
                return false;
            }
        });
    }

    private void guardarFoto() {
        borrarFoto();
        if (Build.VERSION.SDK_INT < 26 || web == null || tapa != null || completa != null || ventana != null || (sinRed != null && sinRed.getVisibility() == View.VISIBLE)) return;
        final WebView w = web;
        w.evaluateJavascript("(function(){try{return !!(window.cvAppFotoOk&&window.cvAppFotoOk());}catch(e){return false;}})()", (r) -> {
            View decor = getWindow().getDecorView();
            if (!"true".equals(r) || web != w || tapa != null || !decor.isAttachedToWindow() || decor.getWidth() <= 0 || decor.getHeight() <= 0) return;
            final Bitmap b;
            try { b = Bitmap.createBitmap(decor.getWidth(), decor.getHeight(), Bitmap.Config.ARGB_8888); } catch (Throwable e) { return; }
            final String clave = fotoClave();
            try {
                PixelCopy.request(getWindow(), new Rect(0, 0, b.getWidth(), b.getHeight()), b, (res) -> {
                    if (res != PixelCopy.SUCCESS) { b.recycle(); return; }
                    final File dir = getFilesDir();
                    new Thread(() -> {
                        File tmp = new File(dir, FOTO + ".tmp");
                        boolean ok;
                        try (FileOutputStream o = new FileOutputStream(tmp)) {
                            ok = b.compress(Bitmap.CompressFormat.JPEG, 88, o);
                        } catch (Exception e) {
                            ok = false;
                        }
                        b.recycle();
                        if (ok && tmp.renameTo(new File(dir, FOTO))) fotoDatos().edit().putString("clave", clave).putLong("en", System.currentTimeMillis()).apply();
                        else tmp.delete();
                    }).start();
                }, ui);
            } catch (Throwable e) {
                b.recycle();
            }
        });
    }

    // (1.1.5) El chat avisa que ya estan los canales y los mensajes (cv-entrada.js, por el puente: "lista"): se va la tapa.
    // Antes se iba al terminar de bajar la pagina entera, fotos incluidas, y con muchas fotos el logo quedaba hasta 12 s
    void paginaLista() {
        ui.post(this::sacarTapa);
    }

    // ── Que se abre ───────────────────────────────────────

    private static String inicio() {
        return CASA + "/app?app=play&v=" + BuildConfig.VERSION_NAME;
    }

    // Lo que se abre desde afuera (un enlace, los accesos del icono, un aviso) lleva app=play y la version, como en la
    // TWA: la pagina sabe que es la app de Play
    static Uri conApp(Uri u) {
        if (u == null || !"chat.circulovicioso.club".equals(host(u)) || u.getQueryParameter("app") != null) return u;
        return u.buildUpon().appendQueryParameter("app", "play").appendQueryParameter("v", BuildConfig.VERSION_NAME).build();
    }

    private void cargarDesde(Intent i, boolean primera) {
        if (web == null) return;
        if (i != null && ACCION_AVISO.equals(i.getAction())) {
            abrirAviso(i.getStringExtra("url"), i.getStringExtra("canal"), primera || !cargada);
            return;
        }
        if (i != null && Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null && esNuestro(i.getData())) {
            Uri u = i.getData();
            boolean soloLaApp = "/app".equals(u.getPath()) && u.getQuery() == null;
            if (primera || !cargada || !soloLaApp) web.loadUrl(conApp(u).toString());
            return;
        }
        if (primera) web.loadUrl(inicio());
    }

    // Tocar un aviso. Con la app cargada, como el service worker de la pagina (sw.js) con la pestaña abierta: cambia al
    // canal del aviso; si el aviso es de otra cosa (el foro, juegos...), va a esa direccion
    private void abrirAviso(String url, String canal, boolean deCero) {
        if (deCero) {
            String destino = CASA + "/app";
            if (url != null && url.startsWith("/") && !url.startsWith("//")) destino = CASA + url;
            else if (url != null && esNuestro(Uri.parse(url))) destino = url;
            if (canal != null && !canal.isEmpty() && (url == null || "/app".equals(url) || "/".equals(url))) destino = CASA + "/app?channel=" + Uri.encode(canal);
            web.loadUrl(conApp(Uri.parse(destino)).toString());
            return;
        }
        String js = "(function(c,u){try{if(c&&window.app&&typeof app.switchChannel==='function'){app.switchChannel(c);return 'canal';}}catch(e){}"
            + "if(u&&u!=='/app'&&u!=='/'&&u!==location.pathname+location.search){location.href=u;return 'ir';}return 'nada';})("
            + JSONObject.quote(canal == null ? "" : canal) + "," + JSONObject.quote(url == null ? "" : url) + ")";
        web.evaluateJavascript(js, null);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        cargarDesde(i, false);
    }

    // ── Enlaces ───────────────────────────────────────────

    static String host(Uri u) {
        String h = u == null ? null : u.getHost();
        return h == null ? "" : h.toLowerCase(Locale.ROOT);
    }

    static boolean esNuestro(Uri u) {
        if (u == null || !"https".equalsIgnoreCase(u.getScheme())) return false;
        String h = host(u);
        return h.equals("circulovicioso.club") || h.endsWith(".circulovicioso.club");
    }

    private static boolean esChat(Uri u) {
        String p = u.getPath();
        return "chat.circulovicioso.club".equals(host(u)) && p != null && p.startsWith("/app");
    }

    // Lo que se navega adentro de la app: el club y el paso por Discord para entrar o vincular la cuenta (la vuelta es a
    // chat.circulovicioso.club, asi que tiene que pasar adentro, con la sesion de la app)
    static boolean interno(Uri u) {
        if (esNuestro(u)) return true;
        if (u == null || !"https".equalsIgnoreCase(u.getScheme())) return false;
        String h = host(u), p = u.getPath() == null ? "" : u.getPath();
        boolean discord = h.equals("discord.com") || h.equals("www.discord.com") || h.equals("discordapp.com") || h.equals("www.discordapp.com");
        return discord && (p.startsWith("/oauth2") || p.startsWith("/login") || p.startsWith("/register") || (p.startsWith("/api/") && p.contains("/oauth2")));
    }

    // Un enlace de afuera: con la app que corresponda (el navegador, YouTube, X...)
    void abrirFuera(Uri u) {
        Intent i = new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE);
        if (esNuestro(u)) {
            // (uno del club que se pidio abrir en el navegador: si no, Android lo devolveria a esta misma app)
            String nav = navegador();
            if (nav != null) i.setPackage(nav);
        }
        try {
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.sin_app, Toast.LENGTH_SHORT).show();
        }
    }

    private String navegador() {
        try {
            ResolveInfo r = getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE),
                PackageManager.MATCH_DEFAULT_ONLY);
            String p = r == null || r.activityInfo == null ? null : r.activityInfo.packageName;
            if (p != null && !p.equals("android") && !p.equals(getPackageName())) return p;
            getPackageManager().getPackageInfo("com.android.chrome", 0);
            return "com.android.chrome";
        } catch (Exception e) {
            return null;
        }
    }

    // mailto:, tel:, intent:, market:, whatsapp:... (los intent: como los abre Chrome: solo actividades "navegables")
    void abrirOtro(Uri u) {
        String esquema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        if (esquema.equals("intent")) {
            Intent i;
            try {
                i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
            } catch (Exception e) {
                return;
            }
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.setComponent(null);
            i.setSelector(null);
            try {
                startActivity(i);
            } catch (ActivityNotFoundException e) {
                String respaldo = i.getStringExtra("browser_fallback_url");
                if (respaldo != null) {
                    Uri r = Uri.parse(respaldo);
                    if (interno(r) && web != null) web.loadUrl(r.toString());
                    else if ("http".equals(r.getScheme()) || "https".equals(r.getScheme())) abrirFuera(r);
                } else if (i.getPackage() != null) {
                    abrirFuera(Uri.parse("https://play.google.com/store/apps/details?id=" + Uri.encode(i.getPackage())));
                }
            }
            return;
        }
        if (esquema.equals("javascript") || esquema.equals("file") || esquema.equals("content")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.sin_app, Toast.LENGTH_SHORT).show();
        }
    }

    // window.open o target=_blank: lo del club en una ventana adentro de la app (con la sesion), lo de afuera afuera
    void ventanaNueva(Uri u) {
        String esquema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        if (esquema.equals("http") || esquema.equals("https")) {
            if (esNuestro(u)) abrirVentana(u);
            else abrirFuera(u);
        } else if (!esquema.equals("about") && !esquema.equals("blob") && !esquema.equals("data")) {
            abrirOtro(u);
        }
    }

    private void abrirVentana(Uri u) {
        if (ventana != null) {
            ventana.ir(u);
            return;
        }
        ventana = new Ventana(this, u);
        raiz.addView(ventana.caja, 1, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        actualizarAtras();
    }

    void cerrarVentana() {
        if (ventana == null) return;
        Ventana v = ventana;
        ventana = null;
        raiz.removeView(v.caja);
        v.destruir();
        actualizarAtras();
    }

    // ── El WebView principal ──────────────────────────────

    private class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return decidir(r.getUrl(), r.isForMainFrame());
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (!cargada && url != null && esNuestro(Uri.parse(url))) {
                cargada = true;
                // (1.1.5) En el chat (/app) la tapa espera el aviso de la pagina (paginaLista); si no llega, se va igual a los
                // 6 s de cargar. En las demas paginas (entrar, descargar...), como antes
                ui.postDelayed(Lanzador.this::sacarTapa, "/app".equals(Uri.parse(url).getPath()) ? 6000 : 150);
            }
            actualizarAtras();
        }

        @Override
        public void doUpdateVisitedHistory(WebView v, String url, boolean recarga) {
            actualizarAtras();
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            int c = e.getErrorCode();
            if (c == ERROR_HOST_LOOKUP || c == ERROR_CONNECT || c == ERROR_TIMEOUT || c == ERROR_IO || c == ERROR_FAILED_SSL_HANDSHAKE
                || c == ERROR_PROXY_AUTHENTICATION) mostrarSinRed(r.getUrl().toString());
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // (el proceso de la pagina se cayo o Android lo cerro por memoria: se arma todo de nuevo en vez de cerrarse)
            if (v == web) {
                raiz.removeView(web);
                web.destroy();
                web = null;
                recreate();
            }
            return true;
        }
    }

    // Comun a los dos WebView: true = no la carga este WebView (va afuera o no va)
    boolean decidir(Uri u, boolean principal) {
        String esquema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        boolean deWeb = esquema.equals("http") || esquema.equals("https");
        if (!principal) return !(deWeb || esquema.equals("about") || esquema.equals("blob") || esquema.equals("data"));
        if (deWeb) {
            if (interno(u)) return false;
            abrirFuera(u);
            return true;
        }
        if (esquema.equals("about") || esquema.equals("blob") || esquema.equals("data")) return false;
        abrirOtro(u);
        return true;
    }

    private class Cromo extends WebChromeClient {
        private final WebView w;

        Cromo(WebView w) {
            this.w = w;
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            return elegirArchivos(cb, p);
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            ui.post(() -> permisoDeLaPagina(r));
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest r) {
            if (pedidoWeb == r) pedidoWeb = null;
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origen, GeolocationPermissions.Callback cb) {
            cb.invoke(origen, false, false);
        }

        // window.open / target=_blank: un WebView de paso para saber a donde va
        @Override
        public boolean onCreateWindow(WebView v, boolean dialogo, boolean gesto, Message resultado) {
            WebView paso = new WebView(Lanzador.this);
            paso.setWebViewClient(new WebViewClient() {
                private boolean listo = false;

                private void ir(WebView x, Uri u) {
                    if (listo || u == null || "about".equals(u.getScheme())) return;
                    listo = true;
                    ventanaNueva(u);
                    ui.post(x::destroy);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView x, WebResourceRequest r) {
                    ir(x, r.getUrl());
                    return true;
                }

                @Override
                public void onPageStarted(WebView x, String url, Bitmap icono) {
                    if (url != null && !url.startsWith("about:")) {
                        x.stopLoading();
                        ir(x, Uri.parse(url));
                    }
                }
            });
            ((WebView.WebViewTransport) resultado.obj).setWebView(paso);
            resultado.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView v) {
            if (ventana != null && v == ventana.web) cerrarVentana();
        }

        @Override
        public void onReceivedTitle(WebView v, String titulo) {
            if (ventana != null && v == ventana.web) ventana.titulo(titulo);
        }

        // Video a pantalla completa (YouTube y los videos del chat)
        @Override
        public void onShowCustomView(View vista, CustomViewCallback cb) {
            if (completa != null) {
                cb.onCustomViewHidden();
                return;
            }
            completa = vista;
            alSalirDeCompleta = cb;
            vista.setBackgroundColor(Color.BLACK);
            raiz.addView(vista, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), raiz);
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsetsCompat.Type.systemBars());
            ViewCompat.requestApplyInsets(raiz);
            actualizarAtras();
        }

        @Override
        public void onHideCustomView() {
            cerrarCompleta();
        }

        // (sin el icono gris de "play" que el WebView pone en los videos sin portada)
        @Override
        public Bitmap getDefaultVideoPoster() {
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }
    }

    private void cerrarCompleta() {
        if (completa == null) return;
        raiz.removeView(completa);
        completa = null;
        WindowCompat.getInsetsController(getWindow(), raiz).show(WindowInsetsCompat.Type.systemBars());
        ViewCompat.requestApplyInsets(raiz);
        WebChromeClient.CustomViewCallback cb = alSalirDeCompleta;
        alSalirDeCompleta = null;
        if (cb != null) cb.onCustomViewHidden();
        actualizarAtras();
    }

    // ── Atras ─────────────────────────────────────────────

    // Como en Chrome: el boton atras es el historial de la pagina (el chat deja una entrada de mas mientras hay algo que
    // cerrar: cv-celu-atras.js). Sin nada que cerrar, sale (Android deja la app abierta atras). Lo que no vuelve: de
    // adentro del chat a la pantalla de entrar.
    private boolean puedeVolver() {
        if (web == null) return false;
        WebBackForwardList h = web.copyBackForwardList();
        int i = h.getCurrentIndex();
        if (i <= 0 || h.getItemAtIndex(i) == null || h.getItemAtIndex(i - 1) == null) return false;
        Uri ahora = Uri.parse(h.getItemAtIndex(i).getUrl()), antes = Uri.parse(h.getItemAtIndex(i - 1).getUrl());
        return !esChat(ahora) || esChat(antes);
    }

    // Desde la 1.1.3, en el chat el atras le pregunta primero a la pagina (window.cvAppAtras, cv-celu-atras.js): cierra lo
    // que haya abierto, abre o cierra el menu de canales y nunca sale (el dueño, 6/12/2026). Con el historial solo no
    // alcanzaba: el WebView saltea las entradas que la pagina agrega sin un toque en el medio, y con el menu de canales
    // cerrado atras no hacia nada. Si la pagina no contesta que si (no cargo, es otra pagina), lo de siempre
    private boolean enChat() {
        if (web == null) return false;
        String u = web.getUrl();
        return u != null && esChat(Uri.parse(u));
    }

    private void actualizarAtras() {
        if (atras != null) atras.setEnabled(completa != null || ventana != null || enChat() || puedeVolver());
    }

    private void volver(OnBackPressedCallback cb) {
        if (completa != null) { cerrarCompleta(); return; }
        if (ventana != null) { ventana.atras(); return; }
        if (enChat()) {
            web.evaluateJavascript("(function(){try{return !!(window.cvAppAtras&&window.cvAppAtras());}catch(e){return false;}})()", (r) -> {
                if (!"true".equals(r)) volverSinPagina(cb);
            });
            return;
        }
        volverSinPagina(cb);
    }

    private void volverSinPagina(OnBackPressedCallback cb) {
        if (puedeVolver()) { web.goBack(); return; }
        cb.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        actualizarAtras();
    }

    // ── Sin conexion ──────────────────────────────────────

    private void mostrarSinRed(String url) {
        fallo = url;
        sacarTapa();
        if (sinRed == null) {
            LinearLayout l = new LinearLayout(this);
            l.setOrientation(LinearLayout.VERTICAL);
            l.setGravity(Gravity.CENTER);
            l.setBackgroundColor(fondo);
            l.setClickable(true);
            int p = dp(32);
            l.setPadding(p, p, p, p);
            ImageView logo = new ImageView(this);
            logo.setImageResource(R.drawable.splash);
            logo.setAdjustViewBounds(true);
            l.addView(logo, new LinearLayout.LayoutParams(dp(72), dp(72)));
            TextView t = new TextView(this);
            t.setText(R.string.sin_red_titulo);
            t.setTextColor(Color.parseColor("#F2F3F5"));
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            t.setTypeface(Typeface.DEFAULT_BOLD);
            t.setGravity(Gravity.CENTER);
            t.setPadding(0, dp(20), 0, dp(8));
            l.addView(t);
            TextView x = new TextView(this);
            x.setText(R.string.sin_red_texto);
            x.setTextColor(Color.parseColor("#B5BAC1"));
            x.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            x.setGravity(Gravity.CENTER);
            l.addView(x);
            Button b = new Button(this);
            b.setText(R.string.sin_red_boton);
            b.setAllCaps(false);
            b.setTextColor(Color.WHITE);
            GradientDrawable g = new GradientDrawable();
            g.setColor(getColor(R.color.acento));
            g.setCornerRadius(dp(8));
            b.setBackground(g);
            LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44));
            bp.topMargin = dp(24);
            b.setPadding(dp(24), 0, dp(24), 0);
            b.setOnClickListener((v) -> reintentar());
            l.addView(b, bp);
            sinRed = l;
            raiz.addView(sinRed, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        sinRed.setVisibility(View.VISIBLE);
    }

    private void reintentar() {
        if (sinRed != null) sinRed.setVisibility(View.GONE);
        if (web != null) web.loadUrl(fallo != null ? fallo : inicio());
    }

    // ── Archivos y fotos ──────────────────────────────────

    boolean elegirArchivos(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (archivos != null) archivos.onReceiveValue(null);
        archivos = cb;
        parametros = p;
        // El boton de fotos del chat (solo fotos y videos, sin capture): el selector de fotos de Android, con las fotos a la vista
        // en una grilla, como Chrome en la app de antes y parecido a Discord (el dueño, 5/12/2026: el "Elegir archivo: Camara /
        // Archivos" de la 1.1.1 no gustaba). No pide permisos; la camara sigue en su boton (capture, abajo)
        if (soloFotos(p) && !p.isCaptureEnabled() && abrirFotos(p)) return true;
        // La camara necesita su permiso (con el permiso declarado, Android no deja abrirla sin el): se pide en el momento,
        // como hacia Chrome en la app de antes. Sin el permiso quedan la galeria y los archivos (1.1.1: antes la camara
        // solo aparecia si ya se habia dado el permiso en una llamada)
        if (esImagen(p) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            try {
                permisoCamara.launch(Manifest.permission.CAMERA);
                return true;
            } catch (Exception e) {
                // sigue sin la camara
            }
        }
        return abrirSelector(checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED);
    }

    // Pide solo fotos o videos ("image/*,video/*" del boton de fotos), sin "*/*" ni otros tipos de archivo
    private static boolean soloFotos(WebChromeClient.FileChooserParams p) {
        String[] tipos = p.getAcceptTypes();
        if (tipos == null || tipos.length == 0) return false;
        boolean alguno = false;
        for (String t : tipos) {
            if (t == null || t.trim().isEmpty()) continue;
            String x = t.trim().toLowerCase();
            if (!x.startsWith("image/") && !x.startsWith("video/")) return false;
            alguno = true;
        }
        return alguno;
    }

    private boolean abrirFotos(WebChromeClient.FileChooserParams p) {
        boolean video = false;
        for (String t : p.getAcceptTypes()) if (t != null && t.trim().toLowerCase().startsWith("video/")) video = true;
        PickVisualMediaRequest pedido = new PickVisualMediaRequest.Builder()
            .setMediaType(video ? ActivityResultContracts.PickVisualMedia.ImageAndVideo.INSTANCE : ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE)
            .build();
        try {
            if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) elegirFotos.launch(pedido);
            else elegirFoto.launch(pedido);
            parametros = null;
            return true;
        } catch (Exception e) {
            return false; // (sigue con el selector de siempre)
        }
    }

    private void fotosElegidas(Uri[] r) {
        ValueCallback<Uri[]> cb = archivos;
        archivos = null;
        if (cb != null) cb.onReceiveValue(r);
    }

    private static boolean esImagen(WebChromeClient.FileChooserParams p) {
        String[] tipos = p.getAcceptTypes();
        if (tipos == null || tipos.length == 0) return true;
        for (String t : tipos) if (t == null || t.isEmpty() || t.startsWith("image/") || t.equals("*/*")) return true;
        return false;
    }

    // conCamara: si se puede usar la camara. Con capture (el boton "Camara" del chat, cv-mas.js) la abre directo, como
    // Chrome; si no, el selector de Android con la camara entre las opciones
    private boolean abrirSelector(boolean conCamara) {
        WebChromeClient.FileChooserParams p = parametros;
        parametros = null;
        if (archivos == null || p == null) return false;
        Intent elegirIntent;
        try {
            elegirIntent = p.createIntent();
        } catch (Exception e) {
            elegirIntent = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        }
        if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) elegirIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        foto = null;
        boolean imagen = esImagen(p);
        Intent cam = conCamara && imagen ? intentCamara() : null;
        Intent lanzar;
        if (cam != null && p.isCaptureEnabled()) {
            lanzar = cam;
        } else {
            lanzar = Intent.createChooser(elegirIntent, getString(R.string.elegir_archivo));
            if (cam != null) lanzar.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { cam });
            else if (imagen && p.isCaptureEnabled()) Toast.makeText(this, R.string.sin_permiso_camara, Toast.LENGTH_LONG).show();
        }
        try {
            elegir.launch(lanzar);
        } catch (Exception e) {
            foto = null;
            archivos.onReceiveValue(null);
            archivos = null;
            return false;
        }
        return true;
    }

    // La camara del celular, con la foto en un archivo de la app (FileProvider). null si no hay camara
    private Intent intentCamara() {
        try {
            File dir = new File(getCacheDir(), "fotos");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, "foto-" + System.currentTimeMillis() + ".jpg");
            Uri u = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", f);
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            List<ResolveInfo> apps = getPackageManager().queryIntentActivities(cam, PackageManager.MATCH_DEFAULT_ONLY);
            if (apps.isEmpty()) return null;
            // (si la abre el selector de Android, cada app de camara necesita el permiso para escribir la foto)
            for (ResolveInfo ri : apps) {
                grantUriPermission(ri.activityInfo.packageName, u, Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            foto = u;
            return cam;
        } catch (Exception e) {
            return null;
        }
    }

    private void archivosElegidos(int resultado, Intent datos) {
        ValueCallback<Uri[]> cb = archivos;
        archivos = null;
        if (cb == null) return;
        Uri[] r = null;
        if (resultado == RESULT_OK) {
            ClipData varios = datos == null ? null : datos.getClipData();
            if (varios != null && varios.getItemCount() > 0) {
                r = new Uri[varios.getItemCount()];
                for (int i = 0; i < r.length; i++) r[i] = varios.getItemAt(i).getUri();
            } else if (datos != null && datos.getData() != null) {
                r = new Uri[] { datos.getData() };
            } else if (foto != null && fotoTieneAlgo()) {
                r = new Uri[] { foto };
            }
        }
        foto = null;
        cb.onReceiveValue(r);
    }

    private boolean fotoTieneAlgo() {
        try (java.io.InputStream in = getContentResolver().openInputStream(foto)) {
            return in != null && in.read() != -1;
        } catch (Exception e) {
            return false;
        }
    }

    // ── Microfono y camara de la pagina (llamadas) ────────

    void permisoDeLaPagina(PermissionRequest r) {
        if (!esNuestro(r.getOrigin())) { r.deny(); return; }
        List<String> recursos = new ArrayList<>(), faltan = new ArrayList<>();
        for (String rec : r.getResources()) {
            String perm = PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(rec) ? Manifest.permission.RECORD_AUDIO
                : PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(rec) ? Manifest.permission.CAMERA : null;
            if (perm == null) continue;
            recursos.add(rec);
            if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED && !faltan.contains(perm)) faltan.add(perm);
        }
        if (recursos.isEmpty()) { r.deny(); return; }
        if (faltan.isEmpty()) { r.grant(recursos.toArray(new String[0])); return; }
        if (pedidoWeb != null) pedidoWeb.deny();
        pedidoWeb = r;
        recursosWeb = recursos;
        permisosPagina.launch(faltan.toArray(new String[0]));
    }

    private void permisosDeLaPaginaListos() {
        PermissionRequest r = pedidoWeb;
        pedidoWeb = null;
        if (r == null || recursosWeb == null) return;
        List<String> si = new ArrayList<>();
        for (String rec : recursosWeb) {
            String perm = PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(rec) ? Manifest.permission.RECORD_AUDIO : Manifest.permission.CAMERA;
            if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) si.add(rec);
        }
        if (si.isEmpty()) r.deny();
        else r.grant(si.toArray(new String[0]));
    }

    // ── Puente con la pagina (Puente.java) ────────────────

    // 'granted' (se ven), 'default' (nunca se pidio el permiso) o 'denied'
    private String estadoAvisos() {
        if (Avisos.habilitados(this)) return "granted";
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            && !prefs().getBoolean("avisos_pedidos", false)) return "default";
        return "denied";
    }

    void info(Consumer<JSONObject> listo) {
        JSONObject j = new JSONObject();
        try {
            j.put("plataforma", "android-webview");
            j.put("version", BuildConfig.VERSION_NAME);
            j.put("permisoAvisos", estadoAvisos());
            Claves k = Claves.de(this);
            j.put("clave", new JSONObject().put("p256dh", k.p256dh()).put("auth", k.auth()));
        } catch (Exception e) {
            // (sin claves no hay avisos cifrados: la pagina no anota este celular)
        }
        String guardado = prefs().getString("fcm", null);
        if (!Aplicacion.iniciarFirebase(this)) {
            poner(j, "fcm", JSONObject.NULL);
            listo.accept(j);
            return;
        }
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener((t) -> {
                String token = t.isSuccessful() && t.getResult() != null ? t.getResult() : guardado;
                if (token != null && !token.equals(guardado)) prefs().edit().putString("fcm", token).apply();
                poner(j, "fcm", token == null ? JSONObject.NULL : token);
                listo.accept(j);
            });
        } catch (Exception e) {
            poner(j, "fcm", guardado == null ? JSONObject.NULL : guardado);
            listo.accept(j);
        }
    }

    private static void poner(JSONObject j, String k, Object v) {
        try { j.put(k, v); } catch (Exception e) { /* nada */ }
    }

    void pedirPermisoAvisos(Consumer<String> listo) {
        if (Avisos.habilitados(this)) { listo.accept("granted"); return; }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (alPermisoAvisos != null) alPermisoAvisos.accept(estadoAvisos());
            alPermisoAvisos = listo;
            prefs().edit().putBoolean("avisos_pedidos", true).apply();
            permisoAvisos.launch(Manifest.permission.POST_NOTIFICATIONS);
            return;
        }
        // (el permiso esta, pero estan apagados en los ajustes de Android: la pagina ofrece abrirlos)
        listo.accept("denied");
    }

    void abrirAjustesAvisos() {
        Intent i;
        if (Build.VERSION.SDK_INT >= 26) i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        else i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        try { startActivity(i); } catch (Exception e) { /* nada */ }
    }

    boolean compartir(JSONObject d) {
        String titulo = d.optString("title", "").trim(), texto = d.optString("text", "").trim(), url = d.optString("url", "").trim();
        StringBuilder s = new StringBuilder(texto);
        if (!url.isEmpty() && !texto.contains(url)) {
            if (s.length() > 0) s.append('\n');
            s.append(url);
        }
        if (s.length() == 0) s.append(titulo);
        if (s.length() == 0) return false;
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, s.toString());
        if (!titulo.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, titulo).putExtra(Intent.EXTRA_TITLE, titulo);
        try {
            startActivity(Intent.createChooser(i, getString(R.string.compartir)));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // Que la pagina se entere (evento de window) de algo que paso afuera, como un token nuevo de Firebase
    static void avisarALaPagina(String evento) {
        Lanzador a = viva.get();
        if (a == null) return;
        a.runOnUiThread(() -> {
            if (a.puente != null) a.puente.evento(evento, null);
        });
    }

    // ── Descargas ─────────────────────────────────────────

    private void descargar(WebView w, String url, String ua, String disposicion, String tipo) {
        if (url == null) return;
        if (ventana != null && w == ventana.web && ventana.soloDescarga(url)) cerrarVentana();
        Uri u = Uri.parse(url);
        String esquema = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        String nombre = limpiarNombre(URLUtil.guessFileName(url, disposicion, tipo));
        if (esquema.equals("blob") || esquema.equals("data")) {
            // (lo arma la pagina: lo lee ella misma y lo pasa por el puente; el nombre es el del enlace, si lo tenia)
            conPermisoDeEscribir((ok) -> {
                if (w != web && (ventana == null || w != ventana.web)) return; // (ya se cerro)
                w.evaluateJavascript("(function(u,n,t){var d=window.__cvDescarga;if(d&&d.href===u&&d.nombre)n=d.nombre;"
                    + "function mandar(x){try{window.CVAppNativo.postMessage(JSON.stringify({id:'',tipo:'descarga',datos:x}));}catch(e){}}"
                    + "fetch(u).then(function(r){return r.blob();}).then(function(b){if(b.size>26214400){mandar({error:1});return;}"
                    + "var f=new FileReader();f.onload=function(){mandar({nombre:n,tipo:t||b.type||'',datos:String(f.result).split(',')[1]||''});};"
                    + "f.onerror=function(){mandar({error:1});};f.readAsDataURL(b);}).catch(function(){mandar({error:1});});})("
                    + JSONObject.quote(url) + "," + JSONObject.quote(nombre) + "," + JSONObject.quote(tipo == null ? "" : tipo) + ")", null);
            });
            return;
        }
        if (!esquema.equals("http") && !esquema.equals("https")) return;
        conPermisoDeEscribir((ok) -> descargarDeLaRed(u, ua, nombre, tipo, ok));
    }

    private void conPermisoDeEscribir(Consumer<Boolean> f) {
        if (Build.VERSION.SDK_INT > 28 || checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
            f.accept(true);
            return;
        }
        alPermisoEscribir = f;
        permisoEscribir.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE);
    }

    private void descargarDeLaRed(Uri u, String ua, String nombre, String tipo, boolean publico) {
        try {
            DownloadManager.Request r = new DownloadManager.Request(u);
            String cookies = CookieManager.getInstance().getCookie(u.toString());
            if (cookies != null) r.addRequestHeader("Cookie", cookies);
            if (ua != null) r.addRequestHeader("User-Agent", ua);
            if (tipo != null && !tipo.isEmpty()) r.setMimeType(tipo);
            r.setTitle(nombre);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            if (publico) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, nombre);
            else r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, nombre);
            getSystemService(DownloadManager.class).enqueue(r);
            Toast.makeText(this, R.string.descargando, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, R.string.descarga_fallo, Toast.LENGTH_SHORT).show();
        }
    }

    // Lo que manda la pagina por el puente (un blob: o data:, ya leido)
    void guardarDescarga(JSONObject d) {
        if (d.optInt("error", 0) == 1) {
            Toast.makeText(this, R.string.descarga_fallo, Toast.LENGTH_SHORT).show();
            return;
        }
        String nombre = limpiarNombre(d.optString("nombre", "archivo"));
        String tipo = d.optString("tipo", "");
        if (tipo.isEmpty()) tipo = "application/octet-stream";
        String datos = d.optString("datos", "");
        String mime = tipo;
        new Thread(() -> {
            boolean ok;
            try {
                ok = guardarBytes(nombre, mime, Base64.decode(datos, Base64.DEFAULT));
            } catch (Throwable e) {
                ok = false;
            }
            boolean listo = ok;
            runOnUiThread(() -> Toast.makeText(this, listo ? R.string.descargado : R.string.descarga_fallo, Toast.LENGTH_SHORT).show());
        }).start();
    }

    private boolean guardarBytes(String nombre, String tipo, byte[] datos) throws Exception {
        if (datos.length == 0) return false;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, nombre);
            v.put(MediaStore.Downloads.MIME_TYPE, tipo);
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri destino = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (destino == null) return false;
            try (OutputStream o = getContentResolver().openOutputStream(destino)) {
                if (o == null) return false;
                o.write(datos);
            }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(destino, v, null, null);
            return true;
        }
        File dir = checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
            ? Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS) : getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) return false;
        if (!dir.exists()) dir.mkdirs();
        File f = new File(dir, nombre);
        for (int i = 1; f.exists() && i < 100; i++) f = new File(dir, i + "-" + nombre);
        try (OutputStream o = new FileOutputStream(f)) {
            o.write(datos);
        }
        return true;
    }

    private static String limpiarNombre(String n) {
        String s = n == null ? "" : n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (s.isEmpty() || s.equals(".") || s.equals("..")) s = "archivo";
        return s.length() > 120 ? s.substring(s.length() - 120) : s;
    }

    // ── Lo demas ──────────────────────────────────────────

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    int dp(int n) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, n, getResources().getDisplayMetrics()));
    }

    int fondo() {
        return fondo;
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        guardarFoto();
    }

    @Override
    protected void onResume() {
        super.onResume();
        actualizarAtras();
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        if (ventana != null) cerrarVentana();
        if (web != null) {
            raiz.removeView(web);
            web.destroy();
            web = null;
        }
        if (viva.get() == this) viva = new WeakReference<>(null);
        super.onDestroy();
    }
}
