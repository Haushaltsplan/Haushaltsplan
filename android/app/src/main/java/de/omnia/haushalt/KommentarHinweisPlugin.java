package de.omnia.haushalt;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "OmniaKommentarHinweis",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class KommentarHinweisPlugin extends Plugin {

    @PluginMethod
    public void aktiviere(PluginCall call) {
        String token = call.getString("token", "");
        String origin = call.getString("origin", "https://haushaltsplan-blue.vercel.app");
        if (token == null || token.length() < 16) {
            call.reject("Token fehlt.");
            return;
        }
        getContext()
            .getSharedPreferences(KommentarHinweisNotifier.PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString("token", token)
            .putString("origin", origin)
            .apply();
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissionForAlias("notifications", call, "nachErlaubnis");
            return;
        }
        scharf();
        call.resolve();
    }

    @PermissionCallback
    private void nachErlaubnis(PluginCall call) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            call.reject("Benachrichtigungs-Berechtigung fehlt.");
            return;
        }
        scharf();
        call.resolve();
    }

    @PluginMethod
    public void zeige(PluginCall call) {
        String origin = getContext()
            .getSharedPreferences(KommentarHinweisNotifier.PREFS, Context.MODE_PRIVATE)
            .getString("origin", "https://haushaltsplan-blue.vercel.app");
        KommentarHinweisNotifier.show(
            getContext(),
            call.getString("titel", "YouTube-Kommentare"),
            call.getString("text", ""),
            origin
        );
        call.resolve();
    }

    private void scharf() {
        KommentarHinweisPlaner.plane(getContext(), true);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || getActivity() == null) {
            return;
        }
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName())) {
            return;
        }
        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
        intent.setData(Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(intent);
    }
}
