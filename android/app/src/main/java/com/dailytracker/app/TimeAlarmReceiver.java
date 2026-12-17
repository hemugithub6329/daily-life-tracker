package com.dailytracker.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

public class TimeAlarmReceiver extends BroadcastReceiver {
    private static final String FIRE = "com.dailytracker.app.FIRE_TIME_ALARM";
    private static final String SNOOZE_PREFIX = "snooze:";
    private static final long LATE_WINDOW_MS = 10 * 60_000L;

    static boolean canSchedule(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    private static SharedPreferences jobs(Context context) {
        return context.getSharedPreferences("time_alarm_jobs", Context.MODE_PRIVATE);
    }

    private static PendingIntent pending(Context context, String id) {
        Intent intent = new Intent(context, TimeAlarmReceiver.class)
            .setAction(FIRE).setData(Uri.fromParts("dailytracker-alarm", id, null));
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context context, JSONObject job) throws JSONException {
        if (!canSchedule(context) || !TimeAlarmsPlugin.notificationsAllowed(context)) return;
        long at = job.getLong("at");
        if (at < System.currentTimeMillis() - LATE_WINDOW_MS) return;
        Intent open = new Intent(context, MainActivity.class);
        PendingIntent show = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE);
        context.getSystemService(AlarmManager.class).setAlarmClock(
            new AlarmManager.AlarmClockInfo(at, show), pending(context, job.getString("id"))
        );
    }

    static synchronized void sync(Context context, JSONArray incoming) throws JSONException {
        SharedPreferences jobs = jobs(context);
        Set<String> ids = new HashSet<>();
        for (int index = 0; index < incoming.length(); index++) {
            JSONObject job = incoming.getJSONObject(index);
            String id = job.getString("id");
            ids.add(id);
            JSONObject saved = new JSONObject(jobs.getString(id, "{}"));
            JSONArray days = job.optJSONArray("days");
            boolean recurring = days != null && days.length() > 0;
            boolean sameSchedule = recurring && job.optString("time").equals(saved.optString("time"))
                && days.toString().equals(saved.optString("days"));
            long now = System.currentTimeMillis();
            if (sameSchedule) {
                long savedAt = saved.getLong("at");
                job.put("at", savedAt < now - LATE_WINDOW_MS ? nextOccurrence(job, now) : savedAt);
            } else if (recurring && job.getLong("at") <= now) {
                job.put("at", nextOccurrence(job, now));
            }
            // A delivered one-shot stays consumed until the UI removes or changes it.
            if (job.getLong("at") == saved.optLong("at") && saved.optBoolean("delivered")) continue;
            jobs.edit().putString(id, job.toString()).apply();
            schedule(context, job);
        }
        for (String id : jobs.getAll().keySet()) {
            if (ids.contains(id)) continue;
            if (id.startsWith(SNOOZE_PREFIX)) {
                JSONObject snooze = new JSONObject(jobs.getString(id, "{}"));
                if (snooze.optLong("at") >= System.currentTimeMillis() - LATE_WINDOW_MS) continue;
            }
            context.getSystemService(AlarmManager.class).cancel(pending(context, id));
            jobs.edit().remove(id).apply();
        }
    }

    private static long nextOccurrence(JSONObject job, long now) throws JSONException {
        String[] time = job.getString("time").split(":");
        JSONArray days = job.getJSONArray("days");
        Calendar date = Calendar.getInstance();
        date.setTimeInMillis(now);
        date.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
        date.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        date.set(Calendar.SECOND, 0);
        date.set(Calendar.MILLISECOND, 0);
        for (int offset = 0; offset <= 7; offset++) {
            if (date.getTimeInMillis() > now) {
                for (int index = 0; index < days.length(); index++) {
                    if (days.getInt(index) == date.get(Calendar.DAY_OF_WEEK) - 1) return date.getTimeInMillis();
                }
            }
            date.add(Calendar.DATE, 1);
            date.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
            date.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        }
        throw new JSONException("No repeat day found");
    }

    static synchronized void snooze(Context context, JSONObject alarm) throws JSONException {
        JSONObject job = new JSONObject(alarm.toString());
        String id = job.getString("id");
        if (!id.startsWith(SNOOZE_PREFIX)) job.put("id", SNOOZE_PREFIX + id);
        job.put("days", new JSONArray());
        job.put("at", System.currentTimeMillis() + 5 * 60_000L);
        job.remove("delivered");
        jobs(context).edit().putString(job.getString("id"), job.toString()).apply();
        schedule(context, job);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        synchronized (TimeAlarmReceiver.class) {
            try {
                SharedPreferences jobs = jobs(context);
                long now = System.currentTimeMillis();
                if (!FIRE.equals(intent.getAction())) {
                    boolean wallClockChanged = Intent.ACTION_TIME_CHANGED.equals(intent.getAction())
                        || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction());
                    for (String id : jobs.getAll().keySet()) {
                        JSONObject job = new JSONObject(jobs.getString(id, "{}"));
                        if (job.optBoolean("delivered")) continue;
                        JSONArray days = job.optJSONArray("days");
                        boolean expired = job.optLong("at") < now - LATE_WINDOW_MS;
                        if (days != null && days.length() > 0 && (expired || wallClockChanged)) {
                            job.put("at", nextOccurrence(job, now));
                            jobs.edit().putString(id, job.toString()).apply();
                        } else if (expired) {
                            context.getSystemService(AlarmManager.class).cancel(pending(context, id));
                            jobs.edit().remove(id).apply();
                            continue;
                        }
                        schedule(context, job);
                    }
                    return;
                }

                if (intent.getData() == null) return;
                String id = intent.getData().getSchemeSpecificPart();
                JSONObject job = new JSONObject(jobs.getString(id, "{}"));
                long at = job.optLong("at");
                if (job.optBoolean("delivered") || at > now + 1_000 || now - at > LATE_WINDOW_MS) return;
                if (TimeAlarmsPlugin.notificationsAllowed(context)) {
                    ContextCompat.startForegroundService(context, new Intent(context, TimeAlarmService.class)
                        .putExtra("alarm", job.toString()));
                }
                JSONArray days = job.optJSONArray("days");
                if (days != null && days.length() > 0) {
                    job.put("at", nextOccurrence(job, now));
                    jobs.edit().putString(id, job.toString()).apply();
                    schedule(context, job);
                } else if (id.startsWith(SNOOZE_PREFIX)) {
                    jobs.edit().remove(id).apply();
                } else {
                    job.put("delivered", true);
                    jobs.edit().putString(id, job.toString()).apply();
                }
            } catch (JSONException | RuntimeException error) {
                Log.e("TimeAlarms", "Could not dispatch time alarm", error);
            }
        }
    }
}
