package com.unplug.blocker

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

data class AppLimitRule(
  val packageName: String,
  val appName: String,
  val dailyLimitMin: Int,
  val dailyOpenLimit: Int
)

data class ScheduleRule(
  val id: String,
  val name: String,
  val days: Set<Int>,
  val startMin: Int,
  val endMin: Int,
  val packages: Set<String>,
  val enabled: Boolean
)

data class BlockerPolicy(
  val blockedPackages: Set<String> = emptySet(),
  val appLimits: Map<String, AppLimitRule> = emptyMap(),
  val schedules: List<ScheduleRule> = emptyList(),
  val sessionActive: Boolean = false,
  val sessionEndsAt: Long = 0L,
  val sessionBeast: Boolean = false,
  val sessionPackages: Set<String> = emptySet(),
  val nudgeThresholdMin: Int = 15
)

data class BlockDecision(
  val type: String,
  val title: String,
  val subtitle: String,
  val strict: Boolean,
  val endsAt: Long = 0L
)

object UnplugPolicyStore {
  private const val PREFS = "unplug_blocker_prefs"
  private const val KEY_POLICY = "policy_json"

  fun saveRaw(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_POLICY, json)
      .apply()
  }

  fun load(context: Context): BlockerPolicy {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_POLICY, null)
      ?: return BlockerPolicy()
    return try {
      val obj = JSONObject(raw)
      val blocked = jsonStringSet(obj.optJSONArray("blockedPackages"))

      val limitsMap = mutableMapOf<String, AppLimitRule>()
      val limitsArr = obj.optJSONArray("appLimits")
      if (limitsArr != null) {
        for (i in 0 until limitsArr.length()) {
          val item = limitsArr.optJSONObject(i) ?: continue
          val pkg = item.optString("packageName")
          if (pkg.isNotEmpty()) {
            limitsMap[pkg] = AppLimitRule(
              packageName = pkg,
              appName = item.optString("appName", pkg),
              dailyLimitMin = item.optInt("dailyLimitMin", 0),
              dailyOpenLimit = item.optInt("dailyOpenLimit", 0)
            )
          }
        }
      }

      val schedules = mutableListOf<ScheduleRule>()
      val schedArr = obj.optJSONArray("schedules")
      if (schedArr != null) {
        for (i in 0 until schedArr.length()) {
          val item = schedArr.optJSONObject(i) ?: continue
          val days = mutableSetOf<Int>()
          val daysArr = item.optJSONArray("days")
          if (daysArr != null) {
            for (d in 0 until daysArr.length()) days.add(daysArr.optInt(d))
          }
          schedules.add(
            ScheduleRule(
              id = item.optString("id"),
              name = item.optString("name", "Scheduled Block"),
              days = days,
              startMin = item.optInt("startMin", 0),
              endMin = item.optInt("endMin", 0),
              packages = jsonStringSet(item.optJSONArray("packages")),
              enabled = item.optBoolean("enabled", true)
            )
          )
        }
      }

      val sess = obj.optJSONObject("session")
      BlockerPolicy(
        blockedPackages = blocked,
        appLimits = limitsMap,
        schedules = schedules,
        sessionActive = sess?.optBoolean("active", false) ?: false,
        sessionEndsAt = sess?.optLong("endsAt", 0L) ?: 0L,
        sessionBeast = sess?.optBoolean("beast", false) ?: false,
        sessionPackages = jsonStringSet(sess?.optJSONArray("packages")),
        nudgeThresholdMin = obj.optInt("nudgeThresholdMin", 15).coerceIn(5, 120)
      )
    } catch (_: Exception) {
      BlockerPolicy()
    }
  }

  private fun jsonStringSet(arr: JSONArray?): Set<String> {
    if (arr == null) return emptySet()
    val set = mutableSetOf<String>()
    for (i in 0 until arr.length()) {
      val s = arr.optString(i)
      if (s.isNotEmpty()) set.add(s)
    }
    return set
  }

  private fun getDefaultLauncherPackage(context: Context): String? {
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    val res = context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
    return res?.activityInfo?.packageName
  }

  fun isTrackedForNudges(policy: BlockerPolicy, pkg: String): Boolean {
    return policy.blockedPackages.contains(pkg) || policy.appLimits.containsKey(pkg)
  }

  fun evaluateBlock(context: Context, pkg: String): BlockDecision? {
    if (pkg.isEmpty() || pkg == context.packageName) return null
    if (pkg == "com.android.systemui" || pkg == "com.android.settings") return null
    if (pkg == getDefaultLauncherPackage(context)) return null

    val policy = load(context)
    val now = System.currentTimeMillis()

    // 1. Active focus / Beast Mode session
    if (policy.sessionActive && now < policy.sessionEndsAt) {
      val sessionTargets = if (policy.sessionPackages.isNotEmpty()) policy.sessionPackages else policy.blockedPackages
      if (sessionTargets.contains(pkg)) {
        return BlockDecision(
          type = if (policy.sessionBeast) "beast" else "session",
          title = if (policy.sessionBeast) "Beast Mode Active" else "Focus Session Active",
          subtitle = if (policy.sessionBeast) "Strict lock enabled. Stay in Unplug until the timer finishes." else "Stay focused on your intention until the timer completes.",
          strict = policy.sessionBeast,
          endsAt = policy.sessionEndsAt
        )
      }
    }

    // 2. Scheduled blocks
    val cal = Calendar.getInstance()
    val todayDay = cal.get(Calendar.DAY_OF_WEEK) - 1 // Sunday=0..Saturday=6
    val prevDay = (todayDay + 6) % 7
    val curMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    for (sched in policy.schedules) {
      if (!sched.enabled || !sched.packages.contains(pkg)) continue
      val active = if (sched.startMin <= sched.endMin) {
        sched.days.contains(todayDay) && curMin in sched.startMin until sched.endMin
      } else {
        (sched.days.contains(todayDay) && curMin >= sched.startMin) ||
          (sched.days.contains(prevDay) && curMin < sched.endMin)
      }
      if (active) {
        return BlockDecision(
          type = "schedule",
          title = "Scheduled Block",
          subtitle = "${sched.name} is currently locking distracting apps.",
          strict = false
        )
      }
    }

    // 3. Daily app time & open limits (requires Usage Access)
    val limit = policy.appLimits[pkg]
    if (limit != null && (limit.dailyLimitMin > 0 || limit.dailyOpenLimit > 0) && UsageTracker.hasUsageAccess(context)) {
      val stats = UsageTracker.getTodayUsageMap(context)[pkg]
      if (stats != null) {
        if (limit.dailyLimitMin > 0 && stats.minutes >= limit.dailyLimitMin) {
          return BlockDecision(
            type = "limit",
            title = "Daily Limit Reached",
            subtitle = "${limit.appName} reached its ${limit.dailyLimitMin}m daily limit.",
            strict = false
          )
        }
        if (limit.dailyOpenLimit > 0 && stats.opens > limit.dailyOpenLimit) {
          return BlockDecision(
            type = "opens",
            title = "Daily Opens Reached",
            subtitle = "${limit.appName} reached its ${limit.dailyOpenLimit} opens/day cap.",
            strict = false
          )
        }
      }
    }

    return null
  }
}
