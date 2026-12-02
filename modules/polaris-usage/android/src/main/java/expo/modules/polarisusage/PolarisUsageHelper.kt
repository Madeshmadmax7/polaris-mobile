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
import android.telecom.TelecomManager
import android.view.inputmethod.InputMethodManager
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

internal object PolarisUsageHelper {
  private const val PREFS_NAME = "polaris_focus_shield_prefs"
  private const val KEY_ACTIVE = "shield_active"
  private const val KEY_MODE = "shield_mode"
  private const val KEY_PACKAGES = "shield_packages"
  private const val KEY_START_MS = "shield_start_ms"
  private const val KEY_END_MS = "shield_end_ms"
  private const val KEY_DURATION_MIN = "shield_duration_min"
  private const val KEY_PRESET_LABEL = "shield_preset_label"
  private const val KEY_ATTEMPTS = "shield_attempts"

  private val STATS_IGNORED_PACKAGES = setOf(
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
    "com.android.packageinstaller",
    "com.google.android.packageinstaller"
  )

  private val ALWAYS_SAFE_SYSTEM_PACKAGES = setOf(
    "android",
    "com.android.systemui",
    "com.android.incallui",
    "com.google.android.dialer",
    "com.samsung.android.incallui",
    "com.samsung.android.dialer",
    "com.android.dialer",
    "com.android.phone",
    "com.android.server.telecom",
    "com.miui.phone",
    "com.oplus.dialer",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.android.packageinstaller",
    "com.google.android.packageinstaller",
    "com.android.systemui.recents"
  )

  // ── Persistent Shield State (survives task swipe & process restart) ──

  data class ShieldState(
    val active: Boolean,
    val mode: String,
    val packages: Set<String>,
    val startTimeMs: Long,
    val endTimeMs: Long,
    val durationMinutes: Int,
    val presetLabel: String,
    val blockedAttempts: Int
  )

  fun saveShieldState(
    context: Context,
    active: Boolean,
    mode: String,
    packages: Set<String>,
    startTimeMs: Long,
    endTimeMs: Long,
    durationMinutes: Int,
    presetLabel: String,
    blockedAttempts: Int
  ) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit()
      .putBoolean(KEY_ACTIVE, active)
      .putString(KEY_MODE, mode)
      .putStringSet(KEY_PACKAGES, HashSet(packages))
      .putLong(KEY_START_MS, startTimeMs)
      .putLong(KEY_END_MS, endTimeMs)
      .putInt(KEY_DURATION_MIN, durationMinutes)
      .putString(KEY_PRESET_LABEL, presetLabel)
      .putInt(KEY_ATTEMPTS, blockedAttempts)
      .commit()
  }

  fun updateBlockedAttempts(context: Context, attempts: Int) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putInt(KEY_ATTEMPTS, attempts).apply()
  }

  fun clearShieldState(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit()
      .putBoolean(KEY_ACTIVE, false)
      .putLong(KEY_END_MS, 0L)
      .commit()
  }

  fun loadShieldState(context: Context): ShieldState {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val active = prefs.getBoolean(KEY_ACTIVE, false)
    val mode = prefs.getString(KEY_MODE, "allowlist") ?: "allowlist"
    val packages = prefs.getStringSet(KEY_PACKAGES, emptySet())?.toSet() ?: emptySet()
    val startMs = prefs.getLong(KEY_START_MS, 0L)
    val endMs = prefs.getLong(KEY_END_MS, 0L)
    val durationMin = prefs.getInt(KEY_DURATION_MIN, 25)
    val presetLabel = prefs.getString(KEY_PRESET_LABEL, "${durationMin}m") ?: "${durationMin}m"
    val attempts = prefs.getInt(KEY_ATTEMPTS, 0)
    return ShieldState(
      active = active,
      mode = mode,
      packages = packages,
      startTimeMs = startMs,
      endTimeMs = endMs,
      durationMinutes = durationMin,
      presetLabel = presetLabel,
      blockedAttempts = attempts
    )
  }

  // ── Permissions ──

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

  // ── Package Classification & Safety Checks ──

  private fun getHomeLauncherPackages(context: Context): Set<String> {
    return try {
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      @Suppress("DEPRECATION")
      val list = context.packageManager.queryIntentActivities(intent, 0)
      list.mapNotNull { it.activityInfo?.packageName }.toSet()
    } catch (_: Exception) {
      emptySet()
    }
  }

  private fun getEnabledInputMethodPackages(context: Context): Set<String> {
    return try {
      val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
      imm?.enabledInputMethodList?.mapNotNull { it.packageName }?.toSet() ?: emptySet()
    } catch (_: Exception) {
      emptySet()
    }
  }

  private fun getDefaultDialerPackage(context: Context): String? {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val tm = context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
        tm?.defaultDialerPackage
      } else {
        null
      }
    } catch (_: Exception) {
      null
    }
  }

  fun isInputMethodPackage(context: Context, packageName: String): Boolean {
    if (packageName.contains("inputmethod") || packageName.contains("keyboard")) return true
    return getEnabledInputMethodPackages(context).contains(packageName)
  }

  /**
   * Packages that must NEVER be blocked by Focus Shield so the phone remains navigable
   * (Polaris itself, system launcher, phone calls, keyboard, and SystemUI).
   * Note: com.android.settings is intentionally NOT here so users cannot bypass Focus Mode.
   */
  fun isAlwaysSafeSystemPackage(context: Context, packageName: String): Boolean {
    if (packageName.isBlank()) return true
    if (packageName == context.packageName) return true
    if (ALWAYS_SAFE_SYSTEM_PACKAGES.contains(packageName)) return true
    if (isInputMethodPackage(context, packageName)) return true
    if (getHomeLauncherPackages(context).contains(packageName)) return true
    if (getDefaultDialerPackage(context) == packageName) return true
    return false
  }

  fun isIgnoredForUsageStats(context: Context, packageName: String): Boolean {
    if (packageName.isBlank()) return true
    if (packageName == context.packageName) return true
    if (STATS_IGNORED_PACKAGES.contains(packageName)) return true
    if (isInputMethodPackage(context, packageName)) return true
    if (getHomeLauncherPackages(context).contains(packageName)) return true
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
    val launchers = getHomeLauncherPackages(context)
    val seen = HashSet<String>()
    val result = ArrayList<Map<String, Any>>()

    for (ri in resolveInfos) {
      val pkg = ri.activityInfo?.packageName ?: continue
      if (!seen.add(pkg)) continue
      if (pkg == context.packageName || launchers.contains(pkg)) continue
      if (isInputMethodPackage(context, pkg)) continue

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
      if (delta > 0L && !isIgnoredForUsageStats(context, pkg)) {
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
          if (!isIgnoredForUsageStats(context, pkg)) {
            launchCounts[pkg] = (launchCounts[pkg] ?: 0) + 1
          }
        }
      } else if (isBackgroundEvent(event.eventType)) {
        if (activePkg == pkg) {
          closeActive(ts)
        }
      }
    }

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

  fun detectCurrentForegroundApp(context: Context, lookbackMs: Long = 120_000L): String? {
    if (!hasUsagePermission(context)) return null
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val now = System.currentTimeMillis()
    val events = usm.queryEvents(now - lookbackMs, now) ?: return null
    val event = UsageEvents.Event()
    var latestPkg: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      if (isForegroundEvent(event.eventType)) {
        // Ignore transient IME/keyboard windows so typing inside WhatsApp/Teams doesn't flip detection
        if (!isInputMethodPackage(context, pkg)) {
          latestPkg = pkg
        }
      }
    }
    return latestPkg
  }

  /**
   * Scans USB/emulator loopback and active local Wi-Fi / Hotspot /24 subnets
   * for a reachable LifeOS FastAPI backend on [port], returning its /api URL.
   */
  fun discoverBackendServer(port: Int = 8000): String? {
    // 1. Fast path: USB adb reverse (127.0.0.1) & Android Emulator host (10.0.2.2)
    for (directHost in listOf("127.0.0.1", "10.0.2.2")) {
      if (isLifeOsBackendAt(directHost, port, connectTimeoutMs = 150)) {
        return "http://$directHost:$port/api"
      }
    }

    // 2. Collect local LAN / Hotspot IPv4 /24 prefixes (skip cellular & VPN interfaces)
    val prefixes = collectLanSubnetPrefixes()
    if (prefixes.isEmpty()) return null

    val candidateIps = ArrayList<String>()
    val seen = HashSet<String>()
    for ((prefix, selfIp) in prefixes) {
      for (lastOctet in 1..254) {
        val ip = "$prefix$lastOctet"
        if (ip != selfIp && seen.add(ip)) {
          candidateIps.add(ip)
        }
      }
    }
    if (candidateIps.isEmpty()) return null

    val foundUrl = AtomicReference<String?>(null)
    val pool = Executors.newFixedThreadPool(48)
    val latch = CountDownLatch(candidateIps.size)
    try {
      for (ip in candidateIps) {
        pool.execute {
          try {
            if (foundUrl.get() == null && isLifeOsBackendAt(ip, port, connectTimeoutMs = 200)) {
              foundUrl.compareAndSet(null, "http://$ip:$port/api")
            }
          } finally {
            latch.countDown()
          }
        }
      }
      latch.await(4500, TimeUnit.MILLISECONDS)
    } catch (_: Exception) {
    } finally {
      pool.shutdownNow()
    }
    return foundUrl.get()
  }

  private fun collectLanSubnetPrefixes(): List<Pair<String, String>> {
    val result = ArrayList<Pair<String, String>>()
    val prioritized = ArrayList<Pair<String, String>>()
    val others = ArrayList<Pair<String, String>>()
    val ignoredPrefixes = listOf("rmnet", "ccmni", "pdp", "tun", "ppp", "dummy", "lo")
    val preferredPrefixes = listOf("wlan", "ap", "swlan", "softap", "rndis", "eth", "en")

    try {
      val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
      while (interfaces.hasMoreElements()) {
        val nif = interfaces.nextElement()
        val name = (nif.name ?: "").lowercase()
        if (!nif.isUp || nif.isLoopback) continue
        if (ignoredPrefixes.any { name.startsWith(it) }) continue

        val addrs = nif.inetAddresses
        while (addrs.hasMoreElements()) {
          val addr = addrs.nextElement()
          if (addr !is Inet4Address || addr.isLoopbackAddress || addr.isLinkLocalAddress) continue
          val ip = addr.hostAddress ?: continue
          val parts = ip.split(".")
          if (parts.size != 4) continue
          val prefix = "${parts[0]}.${parts[1]}.${parts[2]}."
          val entry = prefix to ip
          if (preferredPrefixes.any { name.startsWith(it) }) {
            prioritized.add(entry)
          } else {
            others.add(entry)
          }
        }
      }
    } catch (_: Exception) {
    }

    result.addAll(prioritized)
    result.addAll(others)
    return result.distinctBy { it.first }.take(2)
  }

  private fun isLifeOsBackendAt(host: String, port: Int, connectTimeoutMs: Int): Boolean {
    try {
      Socket().use { socket ->
        socket.connect(InetSocketAddress(host, port), connectTimeoutMs)
      }
    } catch (_: Exception) {
      return false
    }

    var conn: HttpURLConnection? = null
    return try {
      conn = (URL("http://$host:$port/health").openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 800
        readTimeout = 800
      }
      if (conn.responseCode != 200) return false
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      body.contains("healthy") || body.contains("LifeOS")
    } catch (_: Exception) {
      false
    } finally {
      conn?.disconnect()
    }
  }
}
