package com.unplug.blocker

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

object BlockerOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var overlayView: View? = null
  private var countdownRunnable: Runnable? = null

  fun show(context: Context, decision: BlockDecision) {
    if (!Settings.canDrawOverlays(context)) return
    mainHandler.post {
      try {
        dismissInternal(context)
        val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return@post

        val root = LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER
          setBackgroundColor(Color.parseColor("#F50A0D1F"))
          val pad = dp(context, 28)
          setPadding(pad, pad, pad, pad)
        }

        val card = LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_HORIZONTAL
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#141935"))
            cornerRadius = dp(context, 24).toFloat()
            setStroke(dp(context, 1), Color.parseColor("#252C55"))
          }
          val pad = dp(context, 28)
          setPadding(pad, pad, pad, pad)
        }

        val badge = TextView(context).apply {
          text = if (decision.strict) "BEAST MODE SHIELD" else "UNPLUG SHIELD"
          setTextColor(Color.parseColor("#19D3B0"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
          setTypeface(typeface, Typeface.BOLD)
          letterSpacing = 0.12f
        }

        val title = TextView(context).apply {
          text = decision.title
          setTextColor(Color.parseColor("#F5F6FF"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
          setTypeface(typeface, Typeface.BOLD)
          gravity = Gravity.CENTER
          setPadding(0, dp(context, 12), 0, dp(context, 8))
        }

        val subtitle = TextView(context).apply {
          text = decision.subtitle
          setTextColor(Color.parseColor("#9AA3C7"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
          gravity = Gravity.CENTER
          setPadding(0, 0, 0, dp(context, 18))
        }

        card.addView(badge)
        card.addView(title)
        card.addView(subtitle)

        if (decision.endsAt > System.currentTimeMillis()) {
          val timerText = TextView(context).apply {
            setTextColor(Color.parseColor("#F5F6FF"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, 0, 0, dp(context, 20))
          }
          card.addView(timerText)

          val tick = object : Runnable {
            override fun run() {
              if (overlayView == null) return
              val remainSec = ((decision.endsAt - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
              val mm = remainSec / 60L
              val ss = remainSec % 60L
              timerText.text = String.format("%02d:%02d remaining", mm, ss)
              if (remainSec > 0L) {
                mainHandler.postDelayed(this, 1000L)
              } else {
                dismissInternal(context)
              }
            }
          }
          countdownRunnable = tick
          tick.run()
        }

        val backBtn = Button(context).apply {
          text = "Return to Unplug"
          setTextColor(Color.WHITE)
          isAllCaps = false
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
          setTypeface(typeface, Typeface.BOLD)
          background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(Color.parseColor("#6C63FF"), Color.parseColor("#19D3B0"))
          ).apply {
            cornerRadius = dp(context, 16).toFloat()
          }
          setPadding(dp(context, 24), dp(context, 14), dp(context, 24), dp(context, 14))
          setOnClickListener {
            dismiss(context)
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            if (launch != null) context.startActivity(launch)
          }
        }
        card.addView(
          backBtn,
          LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        )

        root.addView(
          card,
          LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        )

        val windowType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
          WindowManager.LayoutParams.MATCH_PARENT,
          WindowManager.LayoutParams.MATCH_PARENT,
          windowType,
          WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
          PixelFormat.TRANSLUCENT
        )

        wm.addView(root, params)
        overlayView = root
      } catch (_: Exception) {
      }
    }
  }

  fun dismiss(context: Context) {
    mainHandler.post { dismissInternal(context) }
  }

  private fun dismissInternal(context: Context) {
    countdownRunnable?.let { mainHandler.removeCallbacks(it) }
    countdownRunnable = null
    val view = overlayView ?: return
    overlayView = null
    try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
      wm?.removeView(view)
    } catch (_: Exception) {
    }
  }

  private fun dp(context: Context, value: Int): Int {
    return (value * context.resources.displayMetrics.density).toInt()
  }
}
