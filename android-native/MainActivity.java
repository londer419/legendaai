package com.legendaai.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VideoSaverPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
