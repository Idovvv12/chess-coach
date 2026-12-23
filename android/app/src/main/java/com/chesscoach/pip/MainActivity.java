package com.chesscoach.pip;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        Updater.start(this);
        registerPlugin(Updater.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
