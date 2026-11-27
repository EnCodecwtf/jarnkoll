package se.jarnkoll.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.speech.tts.TextToSpeech;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/**
 * Promenadläge: räknar steg med telefonens stegsensor i en förgrundstjänst så att
 * det fungerar i fickan med släckt skärm. Säger till (röst + vibration) vid varje
 * jämnt antal steg, t.ex. 1 000, 2 000 … och när dagsmålet nås.
 */
public class StepService extends Service implements SensorEventListener {
    static final String PREFS = "jarnkoll_steps";
    static final String CHANNEL = "jarnkoll_walk";
    static final int NOTIF_ID = 7101;
    static final String ACTION_STOP = "se.jarnkoll.app.STOP_WALK";

    private SensorManager sensorManager;
    private PowerManager.WakeLock wakeLock;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    private float base = -1f;
    private int steps = 0;
    private int baseToday = 0;
    private int goal = 10000;
    private int every = 1000;
    private boolean voice = true;
    private long startedAt = 0L;
    private int lastNotified = -1;
    private boolean goalAnnounced = false;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences p = prefs(this);
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            finishSession();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null && intent.hasExtra("goal")) {
            goal = intent.getIntExtra("goal", 10000);
            every = intent.getIntExtra("every", 1000);
            voice = intent.getBooleanExtra("voice", true);
            baseToday = intent.getIntExtra("baseToday", 0);
            if (!p.getBoolean("running", false)) {
                startedAt = System.currentTimeMillis();
                steps = 0;
                base = -1f;
            } else {
                startedAt = p.getLong("startedAt", System.currentTimeMillis());
                steps = p.getInt("steps", 0);
                base = p.getFloat("base", -1f);
            }
            p.edit()
                .putBoolean("running", true)
                .putLong("startedAt", startedAt)
                .putInt("steps", steps)
                .putInt("goal", goal)
                .putInt("every", every)
                .putBoolean("voice", voice)
                .putInt("baseToday", baseToday)
                .putFloat("base", base)
                .apply();
        } else {
            // Omstartad av systemet
            if (!p.getBoolean("running", false)) {
                stopSelf();
                return START_NOT_STICKY;
            }
            goal = p.getInt("goal", 10000);
            every = p.getInt("every", 1000);
            voice = p.getBoolean("voice", true);
            baseToday = p.getInt("baseToday", 0);
            startedAt = p.getLong("startedAt", System.currentTimeMillis());
            steps = p.getInt("steps", 0);
            base = p.getFloat("base", -1f);
        }
        goalAnnounced = baseToday + steps >= goal;
        createChannel();
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH);
        } else {
            startForeground(NOTIF_ID, n);
        }
        startSensor();
        return START_STICKY;
    }

    private void startSensor() {
        if (sensorManager != null) return;
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        Sensor sensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER, true);
        if (sensor == null) sensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (sensor != null) sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, 0);

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jarnkoll:walk");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(4L * 60L * 60L * 1000L);

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                tts.setLanguage(new Locale("sv", "SE"));
                ttsReady = true;
            }
        });
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        float total = event.values[0];
        if (base < 0f || total < base) base = total - steps; // första värdet eller omstart av telefonen
        int s = Math.round(total - base);
        if (s == steps) return;
        int before = baseToday + steps;
        steps = s;
        int now = baseToday + steps;
        prefs(this).edit().putInt("steps", steps).putFloat("base", base).apply();
        if (every > 0 && now / every > before / every) announce(now);
        if (lastNotified < 0 || now - lastNotified >= 10) {
            lastNotified = now;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.notify(NOTIF_ID, buildNotification());
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private void announce(int now) {
        int mark = (now / every) * every;
        String text;
        if (!goalAnnounced && now >= goal) {
            goalAnnounced = true;
            text = "Grattis! Du har nått " + goal + " steg idag.";
        } else if (now < goal) {
            text = mark + " steg. " + (goal - mark) + " kvar.";
        } else {
            text = mark + " steg.";
        }
        vibrate();
        if (voice && ttsReady && tts != null) tts.speak(text, TextToSpeech.QUEUE_ADD, null, "jk" + mark);
    }

    private void vibrate() {
        Vibrator v;
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            v = vm != null ? vm.getDefaultVibrator() : null;
        } else {
            v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        }
        if (v != null) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 250, 150, 250 }, -1));
    }

    private void createChannel() {
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Promenad", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotification() {
        int now = baseToday + steps;
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pOpen = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent stop = new Intent(this, StepService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent pStop = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Action stopAction = new Notification.Action.Builder(null, "Avsluta promenad", pStop).build();
        return new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_directions)
            .setContentTitle("Promenad: " + steps + " steg")
            .setContentText("Idag: " + now + " av " + goal + " steg")
            .setProgress(goal, Math.min(now, goal), false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pOpen)
            .addAction(stopAction)
            .build();
    }

    private void finishSession() {
        SharedPreferences p = prefs(this);
        if (!p.getBoolean("running", false)) return;
        int s = p.getInt("steps", steps);
        long start = p.getLong("startedAt", startedAt);
        SharedPreferences.Editor ed = p.edit().putBoolean("running", false);
        try {
            JSONArray arr = new JSONArray(p.getString("finished", "[]"));
            JSONObject o = new JSONObject();
            o.put("start", start);
            o.put("end", System.currentTimeMillis());
            o.put("steps", s);
            arr.put(o);
            ed.putString("finished", arr.toString());
        } catch (JSONException ignored) { }
        ed.apply();
    }

    @Override
    public void onDestroy() {
        if (sensorManager != null) sensorManager.unregisterListener(this);
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (tts != null) tts.shutdown();
        super.onDestroy();
    }
}
