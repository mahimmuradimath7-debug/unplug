package com.unplug.blocker

import android.accessibilityservice.AccessibilityService
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent

class UnplugAccessibilityService : AccessibilityService() {
  private val handler = Handler(Looper.getMainLooper())
  private var currentPkg: String? = null
  private var enteredAtMs: Long = 0L
  private var lastNudgeAtMs: Long = 0L
  private var lastBlockedPkg: String? = null
  private var lastBlockedAtMs: Long = 0L

  private val scrollCheckRunnable = object : Runnable {
    override fun run() {
      val pkg = currentPkg ?: return
      val policy = UnplugPolicyStore.load(this@UnplugAccessibilityService)
      if (!UnplugPolicyStore.isTrackedForNudges(policy, pkg)) return

      val thresholdMs = policy.nudgeThresholdMin * 60_000L
      val now = System.currentTimeMillis()
      if ((now - enteredAtMs) >= thresholdMs && (now - lastNudgeAtMs) >= 10 * 60_000L) {
        lastNudgeAtMs = now
        sendNudgeNotification(pkg, ((now - enteredAtMs) / 60000L).toInt().coerceAtLeast(1))
      }
      handler.postDelayed(this, 30_000L)
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return
    if (pkg == "android" || pkg == "com.android.systemui") return

    if (pkg == packageName) {
      BlockerOverlay.dismiss(this)
      resetScrollMonitor()
      return
    }

    val decision = UnplugPolicyStore.evaluateBlock(this, pkg)
    if (decision != null) {
      resetScrollMonitor()
      val now = System.currentTimeMillis()
      if (pkg == lastBlockedPkg && (now - lastBlockedAtMs) < 800L) {
        return
      }
      lastBlockedPkg = pkg
      lastBlockedAtMs = now
      performGlobalAction(GLOBAL_ACTION_HOME)
      if (Settings.canDrawOverlays(this)) {
        BlockerOverlay.show(this, decision)
      } else {
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        if (launch != null) startActivity(launch)
      }
      return
    }

    BlockerOverlay.dismiss(this)
    if (pkg != currentPkg) {
      resetScrollMonitor()
      val policy = UnplugPolicyStore.load(this)
      if (UnplugPolicyStore.isTrackedForNudges(policy, pkg)) {
        currentPkg = pkg
        enteredAtMs = System.currentTimeMillis()
        handler.postDelayed(scrollCheckRunnable, 30_000L)
      }
    }
  }

  private fun resetScrollMonitor() {
    handler.removeCallbacks(scrollCheckRunnable)
    currentPkg = null
    enteredAtMs = 0L
  }

  private fun sendNudgeNotification(pkg: String, minutes: Int) {
    try {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      val appName = try {
        val info = packageManager.getApplicationInfo(pkg, 0)
        packageManager.getApplicationLabel(info).toString()
      } catch (_: Exception) {
        pkg
      }
      val iconRes = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.ic_lock_idle_alarm

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          "unplug_nudges",
          "Mindless Scrolling Nudges",
          NotificationManager.IMPORTANCE_HIGH
        )
        nm.createNotificationChannel(channel)
        Notification.Builder(this, "unplug_nudges")
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(this)
      }

      val notification = builder
        .setSmallIcon(iconRes)
        .setContentTitle("Still scrolling $appName?")
        .setContentText("You have spent $minutes min continuously here. Take a breath and unplug.")
        .setAutoCancel(true)
        .build()

      nm.notify(pkg.hashCode(), notification)
    } catch (_: Exception) {
    }
  }

  override fun onInterrupt() {
    resetScrollMonitor()
    BlockerOverlay.dismiss(this)
  }

  override fun onDestroy() {
    super.onDestroy()
    resetScrollMonitor()
    BlockerOverlay.dismiss(this)
  }
}
