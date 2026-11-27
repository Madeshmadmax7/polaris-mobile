package expo.modules.polarisusage

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings

internal object PolarisUsageHelper {
  private val IGNORED_PACKAGES = setOf(
    "android",
    "com.android.systemui",
    "com.android.settings",
    "com.android.launcher",
    "com.android.launcher3",
    "com.google.android.apps.nexuslauncher",
    "com.sec.android.app.launcher",
    "com.miui.home",
    "com.mi.android.globallauncher",
    "com.oppo.launcher",
    "com.coloros.launcher",
    "com.oneplus.launcher",
    "com.vivo.launcher",
    "com.realme.launcher",
    "com.huawei.android.launcher",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.google.android.packageinstaller"
  )

  fun hasUsagePermission(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  fun hasOverlayPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      Settings.canDrawOverlays(context)
    } else {
      true
    }
  }

  fun isIgnoredPackage(context: Context, packageName: String): Boolean {
    if (packageName.isBlank()) return true
    if (packageName == context.packageName) return true
    if (IGNORED_PACKAGES.contains(packageName)) return true
    if (packageName.contains("inputmethod") || packageName.contains("keyboard")) return true
    return false
  }

  fun getAppDisplayName(pm: PackageManager, packageName: String): String {
    return try {
      @Suppress("DEPRECATION")
      val appInfo = pm.getApplicationInfo(packageName, 0)
      pm.getApplicationLabel(appInfo).toString()
    } catch (_: Exception) {
      packageName.substringAfterLast('.').replaceFirstChar { it.uppercase() }
    }
  }

  fun getAndroidCategory(pm: PackageManager, packageName: String): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return "other"
    return try {
      @Suppress("DEPRECATION")
      val info = pm.getApplicationInfo(packageName, 0)
      @Suppress("DEPRECATION")
      val isLegacyGame = (info.flags and ApplicationInfo.FLAG_IS_GAME) != 0
      if (isLegacyGame) return "game"
      when (info.category) {
        ApplicationInfo.CATEGORY_GAME -> "game"
        ApplicationInfo.CATEGORY_SOCIAL -> "social"
        ApplicationInfo.CATEGORY_VIDEO -> "video"
        ApplicationInfo.CATEGORY_AUDIO -> "audio"
        ApplicationInfo.CATEGORY_IMAGE -> "image"
        ApplicationInfo.CATEGORY_NEWS -> "news"
        ApplicationInfo.CATEGORY_MAPS -> "maps"
        ApplicationInfo.CATEGORY_PRODUCTIVITY -> "productivity"
        else -> "other"
      }
    } catch (_: Exception) {
      "other"
    }
  }

  fun getInstalledLaunchableApps(context: Context): List<Map<String, Any>> {
    val pm = context.packageManager
    val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
      addCategory(Intent.CATEGORY_LAUNCHER)
    }

    @Suppress("DEPRECATION")
    val resolveInfos = pm.queryIntentActivities(mainIntent, 0)
    val seen = HashSet<String>()
    val result = ArrayList<Map<String, Any>>()

    for (ri in resolveInfos) {
      val pkg = ri.activityInfo?.packageName ?: continue
      if (!seen.add(pkg)) continue
      if (isIgnoredPackage(context, pkg)) continue

      val label = ri.loadLabel(pm)?.toString() ?: getAppDisplayName(pm, pkg)
      val androidCat = getAndroidCategory(pm, pkg)

      result.add(
        mapOf(
          "packageName" to pkg,
          "appName" to label,
          "androidCategory" to androidCat
        )
      )
    }

    return result.sortedBy { (it["appName"] as String).lowercase() }
  }

  private fun isForegroundEvent(type: Int): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      type == UsageEvents.Event.ACTIVITY_RESUMED
    } else {
      @Suppress("DEPRECATION")
      type == UsageEvents.Event.MOVE_TO_FOREGROUND
    }
  }

  private fun isBackgroundEvent(type: Int): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      type == UsageEvents.Event.ACTIVITY_PAUSED
    } else {
      @Suppress("DEPRECATION")
      type == UsageEvents.Event.MOVE_TO_BACKGROUND
    }
  }

  fun queryUsageSummary(
    context: Context,
    startTimeMs: Long,
    endTimeMs: Long
  ): List<Map<String, Any>> {
    if (!hasUsagePermission(context)) return emptyList()
    if (endTimeMs <= startTimeMs) return emptyList()

    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val pm = context.packageManager
    val events = usm.queryEvents(startTimeMs, endTimeMs) ?: return emptyList()
    val event = UsageEvents.Event()

    val durationsMs = HashMap<String, Long>()
    val launchCounts = HashMap<String, Int>()
    var activePkg: String? = null
    var activeStartMs = 0L

    fun closeActive(atMs: Long) {
      val pkg = activePkg ?: return
      val delta = (atMs - activeStartMs).coerceAtLeast(0L)
      if (delta > 0L && !isIgnoredPackage(context, pkg)) {
        durationsMs[pkg] = (durationsMs[pkg] ?: 0L) + delta
      }
      activePkg = null
      activeStartMs = 0L
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      val ts = event.timeStamp

      if (isForegroundEvent(event.eventType)) {
        if (activePkg != null && activePkg != pkg) {
          closeActive(ts)
        }
        if (activePkg != pkg) {
          activePkg = pkg
          activeStartMs = ts
          if (!isIgnoredPackage(context, pkg)) {
            launchCounts[pkg] = (launchCounts[pkg] ?: 0) + 1
          }
        }
      } else if (isBackgroundEvent(event.eventType)) {
        if (activePkg == pkg) {
          closeActive(ts)
        }
      }
    }

    // Clamp any app still in foreground at end of query window
    if (activePkg != null && endTimeMs > activeStartMs) {
      closeActive(minOf(endTimeMs, System.currentTimeMillis()))
    }

    val list = ArrayList<Map<String, Any>>()
    for ((pkg, totalMs) in durationsMs) {
      val seconds = (totalMs / 1000L).toInt()
      if (seconds < 2) continue
      list.add(
        mapOf(
          "packageName" to pkg,
          "appName" to getAppDisplayName(pm, pkg),
          "androidCategory" to getAndroidCategory(pm, pkg),
          "totalSeconds" to seconds,
          "launchCount" to (launchCounts[pkg] ?: 1)
        )
      )
    }

    return list.sortedByDescending { it["totalSeconds"] as Int }
  }

  fun detectCurrentForegroundApp(context: Context, lookbackMs: Long = 10_000L): String? {
    if (!hasUsagePermission(context)) return null
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val now = System.currentTimeMillis()
    val events = usm.queryEvents(now - lookbackMs, now) ?: return null
    val event = UsageEvents.Event()
    var latestPkg: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (isForegroundEvent(event.eventType)) {
        latestPkg = event.packageName
      }
    }
    return latestPkg
  }
}
