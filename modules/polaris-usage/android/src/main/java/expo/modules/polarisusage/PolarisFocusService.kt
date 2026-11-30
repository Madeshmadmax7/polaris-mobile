package expo.modules.polarisusage

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

class PolarisFocusService : Service() {

  companion object {
    const val ACTION_START = "expo.modules.polarisusage.ACTION_START_SHIELD"
    const val ACTION_STOP = "expo.modules.polarisusage.ACTION_STOP_SHIELD"
    const val ACTION_RESTART = "expo.modules.polarisusage.ACTION_RESTART_SHIELD"

    const val EXTRA_PACKAGES = "shield_packages"
    const val EXTRA_MODE = "shield_mode" // "allowlist" (strict focus) | "blocklist"
    const val EXTRA_DURATION_MINUTES = "duration_minutes"
    const val EXTRA_PRESET_LABEL = "preset_label"

    const val MODE_ALLOWLIST = "allowlist"
    const val MODE_BLOCKLIST = "blocklist"

    private const val CHANNEL_ID = "polaris_focus_shield"
    private const val NOTIFICATION_ID = 4108
    private const val COMPLETE_NOTIFICATION_ID = 4109
    private const val POLL_INTERVAL_MS = 450L
    private const val IDLE_POLL_INTERVAL_MS = 1500L

    @Volatile var isRunning: Boolean = false
    @Volatile var startTimeMs: Long = 0L
    @Volatile var endTimeMs: Long = 0L
    @Volatile var durationMinutes: Int = 25
    @Volatile var presetLabel: String = "25m"
    @Volatile var shieldMode: String = MODE_ALLOWLIST
    @Volatile var guardPackages: Set<String> = emptySet()
    @Volatile var blockedAttempts: Int = 0
  }

  private val handler = Handler(Looper.getMainLooper())
  private var windowManager: WindowManager? = null
  private var overlayView: View? = null
  private var overlayAppText: TextView? = null
  private var overlayTimerText: TextView? = null
  private var overlayAllowedHintText: TextView? = null
  private var currentOverlayPackage: String? = null
  private var lastKnownForegroundPkg: String? = null
  private var suppressedPkg: String? = null
  private var suppressUntilMs: Long = 0L

  private val monitorRunnable = object : Runnable {
    override fun run() {
      if (!isRunning) return

      val remainingMs = endTimeMs - System.currentTimeMillis()
      if (remainingMs <= 0L) {
        notifySessionComplete()
        PolarisUsageHelper.clearShieldState(this@PolarisFocusService)
        stopSelfCleanly()
        return
      }

      // If screen is off/locked, hide overlay temporarily and poll slowly to save battery
      val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
      if (pm != null && !pm.isInteractive) {
        hideOverlay()
        handler.postDelayed(this, IDLE_POLL_INTERVAL_MS)
        return
      }

      overlayTimerText?.text = formatCountdown(remainingMs)

      val recentPkg = PolarisUsageHelper.detectCurrentForegroundApp(this@PolarisFocusService, 120_000L)
      if (!recentPkg.isNullOrBlank()) {
        lastKnownForegroundPkg = recentPkg
      }

      val activePkg = lastKnownForegroundPkg
      val nowMs = System.currentTimeMillis()
      val isSuppressed = activePkg != null && activePkg == suppressedPkg && nowMs < suppressUntilMs
      if (activePkg != null && !isSuppressed && shouldBlockPackage(activePkg)) {
        if (PolarisUsageHelper.hasOverlayPermission(this@PolarisFocusService)) {
          showOverlay(activePkg, remainingMs)
        }
      } else {
        hideOverlay()
      }

      handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  private fun shouldBlockPackage(pkg: String): Boolean {
    if (PolarisUsageHelper.isAlwaysSafeSystemPackage(this, pkg)) {
      return false
    }
    return if (shieldMode == MODE_ALLOWLIST) {
      !guardPackages.contains(pkg)
    } else {
      guardPackages.contains(pkg)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      PolarisUsageHelper.clearShieldState(this)
      stopSelfCleanly()
      return START_NOT_STICKY
    }

    if (intent?.action == ACTION_START) {
      val pkgs = intent.getStringArrayListExtra(EXTRA_PACKAGES) ?: arrayListOf()
      val mode = intent.getStringExtra(EXTRA_MODE) ?: MODE_ALLOWLIST
      val durationMin = intent.getIntExtra(EXTRA_DURATION_MINUTES, 25).coerceAtLeast(1)
      val label = intent.getStringExtra(EXTRA_PRESET_LABEL) ?: "${durationMin}m"
      val now = System.currentTimeMillis()
      val end = now + (durationMin * 60_000L)

      guardPackages = pkgs.toSet()
      shieldMode = mode
      startTimeMs = now
      endTimeMs = end
      durationMinutes = durationMin
      presetLabel = label
      blockedAttempts = 0
      isRunning = true

      PolarisUsageHelper.saveShieldState(
        context = this,
        active = true,
        mode = mode,
        packages = guardPackages,
        startTimeMs = now,
        endTimeMs = end,
        durationMinutes = durationMin,
        presetLabel = label,
        blockedAttempts = 0
      )
    } else {
      // Restarted by Android OS (START_STICKY) or PolarisShieldRestartReceiver after task swipe
      val saved = PolarisUsageHelper.loadShieldState(this)
      if (!saved.active || saved.endTimeMs <= System.currentTimeMillis()) {
        PolarisUsageHelper.clearShieldState(this)
        stopSelfCleanly()
        return START_NOT_STICKY
      }
      guardPackages = saved.packages
      shieldMode = saved.mode
      startTimeMs = saved.startTimeMs
      endTimeMs = saved.endTimeMs
      durationMinutes = saved.durationMinutes
      presetLabel = saved.presetLabel
      blockedAttempts = saved.blockedAttempts
      isRunning = true
    }

    ensureNotificationChannel()
    val notification = buildNotification(presetLabel, shieldMode, guardPackages.size)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    handler.removeCallbacks(monitorRunnable)
    handler.post(monitorRunnable)

    return START_STICKY
  }

  /**
   * Called when user swipes Polaris away from Recent Apps.
   * Schedules an immediate AlarmManager resurrection if Focus Mode timer hasn't finished yet.
   */
  override fun onTaskRemoved(rootIntent: Intent?) {
    val saved = PolarisUsageHelper.loadShieldState(this)
    if (saved.active && saved.endTimeMs > System.currentTimeMillis()) {
      scheduleRestartAlarm()
    }
    super.onTaskRemoved(rootIntent)
  }

  private fun scheduleRestartAlarm() {
    try {
      val alarmManager = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val restartIntent = Intent(this, PolarisShieldRestartReceiver::class.java).apply {
        action = ACTION_RESTART
      }
      val pendingIntent = PendingIntent.getBroadcast(
        this,
        4108,
        restartIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val triggerAt = SystemClock.elapsedRealtime() + 350L
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        alarmManager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
      } else {
        alarmManager.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
      }
    } catch (_: Exception) {
    }
  }

  override fun onDestroy() {
    val shouldRestart = PolarisUsageHelper.loadShieldState(this).let {
      it.active && it.endTimeMs > System.currentTimeMillis()
    }
    isRunning = false
    handler.removeCallbacks(monitorRunnable)
    hideOverlay()
    if (shouldRestart) {
      scheduleRestartAlarm()
    }
    super.onDestroy()
  }

  private fun stopSelfCleanly() {
    isRunning = false
    handler.removeCallbacks(monitorRunnable)
    hideOverlay()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Polaris Focus Shield",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Keeps strict app protection running until your Focus timer ends"
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(label: String, mode: String, pkgCount: Int): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntent = if (launchIntent != null) {
      PendingIntent.getActivity(
        this,
        0,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    val summary = if (mode == MODE_ALLOWLIST) {
      "Strict mode active: $pkgCount essential app(s) allowed"
    } else {
      "Guarding $pkgCount distracting app(s)"
    }

    builder
      .setContentTitle("Polaris Focus Mode ($label)")
      .setContentText(summary)
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setOngoing(true)

    if (pendingIntent != null) {
      builder.setContentIntent(pendingIntent)
    }

    return builder.build()
  }

  private fun notifySessionComplete() {
    try {
      ensureNotificationChannel()
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
      val pendingIntent = if (launchIntent != null) {
        PendingIntent.getActivity(
          this,
          1,
          launchIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      } else null

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(this, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(this)
      }
      builder
        .setContentTitle("Focus Session Complete")
        .setContentText("Timer ended. All phone apps are now unlocked.")
        .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
        .setAutoCancel(true)
      if (pendingIntent != null) {
        builder.setContentIntent(pendingIntent)
      }
      manager.notify(COMPLETE_NOTIFICATION_ID, builder.build())
    } catch (_: Exception) {
    }
  }

  private fun formatCountdown(remainingMs: Long): String {
    val totalSecs = (remainingMs / 1000L).coerceAtLeast(0L)
    val mins = totalSecs / 60L
    val secs = totalSecs % 60L
    return String.format("%02d:%02d remaining", mins, secs)
  }

  private fun buildAllowedHint(): String {
    if (shieldMode != MODE_ALLOWLIST || guardPackages.isEmpty()) return ""
    val names = guardPackages.take(4).map {
      PolarisUsageHelper.getAppDisplayName(packageManager, it)
    }
    val suffix = if (guardPackages.size > 4) " +${guardPackages.size - 4} more" else ""
    return "Allowed: ${names.joinToString(", ")}$suffix"
  }

  private fun sendToHome() {
    suppressedPkg = currentOverlayPackage ?: lastKnownForegroundPkg
    suppressUntilMs = System.currentTimeMillis() + 1200L
    lastKnownForegroundPkg = null
    hideOverlay()
    val home = Intent(Intent.ACTION_MAIN).apply {
      addCategory(Intent.CATEGORY_HOME)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    startActivity(home)
  }

  private fun showOverlay(blockedPkg: String, remainingMs: Long) {
    val appName = PolarisUsageHelper.getAppDisplayName(packageManager, blockedPkg)

    if (overlayView != null) {
      if (currentOverlayPackage != blockedPkg) {
        blockedAttempts += 1
        PolarisUsageHelper.updateBlockedAttempts(this, blockedAttempts)
        currentOverlayPackage = blockedPkg
      }
      overlayAppText?.text = "$appName is locked until your Focus timer ends."
      overlayTimerText?.text = formatCountdown(remainingMs)
      return
    }

    blockedAttempts += 1
    PolarisUsageHelper.updateBlockedAttempts(this, blockedAttempts)
    currentOverlayPackage = blockedPkg

    val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    windowManager = wm

    val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.MATCH_PARENT,
      layoutType,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.CENTER
    }

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FA000000"))
      val pad = dp(24)
      setPadding(pad, pad, pad, pad)
      isFocusableInTouchMode = true
      setOnKeyListener { _, keyCode, event ->
        if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
          sendToHome()
          true
        } else {
          false
        }
      }
    }

    val cardBg = GradientDrawable().apply {
      setColor(Color.parseColor("#111114"))
      setStroke(dp(1), Color.parseColor("#27272A"))
      cornerRadius = dp(24).toFloat()
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = cardBg
      val pad = dp(26)
      setPadding(pad, pad, pad, pad)
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      )
    }

    val badgeBg = GradientDrawable().apply {
      setColor(Color.parseColor("#1822C55E"))
      setStroke(dp(1), Color.parseColor("#4022C55E"))
      cornerRadius = dp(50).toFloat()
    }
    val badge = TextView(this).apply {
      text = "POLARIS · STRICT FOCUS"
      textSize = 10f
      setTextColor(Color.parseColor("#34D399"))
      letterSpacing = 0.14f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = badgeBg
      setPadding(dp(14), dp(6), dp(14), dp(6))
    }

    val title = TextView(this).apply {
      text = "App Restricted"
      textSize = 24f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(18), 0, dp(8))
    }

    val msg = TextView(this).apply {
      text = "$appName is locked until your Focus timer ends."
      textSize = 14f
      setTextColor(Color.parseColor("#A1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(16))
    }
    overlayAppText = msg

    val timerBoxBg = GradientDrawable().apply {
      setColor(Color.parseColor("#0A0A0C"))
      setStroke(dp(1), Color.parseColor("#222226"))
      cornerRadius = dp(12).toFloat()
    }
    val timer = TextView(this).apply {
      text = formatCountdown(remainingMs)
      textSize = 18f
      setTextColor(Color.WHITE)
      typeface = Typeface.MONOSPACE
      gravity = Gravity.CENTER
      background = timerBoxBg
      setPadding(dp(18), dp(10), dp(18), dp(10))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply {
        bottomMargin = dp(14)
      }
    }
    overlayTimerText = timer

    val hintText = TextView(this).apply {
      text = buildAllowedHint()
      textSize = 11f
      setTextColor(Color.parseColor("#71717A"))
      gravity = Gravity.CENTER
      setPadding(dp(8), 0, dp(8), dp(22))
      visibility = if (text.isNotBlank()) View.VISIBLE else View.GONE
    }
    overlayAllowedHintText = hintText

    val primaryBg = GradientDrawable().apply {
      setColor(Color.WHITE)
      cornerRadius = dp(12).toFloat()
    }
    val returnBtn = TextView(this).apply {
      text = "RETURN TO POLARIS"
      textSize = 12f
      setTextColor(Color.BLACK)
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = 0.1f
      gravity = Gravity.CENTER
      background = primaryBg
      setPadding(dp(20), dp(14), dp(20), dp(14))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      )
      setOnClickListener {
        suppressedPkg = currentOverlayPackage ?: lastKnownForegroundPkg
        suppressUntilMs = System.currentTimeMillis() + 1200L
        lastKnownForegroundPkg = null
        hideOverlay()
        packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
          launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
          startActivity(launch)
        }
      }
    }

    val secondaryBg = GradientDrawable().apply {
      setColor(Color.parseColor("#18181B"))
      setStroke(dp(1), Color.parseColor("#27272A"))
      cornerRadius = dp(12).toFloat()
    }
    val homeBtn = TextView(this).apply {
      text = "GO HOME"
      textSize = 11f
      setTextColor(Color.parseColor("#A1A1AA"))
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = 0.1f
      gravity = Gravity.CENTER
      background = secondaryBg
      setPadding(dp(20), dp(12), dp(20), dp(12))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply {
        topMargin = dp(10)
      }
      setOnClickListener {
        sendToHome()
      }
    }

    card.addView(badge)
    card.addView(title)
    card.addView(msg)
    card.addView(timer)
    card.addView(hintText)
    card.addView(returnBtn)
    card.addView(homeBtn)
    root.addView(card)

    try {
      wm.addView(root, params)
      root.requestFocus()
      overlayView = root
    } catch (_: Exception) {
      overlayView = null
    }
  }

  private fun hideOverlay() {
    val view = overlayView ?: return
    try {
      windowManager?.removeViewImmediate(view)
    } catch (_: Exception) {
    } finally {
      overlayView = null
      overlayAppText = null
      overlayTimerText = null
      overlayAllowedHintText = null
      currentOverlayPackage = null
    }
  }

  private fun dp(value: Int): Int {
    return (value * resources.displayMetrics.density).toInt()
  }
}
