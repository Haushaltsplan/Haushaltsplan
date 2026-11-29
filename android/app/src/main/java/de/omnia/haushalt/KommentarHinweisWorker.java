package de.omnia.haushalt;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.work.ForegroundInfo;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Prüft im Hintergrund auf neue Kommentar-Entwürfe und zeigt eine Benachrichtigung. */
public class KommentarHinweisWorker extends Worker {

    private static final long ABSTAND_MS = 45L * 60L * 1000L;

    public KommentarHinweisWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        SharedPreferences prefs = getApplicationContext().getSharedPreferences(
            KommentarHinweisNotifier.PREFS,
            Context.MODE_PRIVATE
        );
        String token = prefs.getString("token", "");
        String origin = prefs.getString("origin", "https://haushaltsplan-blue.vercel.app");
        if (token == null || token.length() < 16) {
            return Result.success();
        }
        String basis = origin.replaceAll("/+$", "");
        String url = basis + "/api/youtube/kommentare/hinweis";
        try {
            JSONObject stand = new JSONObject(tausch("GET", url, token, null));
            if (istAlt(stand.optString("letzterLauf", ""))) {
                imVordergrund();
                tausch("POST", url, token, "{\"aktion\":\"pruefen\"}");
                stand = new JSONObject(tausch("GET", url, token, null));
            }
            JSONArray neu = stand.optJSONArray("neu");
            if (neu == null || neu.length() == 0) {
                return Result.success();
            }
            String titel = neu.length() == 1 ? "Neuer Kommentar-Entwurf" : neu.length() + " neue Kommentar-Entwürfe";
            StringBuilder text = new StringBuilder();
            JSONArray ids = new JSONArray();
            int max = Math.min(3, neu.length());
            for (int i = 0; i < neu.length(); i++) {
                JSONObject eintrag = neu.getJSONObject(i);
                ids.put(eintrag.optString("videoId"));
                if (i < max) {
                    if (text.length() > 0) {
                        text.append('\n');
                    }
                    text.append(eintrag.optString("kanalName", "Kanal"));
                    text.append(": ");
                    text.append(eintrag.optString("titel", ""));
                }
            }
            KommentarHinweisNotifier.show(getApplicationContext(), titel, text.toString(), basis);
            JSONObject ack = new JSONObject();
            ack.put("aktion", "ack");
            ack.put("videoIds", ids);
            tausch("POST", url, token, ack.toString());
            return Result.success();
        } catch (IllegalStateException e) {
            String msg = e.getMessage() == null ? "" : e.getMessage();
            if (msg.contains("HTTP 401") || msg.contains("HTTP 403") || msg.contains("HTTP 404")) {
                return Result.success();
            }
            return Result.retry();
        } catch (Exception e) {
            return Result.retry();
        }
    }

    private void imVordergrund() {
        try {
            android.app.Notification hinweis = KommentarHinweisNotifier.laufend(getApplicationContext());
            ForegroundInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? new ForegroundInfo(
                    KommentarHinweisNotifier.LAUF_NOTIFY_ID,
                    hinweis,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                )
                : new ForegroundInfo(KommentarHinweisNotifier.LAUF_NOTIFY_ID, hinweis);
            setForegroundAsync(info).get(8, TimeUnit.SECONDS);
        } catch (Exception ignored) {}
    }

    private static boolean istAlt(String iso) {
        if (iso == null || iso.isEmpty() || "null".equals(iso)) {
            return true;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        try {
            return System.currentTimeMillis() - Instant.parse(iso).toEpochMilli() > ABSTAND_MS;
        } catch (Exception e) {
            return true;
        }
    }

    private static String tausch(String method, String url, String token, String body) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(20_000);
        conn.setReadTimeout(body != null && body.contains("pruefen") ? 240_000 : 20_000);
        conn.setRequestMethod(method);
        conn.setRequestProperty("Authorization", "Bearer " + token);
        conn.setRequestProperty("Accept", "application/json");
        if (body != null) {
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            OutputStream out = conn.getOutputStream();
            out.write(bytes);
            out.close();
        }
        int code = conn.getResponseCode();
        InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
        String text = lesen(in);
        if (code >= 400) {
            throw new IllegalStateException("HTTP " + code);
        }
        return text;
    }

    private static String lesen(InputStream in) throws Exception {
        if (in == null) {
            return "";
        }
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] tmp = new byte[4096];
        int n;
        while ((n = in.read(tmp)) >= 0) {
            buf.write(tmp, 0, n);
        }
        in.close();
        return buf.toString(StandardCharsets.UTF_8.name());
    }
}
