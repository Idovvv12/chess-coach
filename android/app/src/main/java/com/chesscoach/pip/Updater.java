package com.chesscoach.pip;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.json.JSONObject;

/**
 * Updates the app's web files from GitHub releases (made by scripts/release.mjs).
 * An update must be signed with the key that signed this app. It is used from the next start,
 * and dropped again if it fails to start twice.
 */
@CapacitorPlugin(name = "Updater")
public class Updater extends Plugin {

    private static final String BASE = "https://github.com/Idovvv12/chess-coach/releases/latest/download/";

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("updater", Context.MODE_PRIVATE);
    }

    private static File dir(Context c, int version) {
        return new File(c.getFilesDir(), "web/" + version);
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo info(Context c, int flags) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), flags);
        } catch (PackageManager.NameNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Picks which version to run. Called before Capacitor loads the page. */
    @SuppressWarnings("deprecation")
    static synchronized void start(Context c) {
        SharedPreferences p = prefs(c);
        int apk = info(c, 0).versionCode;
        SharedPreferences.Editor e = p.edit();
        int use = 0;
        if (p.getInt("apk", 0) != apk) {
            e.clear().putInt("apk", apk); // a newly installed app brings its own, newer files
        } else {
            use = p.getInt("use", 0);
            int next = p.getInt("next", 0), tries = p.getInt("tries", 0);
            if (next > 0) {
                use = next;
                tries = 0;
            } else if (use > 0 && tries >= 2) {
                e.putInt("bad", use);
                use = 0;
            }
            e.putInt("use", use).putInt("next", 0).putInt("tries", use > 0 ? tries + 1 : 0);
        }
        e.commit();
        c.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(WebView.CAP_SERVER_PATH, use > 0 ? dir(c, use).getPath() : "")
            .commit();
        File[] all = new File(c.getFilesDir(), "web").listFiles();
        if (all != null) for (File f : all) if (!f.getName().equals(String.valueOf(use))) delete(f);
    }

    /** The page started fine, so keep this version. */
    @PluginMethod
    public void ok(PluginCall call) {
        prefs(getContext()).edit().putInt("tries", 0).apply();
        call.resolve();
    }

    @PluginMethod
    public void restart(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().recreate());
    }

    /** Resolves { state: "latest" | "ready" | "apk" }; "apk" means the new version needs a new install. */
    @PluginMethod
    public void check(PluginCall call) {
        int current = call.getInt("v", 0);
        new Thread(() -> {
            try {
                call.resolve(new JSObject().put("state", fetch(getContext(), current)));
            } catch (Exception e) {
                Log.w("Updater", e);
                call.reject("Update check failed", e);
            }
        }).start();
    }

    @SuppressWarnings("deprecation")
    private static synchronized String fetch(Context c, int current) throws Exception {
        SharedPreferences p = prefs(c);
        JSONObject m = new JSONObject(new String(get("update.json", 10_000), "UTF-8"));
        int v = m.getInt("v");
        if (v <= current || v == p.getInt("bad", 0)) return "latest";
        if (v == p.getInt("next", 0)) return "ready";
        if (m.getInt("apk") > info(c, 0).versionCode) return "apk";

        byte[] zip = get("www.zip", 50_000_000);
        byte[] cert = info(c, PackageManager.GET_SIGNATURES).signatures[0].toByteArray();
        Signature s = Signature.getInstance("SHA256withRSA");
        s.initVerify(CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(cert)));
        s.update((v + "\n").getBytes("UTF-8"));
        s.update(zip);
        if (!s.verify(Base64.decode(m.getString("sig"), Base64.DEFAULT))) throw new SecurityException("Bad signature");

        File out = dir(c, v), file = new File(c.getCacheDir(), "www.zip");
        delete(out);
        try (OutputStream o = new FileOutputStream(file)) {
            o.write(zip);
        }
        try (ZipFile z = new ZipFile(file)) {
            String root = out.getCanonicalPath() + File.separator;
            for (Enumeration<? extends ZipEntry> en = z.entries(); en.hasMoreElements(); ) {
                ZipEntry entry = en.nextElement();
                if (entry.isDirectory()) continue;
                File f = new File(out, entry.getName()).getCanonicalFile();
                if (!f.getPath().startsWith(root)) throw new SecurityException("Bad path");
                f.getParentFile().mkdirs();
                try (InputStream i = z.getInputStream(entry); OutputStream o = new FileOutputStream(f)) {
                    copy(i, o, Long.MAX_VALUE);
                }
            }
        }
        file.delete();
        p.edit().putInt("next", v).commit(); // only now that every file is written
        return "ready";
    }

    private static byte[] get(String name, long max) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(BASE + name).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(30000);
        h.setRequestProperty("User-Agent", "ChessCoachApp/1.0");
        try {
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (InputStream i = h.getInputStream()) {
                copy(i, o, max);
            }
            return o.toByteArray();
        } finally {
            h.disconnect();
        }
    }

    private static void copy(InputStream i, OutputStream o, long max) throws IOException {
        byte[] b = new byte[16384];
        long total = 0;
        for (int n; (n = i.read(b)) > 0; o.write(b, 0, n)) if ((total += n) > max) throw new IOException("Too big");
    }

    private static void delete(File f) {
        File[] in = f.listFiles();
        if (in != null) for (File x : in) delete(x);
        f.delete();
    }
}
