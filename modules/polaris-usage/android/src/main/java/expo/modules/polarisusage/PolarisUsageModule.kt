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

    AsyncFunction("discoverBackendServer") { port: Int? ->
      PolarisUsageHelper.discoverBackendServer(port ?: 8000)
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

    AsyncFunction("startFocusShield") { packages: List<String>, durationMinutes: Int, presetLabel: String, mode: String? ->
      val resolvedMode = if (mode == PolarisFocusService.MODE_BLOCKLIST) {
        PolarisFocusService.MODE_BLOCKLIST
      } else {
        PolarisFocusService.MODE_ALLOWLIST
      }
      val intent = Intent(context, PolarisFocusService::class.java).apply {
        action = PolarisFocusService.ACTION_START
        putStringArrayListExtra(PolarisFocusService.EXTRA_PACKAGES, ArrayList(packages))
        putExtra(PolarisFocusService.EXTRA_MODE, resolvedMode)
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
      PolarisUsageHelper.clearShieldState(context)
      val intent = Intent(context, PolarisFocusService::class.java).apply {
        action = PolarisFocusService.ACTION_STOP
      }
      context.startService(intent)
      true
    }

    AsyncFunction("getFocusShieldStatus") {
      val saved = PolarisUsageHelper.loadShieldState(context)
      val now = System.currentTimeMillis()
      val endMs = if (PolarisFocusService.isRunning) PolarisFocusService.endTimeMs else saved.endTimeMs
      val startMs = if (PolarisFocusService.isRunning) PolarisFocusService.startTimeMs else saved.startTimeMs
      val isActive = (PolarisFocusService.isRunning || saved.active) && endMs > now
      val remaining = if (isActive) ((endMs - now) / 1000L).coerceAtLeast(0L).toInt() else 0
      val durMin = if (PolarisFocusService.isRunning) PolarisFocusService.durationMinutes else saved.durationMinutes
      val label = if (PolarisFocusService.isRunning) PolarisFocusService.presetLabel else saved.presetLabel
      val mode = if (PolarisFocusService.isRunning) PolarisFocusService.shieldMode else saved.mode
      val pkgs = if (PolarisFocusService.isRunning) PolarisFocusService.guardPackages.toList() else saved.packages.toList()
      val attempts = if (PolarisFocusService.isRunning) PolarisFocusService.blockedAttempts else saved.blockedAttempts

      mapOf(
        "active" to isActive,
        "remainingSeconds" to remaining,
        "totalSeconds" to (durMin * 60),
        "startTimeMs" to startMs.toDouble(),
        "endTimeMs" to endMs.toDouble(),
        "presetLabel" to label,
        "mode" to mode,
        "allowedPackages" to (if (mode == PolarisFocusService.MODE_ALLOWLIST) pkgs else emptyList()),
        "blockedPackages" to (if (mode == PolarisFocusService.MODE_BLOCKLIST) pkgs else emptyList()),
        "blockedCount" to pkgs.size,
        "blockedAttempts" to attempts
      )
    }
  }
}
