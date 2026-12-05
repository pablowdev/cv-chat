package club.circulovicioso.chat;

import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

// Lo del club que la pagina abre aparte (window.open o target=_blank: un archivo adjunto, el foro, un juego...): en una
// ventana adentro de la app, con la misma sesion, como hacia Chrome con la pestaña de encima. Arriba: cerrar, el titulo
// y abrirla en el navegador. Si lo que se abrio era una descarga, la ventana se cierra sola.
final class Ventana {
    final LinearLayout caja;
    final WebView web;
    private final Lanzador app;
    private final TextView titulo;
    private String primera;
    private boolean cargo = false;

    Ventana(Lanzador app, Uri u) {
        this.app = app;
        caja = new LinearLayout(app);
        caja.setOrientation(LinearLayout.VERTICAL);
        caja.setBackgroundColor(app.fondo());
        caja.setClickable(true);

        LinearLayout barra = new LinearLayout(app);
        barra.setOrientation(LinearLayout.HORIZONTAL);
        barra.setGravity(Gravity.CENTER_VERTICAL);
        barra.setBackgroundColor(Color.parseColor("#1E1F22"));
        TextView cerrar = boton("✕", "Cerrar");
        cerrar.setOnClickListener((v) -> app.cerrarVentana());
        titulo = new TextView(app);
        titulo.setTextColor(Color.parseColor("#F2F3F5"));
        titulo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        titulo.setSingleLine(true);
        titulo.setEllipsize(TextUtils.TruncateAt.END);
        TextView fuera = boton("↗", "Abrir en el navegador");
        fuera.setOnClickListener((v) -> {
            String actual = Ventana.this.web.getUrl();
            if (actual != null) app.abrirFuera(Uri.parse(actual));
        });
        barra.addView(cerrar, new LinearLayout.LayoutParams(app.dp(48), app.dp(48)));
        barra.addView(titulo, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        barra.addView(fuera, new LinearLayout.LayoutParams(app.dp(48), app.dp(48)));
        caja.addView(barra, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, app.dp(48)));

        web = new WebView(app);
        app.configurar(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return app.decidir(r.getUrl(), r.isForMainFrame());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                cargo = true;
                if (TextUtils.isEmpty(titulo.getText())) titulo(v.getTitle());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                app.cerrarVentana();
                return true;
            }
        });
        new Puente(app).instalar(web);
        caja.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        ir(u);
    }

    private TextView boton(String texto, String descripcion) {
        TextView b = new TextView(app);
        b.setText(texto);
        b.setContentDescription(descripcion);
        b.setTextColor(Color.parseColor("#DBDEE1"));
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        b.setGravity(Gravity.CENTER);
        TypedValue tv = new TypedValue();
        if (app.getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)) b.setBackgroundResource(tv.resourceId);
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    void ir(Uri u) {
        primera = u.toString();
        cargo = false;
        titulo(Lanzador.host(u));
        web.loadUrl(primera);
    }

    void titulo(String t) {
        if (t != null && !t.isEmpty() && !t.startsWith("http")) titulo.setText(t);
        else if (t != null && !t.isEmpty() && TextUtils.isEmpty(titulo.getText())) titulo.setText(t);
    }

    // La ventana no mostro nada todavia y lo primero que se abrio resulto ser una descarga
    boolean soloDescarga(String url) {
        return !cargo && url != null && url.equals(primera);
    }

    void atras() {
        if (web.canGoBack()) web.goBack();
        else app.cerrarVentana();
    }

    void destruir() {
        web.stopLoading();
        web.destroy();
    }
}
