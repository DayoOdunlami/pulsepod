package uk.flourishworks.lumo;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import uk.flourishworks.lumo.measure.RoomMeasurePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RoomMeasurePlugin.class);
        super.onCreate(savedInstanceState);
        // Nobody is touching the phone while they play, so do not let it sleep.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
