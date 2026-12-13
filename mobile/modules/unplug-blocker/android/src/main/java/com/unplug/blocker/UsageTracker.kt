package com.unplug.blocker

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import java.util.Calendar

data class AppUsageStat(
  val totalMs: Long,
  val opens: Int
) {
  val minutes: Double get() = totalMs / 60000.0
}

object UsageTracker {
  fun hasUsageAccess(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  fun getInstalledApps(context: Context): List<Map<String, String>> {
    val pm = context.packageManager
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0))
    } else {
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(intent, 0)
    }

    val seen = HashSet<String>()
    val list = mutableListOf<Map<String, String>>()
    for (info in resolved) {
      val pkg = info.activityInfo?.packageName ?: continue
      if (pkg == context.packageName || !seen.add(pkg)) continue
      val label = info.loadLabel(pm)?.toString()?.trim().orEmpty()
      if (label.isNotEmpty()) {
        list.add(mapOf("packageName" to pkg, "appName" to label))
      }
    }
    return list.sortedBy { it["appName"]?.lowercase() }
  }

  fun getTodayUsageMap(context: Context): Map<String, AppUsageStat> {
    if (!hasUsageAccess(context)) return emptyMap()
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyMap()

    val cal = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startMs = cal.timeInMillis
    val nowMs = System.currentTimeMillis()
    val events = usm.queryEvents(startMs, nowMs) ?: return emptyMap()

    val totalMs = mutableMapOf<String, Long>()
    val opens = mutableMapOf<String, Int>()
    val activeStart = mutableMapOf<String, Long>()
    var lastForegroundPkg: String? = null
    var lastForegroundAt = 0L

    val ev = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(ev)
      val pkg = ev.packageName ?: continue
      when (ev.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          if (!activeStart.containsKey(pkg)) {
            activeStart[pkg] = ev.timeStamp
          }
          if (pkg != lastForegroundPkg || (ev.timeStamp - lastForegroundAt) > 2000L) {
            opens[pkg] = (opens[pkg] ?: 0) + 1
          }
          lastForegroundPkg = pkg
          lastForegroundAt = ev.timeStamp
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          val started = activeStart.remove(pkg)
          if (started != null && ev.timeStamp >= started) {
            totalMs[pkg] = (totalMs[pkg] ?: 0L) + (ev.timeStamp - started)
          }
        }
      }
    }

    for ((pkg, started) in activeStart) {
      if (nowMs >= started) {
        totalMs[pkg] = (totalMs[pkg] ?: 0L) + (nowMs - started)
      }
    }

    val result = mutableMapOf<String, AppUsageStat>()
    val allPkgs = totalMs.keys + opens.keys
    for (pkg in allPkgs) {
      result[pkg] = AppUsageStat(totalMs = totalMs[pkg] ?: 0L, opens = opens[pkg] ?: 0)
    }
    return result
  }
}
