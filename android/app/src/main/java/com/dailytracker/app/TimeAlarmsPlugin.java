package com.dailytracker.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "TimeAlarms", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class TimeAlarmsPlugin extends Plugin {
    private MediaPlayer preview;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable previewTimeout = this::stopPreview;

    @PluginMethod
    public void pickSound(PluginCall call) {
        Intent picker = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, TimeAlarmService.systemSoundUri(call.getString("sound", "system:default")));
        try {
            startActivityForResult(call, picker, "soundPicked");
        } catch (RuntimeException error) {
            call.reject("Android could not open its alarm sound picker.", error);
        }
    }

    @ActivityCallback
    private void soundPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.resolve();
            return;
        }
        Uri uri = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        JSObject sound = new JSObject();
        if (uri != null && "content".equals(uri.getScheme())) {
            if (RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM).equals(uri)) {
                sound.put("sound", "system:default");
                sound.put("soundName", "Android default alarm");
            } else {
                Ringtone ringtone = RingtoneManager.getRingtone(getContext(), uri);
                sound.put("sound", "system:" + uri);
                sound.put("soundName", ringtone == null ? "Phone alarm sound" : ringtone.getTitle(getContext()));
            }
        }
        call.resolve(sound);
    }

    @PluginMethod
    public void preview(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stopPreview();
            try {
                preview = TimeAlarmService.openSound(getContext(), call.getString("sound", "sunrise"), false);
                preview.setOnCompletionListener(player -> stopPreview());
                preview.start();
                handler.postDelayed(previewTimeout, 5_000L);
                call.resolve();
            } catch (Exception error) {
                stopPreview();
                call.reject("Could not play this alarm sound.", error);
            }
        });
    }

    private void stopPreview() {
        handler.removeCallbacks(previewTimeout);
        if (preview != null) {
            preview.release();
            preview = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopPreview();
        super.handleOnDestroy();
    }

    static boolean notificationsAllowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        return manager.areNotificationsEnabled();
    }

    private void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("exact", TimeAlarmReceiver.canSchedule(getContext()));
        result.put("notifications", notificationsAllowed(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        try {
            TimeAlarmReceiver.sync(getContext(), call.getArray("jobs"));
            status(call);
        } catch (Exception error) {
            call.reject("Could not schedule alarms.", error);
        }
    }

    @PluginMethod
    public void requestSetup(PluginCall call) {
        if ("exact".equals(call.getString("kind")) && Build.VERSION.SDK_INT >= 31 && !TimeAlarmReceiver.canSchedule(getContext())) {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getContext().getPackageName())));
        } else if ("notifications".equals(call.getString("kind")) && !notificationsAllowed(getContext())) {
            if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED
                && getPermissionState("notifications") != PermissionState.DENIED) {
                requestPermissionForAlias("notifications", call, "afterPermission");
                return;
            }
            getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        }
        status(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        status(call);
    }

    @PluginMethod
    public void readSound(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[a-f0-9-]{36}")) {
            call.reject("Invalid alarm sound.");
            return;
        }
        try (FileInputStream stream = getContext().openFileInput("alarm-" + id);
             ByteArrayOutputStream data = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count = stream.read(buffer)) != -1;) {
                data.write(buffer, 0, count);
            }
            JSObject result = new JSObject();
            result.put("base64", Base64.encodeToString(data.toByteArray(), Base64.NO_WRAP));
            call.resolve(result);
        } catch (FileNotFoundException ignored) {
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not back up an alarm sound.", error);
        }
    }

    @PluginMethod
    public void saveSound(PluginCall call) {
        String id = call.getString("id", "");
        String encoded = call.getString("base64", "");
        if (!id.matches("[a-f0-9-]{36}") || encoded.isEmpty() || encoded.length() > 14_000_000) {
            call.reject("Choose an audio file up to 10 MB.");
            return;
        }
        try (FileOutputStream stream = getContext().openFileOutput("alarm-" + id, Context.MODE_PRIVATE)) {
            stream.write(Base64.decode(encoded, Base64.DEFAULT));
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save your sound.", error);
        }
    }
}
