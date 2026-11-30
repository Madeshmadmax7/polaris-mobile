package expo.modules.polarisusage

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class PolarisShieldRestartReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val saved = PolarisUsageHelper.loadShieldState(context)
    if (!saved.active || saved.endTimeMs <= System.currentTimeMillis()) {
      PolarisUsageHelper.clearShieldState(context)
      return
    }

    val serviceIntent = Intent(context, PolarisFocusService::class.java).apply {
      action = PolarisFocusService.ACTION_RESTART
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(serviceIntent)
      } else {
        context.startService(serviceIntent)
      }
    } catch (_: Exception) {
    }
  }
}
