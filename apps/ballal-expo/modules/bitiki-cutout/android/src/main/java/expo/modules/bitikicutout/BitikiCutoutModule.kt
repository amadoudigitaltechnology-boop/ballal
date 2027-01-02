package expo.modules.bitikicutout

import android.graphics.Bitmap
import android.graphics.BitmapFactory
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
      val original = try {
        ctx.contentResolver.openInputStream(Uri.parse(uri))?.use { BitmapFactory.decodeStream(it) }
      } catch (e: Exception) {
        null
      }
      segmenter.process(image)
        .addOnSuccessListener { result ->
          try {
            val fg = result.foregroundBitmap
            // Détourage raté (article perdu ou presque vide) : on garde la photo entière, embellie, sur fond blanc.
            val out = if (fg != null && goodCutout(fg)) compose(fg, ctx.cacheDir, true)
              else if (original != null) compose(original, ctx.cacheDir, false)
              else null
            if (out == null) promise.reject("ERR_NO_SUBJECT", "Aucun article détecté", null) else promise.resolve(out)
          } catch (e: Exception) {
            if (original != null) {
              try { promise.resolve(compose(original, ctx.cacheDir, false)) } catch (e2: Exception) { promise.reject("ERR_COMPOSE", e2.message ?: "Échec", e2) }
            } else promise.reject("ERR_COMPOSE", e.message ?: "Échec", e)
          } finally {
            segmenter.close()
          }
        }
        .addOnFailureListener { e ->
          segmenter.close()
          if (original != null) {
            try { promise.resolve(compose(original, ctx.cacheDir, false)) } catch (e2: Exception) { promise.reject("ERR_SEGMENT", e.message ?: "Échec", e) }
          } else promise.reject("ERR_SEGMENT", e.message ?: "Échec du détourage", e)
        }
    }
  }

  /** L'article détouré doit couvrir une vraie partie de la photo, sinon le détourage a « mangé » l'article. */
  private fun goodCutout(fg: Bitmap): Boolean {
    val step = 4
    var seen = 0; var solid = 0
    var l = fg.width; var t = fg.height; var r = -1; var b = -1
    var y = 0
    while (y < fg.height) {
      var x = 0
      while (x < fg.width) {
        seen++
        if ((fg.getPixel(x, y) ushr 24) > 128) {
          solid++
          if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y
        }
        x += step
      }
      y += step
    }
    if (solid == 0 || r < l || b < t) return false
    val cover = solid.toFloat() / seen
    val box = ((r - l + 1).toFloat() * (b - t + 1)) / (fg.width.toFloat() * fg.height)
    return cover > 0.04f && box > 0.08f
  }

  /** Netteté légère (masque flou), pour des photos qui donnent envie. */
  private fun sharpen(src: Bitmap, amount: Float): Bitmap {
    val w = src.width; val h = src.height
    val p = IntArray(w * h); src.getPixels(p, 0, w, 0, 0, w, h)
    val o = p.copyOf()
    for (y in 1 until h - 1) {
      for (x in 1 until w - 1) {
        val i = y * w + x
        val c = p[i]
        val a = c ushr 24
        if (a == 0) continue
        val q1 = p[i - 1]; val q2 = p[i + 1]; val q3 = p[i - w]; val q4 = p[i + w]
        val rs = ((q1 shr 16) and 255) + ((q2 shr 16) and 255) + ((q3 shr 16) and 255) + ((q4 shr 16) and 255)
        val gs = ((q1 shr 8) and 255) + ((q2 shr 8) and 255) + ((q3 shr 8) and 255) + ((q4 shr 8) and 255)
        val bs = (q1 and 255) + (q2 and 255) + (q3 and 255) + (q4 and 255)
        val r0 = (c shr 16) and 255; val g0 = (c shr 8) and 255; val b0 = c and 255
        val r1 = (r0 + amount * (r0 - rs / 4f)).toInt().coerceIn(0, 255)
        val g1 = (g0 + amount * (g0 - gs / 4f)).toInt().coerceIn(0, 255)
        val b1 = (b0 + amount * (b0 - bs / 4f)).toInt().coerceIn(0, 255)
        o[i] = (a shl 24) or (r1 shl 16) or (g1 shl 8) or b1
      }
    }
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    out.setPixels(o, 0, w, 0, 0, w, h)
    return out
  }

  /** Niveaux automatiques : étire la lumière de chaque couleur (1 % – 99 %), comme une retouche pro. */
  private fun levels(px: IntArray): FloatArray {
    val hr = IntArray(256); val hg = IntArray(256); val hb = IntArray(256)
    var n = 0
    for (c in px) { if ((c ushr 24) < 128) continue; hr[(c shr 16) and 255]++; hg[(c shr 8) and 255]++; hb[c and 255]++; n++ }
    if (n == 0) return floatArrayOf(0f, 255f, 0f, 255f, 0f, 255f)
    fun cut(hh: IntArray): Pair<Float, Float> {
      val lo = n / 100; var acc = 0; var a = 0; var z = 255
      for (i in 0..255) { acc += hh[i]; if (acc > lo) { a = i; break } }
      acc = 0
      for (i in 255 downTo 0) { acc += hh[i]; if (acc > lo) { z = i; break } }
      if (z - a < 60) return Pair(0f, 255f)
      return Pair(a.toFloat(), z.toFloat())
    }
    val (ra, rz) = cut(hr); val (ga, gz) = cut(hg); val (ba, bz) = cut(hb)
    return floatArrayOf(ra, rz, ga, gz, ba, bz)
  }

  private fun compose(fg: Bitmap, dir: File, cut: Boolean): String {
    val w = fg.width
    val h = fg.height
    val px = IntArray(w * h)
    fg.getPixels(px, 0, w, 0, 0, w, h)
    var l = if (cut) w else 0; var t = if (cut) h else 0; var r = if (cut) -1 else w - 1; var b = if (cut) -1 else h - 1
    if (cut) for (y in 0 until h) {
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
    val lv = levels(px)
    val sub0 = Bitmap.createBitmap(fg, l, t, r - l + 1, b - t + 1)
    val sub = sharpen(sub0, 0.6f)

    // Carré de 1200 px, l'article occupe ~82 % de la place, centré.
    val side = 1200
    val scale = (side * (if (cut) 0.84f else 0.94f)) / max(sub.width, sub.height)
    val dw = sub.width * scale
    val dh = sub.height * scale
    val left = (side - dw) / 2f
    val top = (side - dh) / 2f - side * 0.02f

    val out = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    c.drawColor(Color.WHITE)

    // Ombre douce au sol (seulement pour un article détouré).
    if (cut) {
    val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(46, 0, 0, 0)
      maskFilter = BlurMaskFilter(side * 0.03f, BlurMaskFilter.Blur.NORMAL)
    }
    val sy = top + dh
    c.drawOval(RectF(left + dw * 0.12f, sy - side * 0.018f, left + dw * 0.88f, sy + side * 0.022f), shadow)
    }

    // Embellissement : niveaux automatiques, puis un peu plus lumineux, contrasté et coloré.
    fun lvl(a: Float, z: Float): Pair<Float, Float> { val k = 255f / (z - a); return Pair(k, -a * k) }
    val (rk, ro) = lvl(lv[0], lv[1]); val (gk, go) = lvl(lv[2], lv[3]); val (bk, bo) = lvl(lv[4], lv[5])
    val cm = ColorMatrix(floatArrayOf(
      rk, 0f, 0f, 0f, ro,
      0f, gk, 0f, 0f, go,
      0f, 0f, bk, 0f, bo,
      0f, 0f, 0f, 1f, 0f,
    ))
    cm.postConcat(ColorMatrix().apply { setSaturation(1.15f) })
    val k = 1.06f
    val off = 255f * (1f - k) / 2f + 6f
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
    sub0.recycle()
    out.recycle()
    return Uri.fromFile(f).toString()
  }
}
