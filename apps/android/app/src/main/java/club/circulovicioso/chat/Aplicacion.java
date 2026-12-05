package club.circulovicioso.chat;

import android.app.Application;
import android.content.Context;
import android.util.Log;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

// Al arrancar la app: el canal de los avisos y Firebase (solo si la app se armo con firebase.properties; sin eso anda
// igual, sin avisos). Firebase se arma a mano con esos valores, sin google-services.json.
public class Aplicacion extends Application {
    private static boolean firebase = false;

    @Override
    public void onCreate() {
        super.onCreate();
        Avisos.crearCanal(this);
        iniciarFirebase(this);
    }

    static synchronized boolean iniciarFirebase(Context c) {
        if (firebase) return true;
        if (BuildConfig.FB_APP_ID.isEmpty() || BuildConfig.FB_API_KEY.isEmpty() || BuildConfig.FB_PROJECT_ID.isEmpty()
            || BuildConfig.FB_SENDER_ID.isEmpty()) return false;
        try {
            if (FirebaseApp.getApps(c).isEmpty()) {
                FirebaseApp.initializeApp(c.getApplicationContext(), new FirebaseOptions.Builder()
                    .setApplicationId(BuildConfig.FB_APP_ID)
                    .setApiKey(BuildConfig.FB_API_KEY)
                    .setProjectId(BuildConfig.FB_PROJECT_ID)
                    .setGcmSenderId(BuildConfig.FB_SENDER_ID)
                    .build());
            }
            firebase = true;
        } catch (Exception e) {
            Log.w("CVChat", "Firebase no arranco: " + e.getMessage());
        }
        return firebase;
    }
}
