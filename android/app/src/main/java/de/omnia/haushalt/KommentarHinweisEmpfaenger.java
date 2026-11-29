package de.omnia.haushalt;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Startet die Prüfung nach Neustart, Update oder Wecker — ohne offene App. */
public class KommentarHinweisEmpfaenger extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!KommentarHinweisPlaner.hatToken(context)) {
            return;
        }
        String action = intent == null ? "" : intent.getAction();
        if (KommentarHinweisPlaner.ACTION_TICK.equals(action)) {
            KommentarHinweisPlaner.einmalJetzt(context);
            KommentarHinweisPlaner.naechsterWecker(context);
            return;
        }
        KommentarHinweisPlaner.plane(context, true);
    }
}
