package se.jarnkoll.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;

@CapacitorPlugin(
    name = "Steps",
    permissions = {
        @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class StepPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        SensorManager sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        JSObject r = new JSObject();
        r.put("available", sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null);
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("activity") != PermissionState.GRANTED) {
            requestPermissionForAlias("activity", call, "afterActivity");
            return;
        }
        afterActivity(call);
    }

    @PermissionCallback
    private void afterActivity(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("activity") != PermissionState.GRANTED) {
            call.reject("Behörighet för fysisk aktivitet nekades");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "afterNotifications");
            return;
        }
        doStart(call);
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        doStart(call);
    }

    private void doStart(PluginCall call) {
        Intent i = new Intent(getContext(), StepService.class);
        i.putExtra("goal", call.getInt("goal", 10000));
        i.putExtra("every", call.getInt("every", 1000));
        i.putExtra("voice", call.getBoolean("voice", true));
        i.putExtra("baseToday", call.getInt("baseToday", 0));
        try {
            getContext().startForegroundService(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Kunde inte starta stegräknaren: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent i = new Intent(getContext(), StepService.class);
        i.setAction(StepService.ACTION_STOP);
        try {
            getContext().startService(i);
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        SharedPreferences p = StepService.prefs(getContext());
        JSObject r = new JSObject();
        r.put("running", p.getBoolean("running", false));
        r.put("steps", p.getInt("steps", 0));
        r.put("startedAt", p.getLong("startedAt", 0L));
        try {
            r.put("finished", new JSArray(p.getString("finished", "[]")));
        } catch (JSONException e) {
            r.put("finished", new JSArray());
        }
        call.resolve(r);
    }

    @PluginMethod
    public void clearFinished(PluginCall call) {
        StepService.prefs(getContext()).edit().putString("finished", "[]").apply();
        call.resolve();
    }
}
