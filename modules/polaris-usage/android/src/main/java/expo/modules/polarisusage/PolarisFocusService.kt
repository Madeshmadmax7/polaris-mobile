package expo.modules.polarisusage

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
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

class PolarisFocusService : Service() {

  companion object {
    const val ACTION_START = "expo.modules.polarisusage.ACTION_START_SHIELD"
    const val ACTION_STOP = "expo.modules.polarisusage.ACTION_STOP_SHIELD"
    const val EXTRA_BLOCKED_PACKAGES = "blocked_packages"
    const val EXTRA_DURATION_MINUTES = "duration_minutes"
    const val EXTRA_PRESET_LABEL = "preset_label"
    private const val CHANNEL_ID = "polaris_focus_shield"
    private const val NOTIFICATION_ID = 4108
    private const val POLL_INTERVAL_MS = 1000L

    @Volatile var isRunning: Boolean = false
    @Volatile var endTimeMs: Long = 0L
    @Volatile var blockedPackages: Set<String> = emptySet()
    @Volatile var blockedAttempts: Int = 0
  }

  private val handler = Handler(Looper.getMainLooper())
  private var windowManager: WindowManager? = null
  private var overlayView: View? = null
  private var overlayAppText: TextView? = null
  private var overlayTimerText: TextView? = null
  private var currentOverlayPackage: String? = null
  private var lastKnownForegroundPkg: String? = null

  private val monitorRunnable = object : Runnable {
    override fun run() {
      if (!isRunning) return

      val remainingMs = endTimeMs - System.currentTimeMillis()
      if (remainingMs <= 0L) {
        stopSelfCleanly()
        return
      }

      // Refresh countdown if shield overlay is currently visible
      overlayTimerText?.text = formatCountdown(remainingMs)

      val recentPkg = PolarisUsageHelper.detectCurrentForegroundApp(this@PolarisFocusService, 4000L)
      if (!recentPkg.isNullOrBlank()) {
        lastKnownForegroundPkg = recentPkg
      }

      val activePkg = lastKnownForegroundPkg
      if (activePkg != null && activePkg != packageName && blockedPackages.contains(activePkg)) {
        if (PolarisUsageHelper.hasOverlayPermission(this@PolarisFocusService)) {
          showOverlay(activePkg, remainingMs)
        }
      } else {
        hideOverlay()
      }

      handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopSelfCleanly()
      return START_NOT_STICKY
    }

    val pkgs = intent?.getStringArrayListExtra(EXTRA_BLOCKED_PACKAGES) ?: arrayListOf()
    val durationMin = intent?.getIntExtra(EXTRA_DURATION_MINUTES, 25) ?: 25
    val presetLabel = intent?.getStringExtra(EXTRA_PRESET_LABEL) ?: "${durationMin}m"

    blockedPackages = pkgs.toSet()
    endTimeMs = System.currentTimeMillis() + (durationMin * 60_000L)
    blockedAttempts = 0
    isRunning = true

    ensureNotificationChannel()
    val notification = buildNotification(presetLabel, blockedPackages.size)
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

  override fun onDestroy() {
    isRunning = false
    handler.removeCallbacks(monitorRunnable)
    hideOverlay()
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
        description = "Keeps distracting mobile apps blocked during active Focus sessions"
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(presetLabel: String, blockedCount: Int): Notification {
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

    builder
      .setContentTitle("Polaris Focus Shield Active ($presetLabel)")
      .setContentText("Guarding $blockedCount distracting app(s)")
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setOngoing(true)

    if (pendingIntent != null) {
      builder.setContentIntent(pendingIntent)
    }

    return builder.build()
  }

  private fun formatCountdown(remainingMs: Long): String {
    val totalSecs = (remainingMs / 1000L).coerceAtLeast(0L)
    val mins = totalSecs / 60L
    val secs = totalSecs % 60L
    return String.format("%02d:%02d remaining", mins, secs)
  }

  private fun showOverlay(blockedPkg: String, remainingMs: Long) {
    val appName = PolarisUsageHelper.getAppDisplayName(packageManager, blockedPkg)

    if (overlayView != null) {
      if (currentOverlayPackage != blockedPkg) {
        blockedAttempts += 1
        currentOverlayPackage = blockedPkg
      }
      overlayAppText?.text = "$appName is blocked while Focus Mode is active."
      overlayTimerText?.text = formatCountdown(remainingMs)
      return
    }

    blockedAttempts += 1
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
      setBackgroundColor(Color.parseColor("#F5000000"))
      val pad = dp(28)
      setPadding(pad, pad, pad, pad)
    }

    val cardBg = GradientDrawable().apply {
      setColor(Color.parseColor("#0D0D10"))
      setStroke(dp(1), Color.parseColor("#27272A"))
      cornerRadius = dp(24).toFloat()
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = cardBg
      val pad = dp(28)
      setPadding(pad, pad, pad, pad)
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      )
    }

    val badge = TextView(this).apply {
      text = "POLARIS // FOCUS SHIELD"
      textSize = 11f
      setTextColor(Color.parseColor("#22C55E"))
      letterSpacing = 0.2f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }

    val title = TextView(this).apply {
      text = "Distraction Blocked"
      textSize = 24f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(14), 0, dp(8))
    }

    val msg = TextView(this).apply {
      text = "$appName is blocked while Focus Mode is active."
      textSize = 14f
      setTextColor(Color.parseColor("#A1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(16))
    }
    overlayAppText = msg

    val timer = TextView(this).apply {
      text = formatCountdown(remainingMs)
      textSize = 16f
      setTextColor(Color.WHITE)
      typeface = Typeface.MONOSPACE
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(24))
    }
    overlayTimerText = timer

    val primaryBg = GradientDrawable().apply {
      setColor(Color.WHITE)
      cornerRadius = dp(12).toFloat()
    }
    val returnBtn = TextView(this).apply {
      text = "RETURN TO POLARIS"
      textSize = 12f
      setTextColor(Color.BLACK)
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = 0.12f
      gravity = Gravity.CENTER
      background = primaryBg
      setPadding(dp(20), dp(14), dp(20), dp(14))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      )
      setOnClickListener {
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
      letterSpacing = 0.12f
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
        hideOverlay()
        val home = Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_HOME)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        startActivity(home)
      }
    }

    card.addView(badge)
    card.addView(title)
    card.addView(msg)
    card.addView(timer)
    card.addView(returnBtn)
    card.addView(homeBtn)
    root.addView(card)

    try {
      wm.addView(root, params)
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
      currentOverlayPackage = null
    }
  }

  private fun dp(value: Int): Int {
    return (value * resources.displayMetrics.density).toInt()
  }
}
