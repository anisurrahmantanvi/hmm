package com.iconnecto.app;

import android.content.Intent;
import android.content.Context;
import android.media.AudioManager;
import android.os.Build;
import android.view.WindowManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app start and stop the call foreground service. */
@CapacitorPlugin(name = "CallKeeper")
public class CallKeeperPlugin extends Plugin {
  @PluginMethod
  public void start(PluginCall call) {
    try {
      Intent i = new Intent(getContext(), CallService.class);
      i.putExtra("name", call.getString("name", "Call"));
      i.putExtra("video", Boolean.TRUE.equals(call.getBoolean("video", false)));
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(i);
      else getContext().startService(i);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  @PluginMethod
  public void stop(PluginCall call) {
    try {
      getContext().stopService(new Intent(getContext(), CallService.class));
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  /** Chooses where the call sound comes out: the loudspeaker (on = true) or the quiet earpiece / connected headset. */
  @PluginMethod
  public void setSpeaker(PluginCall call) {
    final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
    try {
      AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
      am.setMode(AudioManager.MODE_IN_COMMUNICATION);
      am.setSpeakerphoneOn(on);
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }

  /** Blocks screenshots and screen recording while a private screen (Safe Deal chat) is open. */
  @PluginMethod
  public void secure(PluginCall call) {
    final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
    try {
      getActivity().runOnUiThread(() -> {
        if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
      });
      call.resolve();
    } catch (Exception e) {
      call.reject(e.getMessage());
    }
  }
}
