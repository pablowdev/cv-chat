package club.circulovicioso.chat;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

// Los avisos cifrados para este celular. El servidor (haven/src/fcm.js, sealPush) cierra cada aviso con el mismo cifrado
// de Web Push (RFC 8291, el "aes128gcm" de RFC 8188) antes de mandarlo por Firebase: el celular tiene su par de claves
// P-256 y un secreto de 16 bytes, y el servidor solo conoce la parte publica. Google (Firebase) lleva el aviso sin poder
// leerlo. Sin nada de Android, para poder probarlo con java comun (pruebas/SelladoPrueba.java).
final class Sellado {
    private Sellado() {}

    static KeyPair nuevoPar() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        return g.generateKeyPair();
    }

    // La clave publica como la manda un navegador (p256dh): 0x04 || X || Y (65 bytes)
    static byte[] publicaCruda(ECPublicKey k) {
        byte[] x = a32(k.getW().getAffineX()), y = a32(k.getW().getAffineY());
        byte[] r = new byte[65];
        r[0] = 4;
        System.arraycopy(x, 0, r, 1, 32);
        System.arraycopy(y, 0, r, 33, 32);
        return r;
    }

    private static byte[] a32(BigInteger n) {
        byte[] b = n.toByteArray();
        if (b.length == 32) return b;
        byte[] r = new byte[32];
        if (b.length > 32) System.arraycopy(b, b.length - 32, r, 0, 32); // (el 0 de signo de adelante)
        else System.arraycopy(b, 0, r, 32 - b.length, b.length);
        return r;
    }

    static ECPublicKey publicaDeCruda(byte[] cruda, ECParameterSpec curva) throws GeneralSecurityException {
        if (cruda == null || cruda.length != 65 || cruda[0] != 4) throw new GeneralSecurityException("clave publica rara");
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(cruda, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(cruda, 33, 65));
        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), curva));
    }

    static ECPrivateKey privadaDe(byte[] pkcs8) throws GeneralSecurityException {
        return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
    }

    // Abre un aviso. cuerpo: lo que manda el servidor (ya sin el base64). Devuelve el texto de adentro (un JSON, con
    // espacios de relleno al final para que todos los avisos midan parecido)
    static byte[] abrir(byte[] cuerpo, ECPrivateKey privada, byte[] publicaPropia, byte[] secreto) throws GeneralSecurityException {
        // Cabecera (RFC 8188 2.1): sal (16) | tamaño de registro (4) | largo del id (1) | id = clave publica del servidor
        if (cuerpo == null || cuerpo.length < 21) throw new GeneralSecurityException("aviso corto");
        byte[] sal = Arrays.copyOfRange(cuerpo, 0, 16);
        long rs = ((cuerpo[16] & 0xffL) << 24) | ((cuerpo[17] & 0xffL) << 16) | ((cuerpo[18] & 0xffL) << 8) | (cuerpo[19] & 0xffL);
        int idLargo = cuerpo[20] & 0xff;
        if (rs < 18 || rs > Integer.MAX_VALUE || cuerpo.length <= 21 + idLargo) throw new GeneralSecurityException("cabecera rara");
        byte[] publicaServidor = Arrays.copyOfRange(cuerpo, 21, 21 + idLargo);
        byte[] cifrado = Arrays.copyOfRange(cuerpo, 21 + idLargo, cuerpo.length);

        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(privada);
        ka.doPhase(publicaDeCruda(publicaServidor, privada.getParams()), true);
        byte[] compartido = ka.generateSecret();

        // RFC 8291 3.4 y RFC 8188 2.2
        byte[] info = juntar("WebPush: info\0".getBytes(StandardCharsets.US_ASCII), publicaPropia, publicaServidor);
        byte[] ikm = expandir(hmac(secreto, compartido), info, 32);
        byte[] prk = hmac(sal, ikm);
        byte[] cek = expandir(prk, "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII), 16);
        byte[] nonce = expandir(prk, "Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII), 12);

        // Los registros (RFC 8188 2): de rs bytes como mucho (con los 16 de la etiqueta); el texto de cada uno termina en
        // un 1 (o un 2 el ultimo) y ceros de relleno
        int tam = (int) rs;
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        long numero = 0;
        for (int i = 0; i < cifrado.length; i += tam, numero++) {
            byte[] parte = Arrays.copyOfRange(cifrado, i, Math.min(cifrado.length, i + tam));
            byte[] n = nonce.clone();
            long s = numero;
            for (int j = 11; j >= 4 && s != 0; j--, s >>>= 8) n[j] ^= (byte) (s & 0xff);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, n));
            byte[] plano = c.doFinal(parte);
            int fin = plano.length - 1;
            while (fin >= 0 && plano[fin] == 0) fin--;
            if (fin < 0) throw new GeneralSecurityException("registro sin delimitador");
            boolean ultimo = (long) i + tam >= cifrado.length;
            if (plano[fin] != (ultimo ? 2 : 1)) throw new GeneralSecurityException("delimitador raro");
            salida.write(plano, 0, fin);
        }
        return salida.toByteArray();
    }

    private static byte[] hmac(byte[] clave, byte[] datos) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(clave, "HmacSHA256"));
        return m.doFinal(datos);
    }

    // HKDF-Expand de un solo bloque (alcanza: nunca se piden mas de 32 bytes)
    private static byte[] expandir(byte[] prk, byte[] info, int largo) throws GeneralSecurityException {
        return Arrays.copyOf(hmac(prk, juntar(info, new byte[] { 1 })), largo);
    }

    private static byte[] juntar(byte[]... partes) {
        int n = 0;
        for (byte[] p : partes) n += p.length;
        byte[] r = new byte[n];
        int i = 0;
        for (byte[] p : partes) { System.arraycopy(p, 0, r, i, p.length); i += p.length; }
        return r;
    }
}
