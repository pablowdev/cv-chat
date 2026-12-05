package club.circulovicioso.chat;

import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Base64;

// Prueba de Sellado con java comun (sin Android), contra el cifrado de verdad del servidor (web-push en haven/src/fcm.js):
//   java ... SelladoPrueba nuevo                          -> p256dh auth privada (para darle al servidor)
//   java ... SelladoPrueba abrir p256dh auth privada sellado -> el texto de adentro
public class SelladoPrueba {
    public static void main(String[] a) throws Exception {
        Base64.Encoder u = Base64.getUrlEncoder().withoutPadding();
        Base64.Decoder d = Base64.getUrlDecoder();
        if (a[0].equals("nuevo")) {
            KeyPair kp = Sellado.nuevoPar();
            byte[] secreto = new byte[16];
            new SecureRandom().nextBytes(secreto);
            System.out.println(u.encodeToString(Sellado.publicaCruda((ECPublicKey) kp.getPublic())) + " " + u.encodeToString(secreto) + " "
                + Base64.getEncoder().encodeToString(kp.getPrivate().getEncoded()));
        } else {
            ECPrivateKey privada = Sellado.privadaDe(Base64.getDecoder().decode(a[3]));
            byte[] plano = Sellado.abrir(d.decode(a[4]), privada, d.decode(a[1]), d.decode(a[2]));
            new java.io.PrintStream(System.out, true, "UTF-8").println(new String(plano, "UTF-8").trim());
        }
    }
}
