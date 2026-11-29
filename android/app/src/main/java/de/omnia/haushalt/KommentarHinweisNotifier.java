package de.omnia.haushalt;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/** System-Benachrichtigung, Tippen öffnet die Kommentar-Seite. */
public final class KommentarHinweisNotifier {

    static final String PREFS = "omnia_kommentar";
    static final String CHANNEL_ID = "omnia_kommentare";
    private static final String LAUF_CHANNEL_ID = "omnia_kommentare_lauf";
    private static final int NOTIFY_ID = 41021;
    static final int LAUF_NOTIFY_ID = 41022;

    private KommentarHinweisNotifier() {}

    /** Leise Meldung, solange die Prüfung im Hintergrund läuft. */
    static android.app.Notification laufend(Context context) {
        ensureLaufChannel(context);
        return new NotificationCompat.Builder(context, LAUF_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(context.getString(R.string.kommentar_lauf))
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .build();
    }

    static void show(Context context, String titel, String text, String origin) {
        ensureChannel(context);
        String basis = origin == null || origin.isEmpty()
            ? "https://haushaltsplan-blue.vercel.app"
            : origin.replaceAll("/+$", "");
        Intent open = new Intent(context, MainActivity.class);
        open.setAction(Intent.ACTION_VIEW);
        open.setData(Uri.parse(basis + "/youtube?modus=kommentare"));
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            context,
            41021,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(titel == null || titel.isEmpty() ? "YouTube-Kommentare" : titel)
            .setContentText(text == null ? "" : text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text == null ? "" : text))
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(NOTIFY_ID, builder.build());
        }
    }

    private static void ensureLaufChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            LAUF_CHANNEL_ID,
            context.getString(R.string.kommentar_lauf),
            NotificationManager.IMPORTANCE_MIN
        );
        channel.setDescription(context.getString(R.string.kommentar_lauf_desc));
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.kommentar_channel),
            NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription(context.getString(R.string.kommentar_channel_desc));
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }
}
