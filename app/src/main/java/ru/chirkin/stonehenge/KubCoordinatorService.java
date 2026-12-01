// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// Неусыпная фоновая служба накопления телеметрии и координации смартфона (24/7)
package ru.chirkin.stonehenge;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

public class KubCoordinatorService extends Service {
    private static final String CH_ID = "kub_coord_channel";
    public static volatile boolean isServiceRunning = false;
    private Handler handler;
    private Runnable ticker;

    @Override
    public void onCreate() {
        super.onCreate();
        isServiceRunning = true;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            NotificationChannel ch = new NotificationChannel(CH_ID, "Координатор СТОУНХЕНДЖ", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        startForeground(101, buildNotif("Инициализация непрерывного контура 24/7..."));

        handler = new Handler(Looper.getMainLooper());
        ticker = new Runnable() {
            @Override
            public void run() {
                if (!isServiceRunning) return;
                recordBackgroundSample();
                handler.postDelayed(this, 30000); // Каждые 30 секунд даже с выключенным экраном
            }
        };
        handler.post(ticker);
    }

    private Notification buildNotif(String text) {
        Intent i = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CH_ID)
                .setContentTitle("СТОУНХЕНДЖ КООРДИНАТОР (24/7)")
                .setContentText(text)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private void recordBackgroundSample() {
        try {
            Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            int lvl = 80, sc = 100, temp = 300, volt = 3950;
            if (b != null) {
                lvl = b.getIntExtra(BatteryManager.EXTRA_LEVEL, 80);
                sc = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                temp = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 300);
                volt = b.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 3950);
            }
            int pct = sc > 0 ? (lvl * 100 / sc) : lvl;

            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            int ramPct = 50;
            if (am != null) {
                am.getMemoryInfo(mi);
                if (mi.totalMem > 0) ramPct = (int) ((mi.availMem * 100L) / mi.totalMem);
            }

            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            int net = 0;
            if (cm != null && cm.getActiveNetwork() != null) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
                if (nc != null) net = nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? 2 : 1;
            }

            SharedPreferences sp = getSharedPreferences("kub_bg_store", MODE_PRIVATE);
            int totalBgTicks = sp.getInt("bg_ticks", 0) + 1;
            int sumBat = sp.getInt("sum_bat", 0) + pct;
            int sumTemp = sp.getInt("sum_temp", 0) + temp;
            int sumRam = sp.getInt("sum_ram", 0) + ramPct;
            int netDrops = sp.getInt("net_drops", 0) + (net == 0 ? 1 : 0);
            int firstBat = sp.getInt("first_bat", pct);
            long firstTs = sp.getLong("first_ts", System.currentTimeMillis());

            String decision = "ШТАТНЫЙ ХОД: Ресурсы в норме";
            if (temp > 395) decision = "РАЗГРУЗКА: Снизить тепловую нагрузку";
            else if (pct < 22) decision = "ЭКОНОМИЯ АКБ: Резервный режим";
            else if (net == 0) decision = "АВТОНОМНЫЙ КЭШ: Ожидание сети";
            else if (ramPct < 18) decision = "ОЧИСТКА ОЗУ: Мало свободной памяти";

            sp.edit()
                .putInt("bg_ticks", totalBgTicks)
                .putInt("sum_bat", sumBat)
                .putInt("sum_temp", sumTemp)
                .putInt("sum_ram", sumRam)
                .putInt("net_drops", netDrops)
                .putInt("first_bat", firstBat)
                .putLong("first_ts", firstTs)
                .putInt("last_bat", pct)
                .putInt("last_temp", temp)
                .putInt("last_volt", volt)
                .putInt("last_ram", ramPct)
                .putInt("last_net", net)
                .putString("decision", decision)
                .apply();

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                String summary = "Замеров:" + totalBgTicks + " | АКБ:" + pct + "% (" + (temp / 10.0) + "°C) | " + decision;
                nm.notify(101, buildNotif(summary));
            }
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY; // Автоматический перезапуск Android-системой!
    }

    @Override
    public void onDestroy() {
        isServiceRunning = false;
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
