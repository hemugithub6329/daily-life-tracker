package com.dailytracker.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(StudyStopwatchPlugin.class);
        registerPlugin(AppLimitsPlugin.class);
        registerPlugin(TimeAlarmsPlugin.class);
        registerPlugin(EpisodeStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
