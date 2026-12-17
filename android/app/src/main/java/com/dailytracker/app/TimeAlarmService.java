package com.dailytracker.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;

public class TimeAlarmService extends Service {
    private static final String CHANNEL = "daily_tracker_alarms";
    private static final int NOTIFICATION_ID = 10423;
    private static final String DISMISS = "dismiss";
    private static final String SNOOZE = "snooze";

    private final ArrayDeque<JSONObject> pending = new ArrayDeque<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::finishAlarm;
    private JSONObject active;
    private MediaPlayer player;

    static Uri systemSoundUri(String sound) {
        if (sound.startsWith("system:content://")) return Uri.parse(sound.substring("system:".length()));
        return RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
    }

    static MediaPlayer openSound(Context context, String sound, boolean loop) throws IOException {
        MediaPlayer audio = new MediaPlayer();
        try {
            audio.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            if (sound.startsWith("system:")) {
                audio.setDataSource(context, systemSoundUri(sound));
            } else if (sound.matches("[a-f0-9-]{36}")) {
                audio.setDataSource(new File(context.getFilesDir(), "alarm-" + sound).getPath());
            } else {
                String tone = sound.matches("sunrise|chime|pulse") ? sound : "sunrise";
                try (AssetFileDescriptor asset = context.getAssets().openFd("public/alarms/" + tone + ".wav")) {
                    audio.setDataSource(asset.getFileDescriptor(), asset.getStartOffset(), asset.getLength());
                }
            }
            if (loop) audio.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK);
            audio.setLooping(loop);
            audio.prepare();
            return audio;
        } catch (IOException | RuntimeException error) {
            audio.release();
            throw error;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Timers and alarms", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(null, null);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        String action = intent.getAction();
        try {
            if (DISMISS.equals(action) || SNOOZE.equals(action)) {
                if (active != null && intent.getLongExtra("at", 0) == active.optLong("at")
                    && active.optString("id").equals(intent.getStringExtra("id"))) {
                    try {
                        if (SNOOZE.equals(action)) TimeAlarmReceiver.snooze(this, active);
                    } finally {
                        finishAlarm();
                    }
                }
            } else {
                pending.add(new JSONObject(intent.getStringExtra("alarm")));
                if (active == null) ringNext();
            }
        } catch (Exception error) {
            Log.e("TimeAlarms", "Could not handle alarm action", error);
            if (active == null) stopSelf();
        }
        return START_NOT_STICKY;
    }

    private PendingIntent action(String name, int code) {
        Intent intent = new Intent(this, TimeAlarmService.class).setAction(name)
            .putExtra("id", active.optString("id")).putExtra("at", active.optLong("at"));
        return PendingIntent.getService(this, code, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void ringNext() {
        active = pending.poll();
        if (active == null) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return;
        }
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL)
            : new Notification.Builder(this);
        Notification notification = builder
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(active.optString("label", "Alarm"))
            .setContentText("Dismiss or snooze for 5 minutes")
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(new Notification.Action.Builder(null, "Dismiss", action(DISMISS, 1)).build())
            .addAction(new Notification.Action.Builder(null, "Snooze 5 min", action(SNOOZE, 2)).build())
            .build();
        startForeground(NOTIFICATION_ID, notification);
        try {
            try {
                player = openSound(this, active.optString("sound", "sunrise"), true);
            } catch (IOException | RuntimeException error) {
                try {
                    player = openSound(this, "sunrise", true);
                } catch (IOException | RuntimeException missingTone) {
                    player = MediaPlayer.create(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                        null, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build(), 0);
                    if (player != null) player.setLooping(true);
                }
            }
            if (player != null) player.start();
        } catch (RuntimeException error) {
            Log.e("TimeAlarms", "Could not play alarm sound", error);
        }
        handler.postDelayed(timeout, 5 * 60_000L);
    }

    private void finishAlarm() {
        releasePlayback();
        ringNext();
    }

    private void releasePlayback() {
        handler.removeCallbacks(timeout);
        if (player != null) {
            player.release();
            player = null;
        }
    }

    @Override
    public void onDestroy() {
        releasePlayback();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
