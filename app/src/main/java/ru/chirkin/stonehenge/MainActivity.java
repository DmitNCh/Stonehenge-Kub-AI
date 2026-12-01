// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
package ru.chirkin.stonehenge;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;

public class MainActivity extends Activity implements SensorEventListener {
    private WebView webView;
    private ServerSocket serverSocket;
    private volatile boolean running = true;
    private int port = 0;
    private SensorManager sensorManager;
    private volatile int motionMilliG = 9800;

    public class BoardBridge {
        @JavascriptInterface
        public String readTelemetry() {
            try {
                Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                int level = 80, scale = 100, tempDeciC = 300, voltMv = 3950, plugged = 0;
                if (b != null) {
                    level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, 80);
                    scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                    tempDeciC = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 300);
                    voltMv = b.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 3950);
                    plugged = b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                }
                int pct = (scale > 0) ? (level * 100 / scale) : level;

                ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                int ramFreePct = 50, availMb = 2048;
                if (am != null) {
                    am.getMemoryInfo(mi);
                    availMb = (int) (mi.availMem / (1024L * 1024L));
                    if (mi.totalMem > 0) ramFreePct = (int) ((mi.availMem * 100L) / mi.totalMem);
                }

                ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
                int netCode = 0;
                if (cm != null && cm.getActiveNetwork() != null) {
                    NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
                    if (nc != null) netCode = nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? 2 : 1;
                }
                return pct + "," + tempDeciC + "," + voltMv + "," + ramFreePct + "," + availMb + "," + netCode + "," + motionMilliG + "," + plugged;
            } catch (Exception e) {
                return "85,310,4000,55,2048,1,9810,0";
            }
        }

        @JavascriptInterface
        public String readBgSummary() {
            SharedPreferences sp = getSharedPreferences("kub_bg_store", MODE_PRIVATE);
            int ticks = sp.getInt("bg_ticks", 0);
            int sumBat = sp.getInt("sum_bat", 0);
            int sumTemp = sp.getInt("sum_temp", 0);
            int sumRam = sp.getInt("sum_ram", 0);
            int drops = sp.getInt("net_drops", 0);
            int firstBat = sp.getInt("first_bat", 80);
            long firstTs = sp.getLong("first_ts", System.currentTimeMillis());
            int lastBat = sp.getInt("last_bat", 80);
            String dec = sp.getString("decision", "Накопление первичной базы...");
            long mins = Math.max(1L, (System.currentTimeMillis() - firstTs) / 60000L);
            int avgBat = ticks > 0 ? (sumBat / ticks) : lastBat;
            int avgTemp = ticks > 0 ? (sumTemp / ticks) : 300;
            int avgRam = ticks > 0 ? (sumRam / ticks) : 50;
            int bgOn = KubCoordinatorService.isServiceRunning ? 1 : 0;
            return bgOn + "|" + ticks + "|" + mins + "|" + avgBat + "|" + avgTemp + "|" + avgRam + "|" + drops + "|" + (firstBat - lastBat) + "|" + dec;
        }

        @JavascriptInterface
        public String toggleService(boolean enable) {
            Intent svc = new Intent(MainActivity.this, KubCoordinatorService.class);
            if (enable) {
                startForegroundService(svc);
                return "Непрерывная служба 24/7 ЗАПУЩЕНА.";
            } else {
                stopService(svc);
                return "Фоновая служба остановлена.";
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 10);
            }
        }
        // Автозапуск постоянной фоновой службы при старте
        startForegroundService(new Intent(this, KubCoordinatorService.class));

        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            Sensor acc = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (acc != null) sensorManager.registerListener(this, acc, SensorManager.SENSOR_DELAY_NORMAL);
        }

        startLocalServer();
        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        webView.addJavascriptInterface(new BoardBridge(), "AndroidBSD");
        webView.setWebViewClient(new WebViewClient());
        setContentView(webView);

        while (port == 0) {
            try { Thread.sleep(15); } catch (InterruptedException ignored) {}
        }
        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        if (e.sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
            double mag = Math.sqrt(e.values[0]*e.values[0] + e.values[1]*e.values[1] + e.values[2]*e.values[2]);
            motionMilliG = (int) (mag * 1000.0);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    private void startLocalServer() {
        new Thread(() -> {
            try {
                serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
                port = serverSocket.getLocalPort();
                while (running) {
                    Socket client = serverSocket.accept();
                    new Thread(() -> handleClient(client)).start();
                }
            } catch (Exception ignored) {}
        }).start();
    }

    private void handleClient(Socket client) {
        try (Socket c = client;
             BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream()));
             OutputStream out = c.getOutputStream()) {
            String reqLine = in.readLine();
            if (reqLine == null || reqLine.isEmpty()) return;
            String[] parts = reqLine.split(" ");
            String path = parts.length > 1 ? parts[1] : "/index.html";
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            if (path.equals("/") || path.isEmpty()) path = "/index.html";
            if (path.startsWith("/")) path = path.substring(1);
            String line;
            while ((line = in.readLine()) != null && !line.isEmpty()) {}

            byte[] body;
            String status = "200 OK";
            String mime = path.endsWith(".html") ? "text/html; charset=utf-8"
                        : (path.endsWith(".js") ? "application/javascript; charset=utf-8" : "text/plain; charset=utf-8");
            try (InputStream is = getAssets().open(path)) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int r;
                while ((r = is.read(buf)) != -1) bos.write(buf, 0, r);
                body = bos.toByteArray();
            } catch (Exception nf) { status = "404 Not Found"; body = new byte[0]; }

            String hdr = "HTTP/1.1 " + status + "\r\nContent-Type: " + mime + "\r\nContent-Length: " + body.length +
                    "\r\nCross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
            out.write(hdr.getBytes("UTF-8"));
            out.write(body);
            out.flush();
        } catch (Exception ignored) {}
    }

    @Override
    protected void onDestroy() {
        running = false;
        if (sensorManager != null) sensorManager.unregisterListener(this);
        try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
        super.onDestroy();
    }
}
