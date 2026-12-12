package com.chryspar.chryspar_mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
  private var deepLinkChannel: MethodChannel? = null
  private var initialLink: String? = null
  private var pendingShiftOpen: Boolean = false
  private var pendingUnsyncedCount: Int = 0
  private var exitNotificationSent: Boolean = false

  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    initialLink = intent?.dataString
    val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "chryspar/deep_link")
    deepLinkChannel = channel
    channel.setMethodCallHandler { call, result ->
      when (call.method) {
        "getInitialLink" -> {
          val link = initialLink
          initialLink = null
          result.success(link)
        }
        "openMailto" -> {
          val email = call.argument<String>("email") ?: ""
          val subject = call.argument<String>("subject") ?: ""
          val mailUri = Uri.parse("mailto:$email?subject=${Uri.encode(subject)}")
          val mailIntent = Intent(Intent.ACTION_SENDTO, mailUri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          try {
            startActivity(mailIntent)
            result.success(true)
          } catch (_: Exception) {
            result.success(false)
          }
        }
        else -> result.notImplemented()
      }
    }

    val notifChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "chryspar/exit_notification")
    notifChannel.setMethodCallHandler { call, result ->
      when (call.method) {
        "requestNotificationPermission" -> {
          requestPostNotificationsIfNeeded()
          result.success(null)
        }
        "showExitNotification" -> {
          val title = call.argument<String>("title") ?: "Peringatan Chryspar POS"
          val body = call.argument<String>("body") ?: "Aplikasi ditutup. Pastikan shift dan sinkronisasi data sudah selesai."
          showExitNotification(title, body)
          exitNotificationSent = true
          result.success(null)
        }
        "setPendingWarning" -> {
          pendingShiftOpen = call.argument<Boolean>("hasActiveShift") ?: false
          pendingUnsyncedCount = call.argument<Int>("unsyncedCount") ?: 0
          exitNotificationSent = false
          result.success(null)
        }
        else -> result.notImplemented()
      }
    }
  }

  private fun requestPostNotificationsIfNeeded() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 9001)
      }
    }
  }

  private fun showExitNotification(title: String, body: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channelId = "chryspar_alerts"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        channelId,
        "Peringatan POS",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Peringatan saat aplikasi POS ditutup"
      }
      manager.createNotificationChannel(channel)
    }

    val launchIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val notification = NotificationCompat.Builder(this, channelId)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    manager.notify(9101, notification)
  }

  override fun onDestroy() {
    if (!exitNotificationSent && (pendingShiftOpen || pendingUnsyncedCount > 0)) {
      val parts = mutableListOf<String>()
      if (pendingUnsyncedCount > 0) {
        parts.add("$pendingUnsyncedCount data belum tersinkronisasi")
      }
      if (pendingShiftOpen) {
        parts.add("shift kasir masih terbuka")
      }
      showExitNotification(
        "Chryspar POS Ditutup",
        "Perhatian: ${parts.joinToString(" dan ")}. Buka kembali aplikasi untuk melanjutkan."
      )
    }
    super.onDestroy()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    val link = intent.dataString
    if (link != null) {
      deepLinkChannel?.invokeMethod("onDeepLink", link)
    }
  }
}
