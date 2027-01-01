package expo.modules.bitikicutout

import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Fond blanc pro, gratuit et sur le téléphone (Google ML Kit) :
 * détoure l'article, le recadre au centre d'un carré blanc, ajoute une ombre douce
 * et embellit légèrement la photo (luminosité, contraste, couleurs).
 */
class BitikiCutoutModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BitikiCutout")

    AsyncFunction("cutout") { uri: String, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) {
        promise.reject("ERR_CONTEXT", "Application indisponible", null)
        return@AsyncFunction
      }
      val image = try {
        InputImage.fromFilePath(ctx, Uri.parse(uri))
      } catch (e: Exception) {
        promise.reject("ERR_IMAGE", e.message ?: "Photo illisible", e)
        return@AsyncFunction
      }
      val segmenter = SubjectSegmentation.getClient(
        SubjectSegmenterOptions.Builder().enableForegroundBitmap().build()
      )
      segmenter.process(image)
        .addOnSuccessListener { result ->
          try {
            val fg = result.foregroundBitmap
            if (fg == null) {
              promise.reject("ERR_NO_SUBJECT", "Aucun article détecté", null)
              return@addOnSuccessListener
            }
            promise.resolve(compose(fg, ctx.cacheDir))
          } catch (e: Exception) {
            promise.reject("ERR_COMPOSE", e.message ?: "Échec", e)
          } finally {
            segmenter.close()
          }
        }
        .addOnFailureListener { e ->
          segmenter.close()
          promise.reject("ERR_SEGMENT", e.message ?: "Échec du détourage", e)
        }
    }
  }

  private fun compose(fg: Bitmap, dir: File): String {
    val w = fg.width
    val h = fg.height
    val px = IntArray(w * h)
    fg.getPixels(px, 0, w, 0, 0, w, h)
    var l = w; var t = h; var r = -1; var b = -1
    for (y in 0 until h) {
      val row = y * w
      for (x in 0 until w) {
        if ((px[row + x] ushr 24) > 24) {
          if (x < l) l = x
          if (x > r) r = x
          if (y < t) t = y
          if (y > b) b = y
        }
      }
    }
    if (r < l || b < t) throw IllegalStateException("Aucun article détecté")
    val sub = Bitmap.createBitmap(fg, l, t, r - l + 1, b - t + 1)

    // Carré de 1200 px, l'article occupe ~82 % de la place, centré.
    val side = 1200
    val scale = (side * 0.82f) / max(sub.width, sub.height)
    val dw = sub.width * scale
    val dh = sub.height * scale
    val left = (side - dw) / 2f
    val top = (side - dh) / 2f - side * 0.02f

    val out = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    c.drawColor(Color.WHITE)

    // Ombre douce au sol.
    val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(46, 0, 0, 0)
      maskFilter = BlurMaskFilter(side * 0.03f, BlurMaskFilter.Blur.NORMAL)
    }
    val sy = top + dh
    c.drawOval(RectF(left + dw * 0.12f, sy - side * 0.018f, left + dw * 0.88f, sy + side * 0.022f), shadow)

    // Embellissement léger : un peu plus lumineux, contrasté et coloré.
    val cm = ColorMatrix().apply { setSaturation(1.12f) }
    val k = 1.08f
    val off = 255f * (1f - k) / 2f + 8f
    cm.postConcat(ColorMatrix(floatArrayOf(
      k, 0f, 0f, 0f, off,
      0f, k, 0f, 0f, off,
      0f, 0f, k, 0f, off,
      0f, 0f, 0f, 1f, 0f,
    )))
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { colorFilter = ColorMatrixColorFilter(cm) }
    c.drawBitmap(sub, null, RectF(left, top, left + dw, top + dh), paint)

    val f = File(dir, "fond-blanc-${System.currentTimeMillis()}.jpg")
    FileOutputStream(f).use { out.compress(Bitmap.CompressFormat.JPEG, 92, it) }
    sub.recycle()
    out.recycle()
    return Uri.fromFile(f).toString()
  }
}
