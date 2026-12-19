package com.unplug.blocker

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UnplugBlockerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("UnplugBlocker")

    Function("hasUsageAccess") {
      val ctx = appContext.reactContext ?: return@Function false
      UsageTracker.hasUsageAccess(ctx)
    }

    Function("openUsageAccessSettings") {
      val ctx = appContext.reactContext ?: return@Function Unit
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
    }

    Function("isAccessibilityEnabled") {
      val ctx = appContext.reactContext ?: return@Function false
      val expected = "${ctx.packageName}/${UnplugAccessibilityService::class.java.name}"
      val shortExpected = "${ctx.packageName}/.${UnplugAccessibilityService::class.java.simpleName}"
      val enabled = Settings.Secure.getString(
        ctx.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return@Function false
      enabled.contains(expected) || enabled.contains(shortExpected)
    }

    Function("openAccessibilitySettings") {
      val ctx = appContext.reactContext ?: return@Function Unit
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
    }

    Function("hasOverlayPermission") {
      val ctx = appContext.reactContext ?: return@Function false
      Settings.canDrawOverlays(ctx)
    }

    Function("openOverlaySettings") {
      val ctx = appContext.reactContext ?: return@Function Unit
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${ctx.packageName}")
      ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
    }

    AsyncFunction("getInstalledApps") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, String>>()
      UsageTracker.getInstalledApps(ctx)
    }

    AsyncFunction("getTodayAppUsage") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Map<String, Any>>()
      UsageTracker.getTodayUsageMap(ctx).mapValues { (_, stat) ->
        mapOf(
          "minutes" to Math.round(stat.minutes * 10.0) / 10.0,
          "opens" to stat.opens
        )
      }
    }

    AsyncFunction("getTodayTotalMinutes") {
      val ctx = appContext.reactContext ?: return@AsyncFunction 0.0
      val installed = UsageTracker.getInstalledApps(ctx).mapNotNull { it["packageName"] }.toSet()
      val total = UsageTracker.getTodayUsageMap(ctx)
        .filterKeys { installed.contains(it) }
        .values
        .sumOf { it.minutes }
      Math.round(total * 10.0) / 10.0
    }

    Function("syncPolicy") { policyJson: String ->
      val ctx = appContext.reactContext ?: return@Function false
      UnplugPolicyStore.saveRaw(ctx, policyJson)
      true
    }
  }
}
