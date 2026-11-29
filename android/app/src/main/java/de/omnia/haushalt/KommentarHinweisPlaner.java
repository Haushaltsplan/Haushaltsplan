package de.omnia.haushalt;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import java.util.concurrent.TimeUnit;

/** Plant Prüfung und Meldung, auch wenn Omnia geschlossen ist. */
public final class KommentarHinweisPlaner {

    static final String ACTION_TICK = "de.omnia.haushalt.KOMMENTAR_HINWEIS";
    private static final String WORK = "omnia-kommentar-hinweis";
    private static final long WECKER_MS = 20L * 60L * 1000L;

    private KommentarHinweisPlaner() {}

    static boolean hatToken(Context context) {
        String token = context
            .getSharedPreferences(KommentarHinweisNotifier.PREFS, Context.MODE_PRIVATE)
            .getString("token", "");
        return token != null && token.length() >= 16;
    }

    /** Periodische Arbeit plus Wecker. `sofort` startet eine Prüfung, ohne eine laufende zu verdrängen. */
    static void plane(Context context, boolean sofort) {
        if (!hatToken(context)) {
            return;
        }
        Constraints netz = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest arbeit = new PeriodicWorkRequest.Builder(
            KommentarHinweisWorker.class,
            15,
            TimeUnit.MINUTES
        )
            .setConstraints(netz)
            .build();
        WorkManager manager = WorkManager.getInstance(context);
        manager.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, arbeit);
        if (sofort) {
            einmalJetzt(context);
        }
        naechsterWecker(context);
    }

    static void einmalJetzt(Context context) {
        if (!hatToken(context)) {
            return;
        }
        Constraints netz = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        WorkManager.getInstance(context).enqueueUniqueWork(
            WORK + "-jetzt",
            ExistingWorkPolicy.KEEP,
            new OneTimeWorkRequest.Builder(KommentarHinweisWorker.class).setConstraints(netz).build()
        );
    }

    static void naechsterWecker(Context context) {
        if (!hatToken(context)) {
            return;
        }
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm == null) {
            return;
        }
        long wann = System.currentTimeMillis() + WECKER_MS;
        PendingIntent pi = wecker(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarm.canScheduleExactAlarms()) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wann, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wann, pi);
            } else {
                alarm.setExact(AlarmManager.RTC_WAKEUP, wann, pi);
            }
        } catch (SecurityException e) {
            try {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wann, pi);
            } catch (Exception ignored) {}
        }
    }

    private static PendingIntent wecker(Context context) {
        Intent intent = new Intent(context, KommentarHinweisEmpfaenger.class);
        intent.setAction(ACTION_TICK);
        return PendingIntent.getBroadcast(
            context,
            41023,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
