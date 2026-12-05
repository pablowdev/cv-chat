package club.circulovicioso.chat;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;

// Las claves de los avisos de este celular (Sellado): se crean la primera vez y quedan en el almacenamiento privado de la
// app (sin copia en la nube: allowBackup=false). Al servidor solo va la parte publica (p256dh) y el secreto (auth), como
// las de un navegador; la privada nunca sale del celular.
final class Claves {
    private static final String ARCHIVO = "cvchat_avisos";
    private static final int B64 = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;
    private static Claves cargadas;

    final ECPrivateKey privada;
    final byte[] publica;
    final byte[] secreto;

    private Claves(ECPrivateKey privada, byte[] publica, byte[] secreto) {
        this.privada = privada;
        this.publica = publica;
        this.secreto = secreto;
    }

    static synchronized Claves de(Context c) throws GeneralSecurityException {
        if (cargadas != null) return cargadas;
        SharedPreferences p = c.getApplicationContext().getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE);
        String priv = p.getString("privada", null), pub = p.getString("publica", null), sec = p.getString("secreto", null);
        if (priv != null && pub != null && sec != null) {
            try {
                cargadas = new Claves(Sellado.privadaDe(Base64.decode(priv, Base64.NO_WRAP)), Base64.decode(pub, B64), Base64.decode(sec, B64));
                return cargadas;
            } catch (Exception e) {
                // (rotas: se hacen de nuevo; el servidor recibe las nuevas la proxima vez que se abre la app)
            }
        }
        KeyPair kp = Sellado.nuevoPar();
        byte[] secreto = new byte[16];
        new SecureRandom().nextBytes(secreto);
        byte[] publica = Sellado.publicaCruda((ECPublicKey) kp.getPublic());
        p.edit()
            .putString("privada", Base64.encodeToString(kp.getPrivate().getEncoded(), Base64.NO_WRAP))
            .putString("publica", Base64.encodeToString(publica, B64))
            .putString("secreto", Base64.encodeToString(secreto, B64))
            .commit();
        cargadas = new Claves((ECPrivateKey) kp.getPrivate(), publica, secreto);
        return cargadas;
    }

    String p256dh() { return Base64.encodeToString(publica, B64); }

    String auth() { return Base64.encodeToString(secreto, B64); }

    // Abre un aviso del servidor (el campo "enc", en base64url)
    byte[] abrir(String enc) throws GeneralSecurityException {
        return Sellado.abrir(Base64.decode(enc, B64), privada, publica, secreto);
    }
}
