package expo.modules.polarisusage

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PolarisUsageModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("PolarisUsage")

    AsyncFunction("hasUsagePermission") {
      PolarisUsageHelper.hasUsagePermission(context)
    }

    AsyncFunction("requestUsagePermission") {
      try {
        val targeted = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
          data = Uri.parse("package:${context.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(targeted)
      } catch (_: Exception) {
        val fallback = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(fallback)
      }
      true
    }

    AsyncFunction("hasOverlayPermission") {
      PolarisUsageHelper.hasOverlayPermission(context)
    }

    AsyncFunction("requestOverlayPermission") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${context.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
      true
    }

    AsyncFunction("getInstalledApps") {
      PolarisUsageHelper.getInstalledLaunchableApps(context)
    }

    AsyncFunction("getUsageEventsSummary") { startTimeMs: Double, endTimeMs: Double ->
      PolarisUsageHelper.queryUsageSummary(
        context,
        startTimeMs.toLong(),
        endTimeMs.toLong()
      )
    }

    AsyncFunction("getForegroundApp") {
      val pkg = PolarisUsageHelper.detectCurrentForegroundApp(context) ?: return@AsyncFunction null
      val pm = context.packageManager
      mapOf(
        "packageName" to pkg,
        "appName" to PolarisUsageHelper.getAppDisplayName(pm, pkg),
        "androidCategory" to PolarisUsageHelper.getAndroidCategory(pm, pkg)
      )
    }

    AsyncFunction("startFocusShield") { blockedPackages: List<String>, durationMinutes: Int, presetLabel: String ->
      val intent = Intent(context, PolarisFocusService::class.java).apply {
        action = PolarisFocusService.ACTION_START
        putStringArrayListExtra(PolarisFocusService.EXTRA_BLOCKED_PACKAGES, ArrayList(blockedPackages))
        putExtra(PolarisFocusService.EXTRA_DURATION_MINUTES, durationMinutes)
        putExtra(PolarisFocusService.EXTRA_PRESET_LABEL, presetLabel)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      true
    }

    AsyncFunction("stopFocusShield") {
      val intent = Intent(context, PolarisFocusService::class.java).apply {
        action = PolarisFocusService.ACTION_STOP
      }
      context.startService(intent)
      true
    }

    AsyncFunction("getFocusShieldStatus") {
      val remaining = if (PolarisFocusService.isRunning) {
        ((PolarisFocusService.endTimeMs - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L).toInt()
      } else 0
      mapOf(
        "active" to PolarisFocusService.isRunning,
        "remainingSeconds" to remaining,
        "blockedCount" to PolarisFocusService.blockedPackages.size,
        "blockedPackages" to PolarisFocusService.blockedPackages.toList(),
        "blockedAttempts" to PolarisFocusService.blockedAttempts
      )
    }
  }
}
