package expo.modules.beanmorarecipelinks

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val XBLOOM_PACKAGE = "com.xbloom.tbdx"

private fun recipeUri(url: String): Uri {
  val uri = Uri.parse(url)
  require(uri.scheme == "https" && uri.host == "share-h5.xbloom.com" &&
    uri.userInfo == null && (uri.port == -1 || uri.port == 443))
  require((uri.path == "/" && !uri.getQueryParameter("id").isNullOrBlank()) ||
    (uri.path == "/recipe" && !uri.getQueryParameter("recipeId").isNullOrBlank()))
  return uri
}

class RecipeLinksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BeanMoraRecipeLinks")
    AsyncFunction("openRecipe") { url: String ->
      val activity = appContext.throwingActivity
      val intent = Intent(Intent.ACTION_VIEW, recipeUri(url))
        .addCategory(Intent.CATEGORY_BROWSABLE)
        .setPackage(XBLOOM_PACKAGE)
      try {
        activity.startActivity(intent)
        "opened"
      } catch (_: ActivityNotFoundException) {
        if (activity.packageManager.getLaunchIntentForPackage(XBLOOM_PACKAGE) != null) "paste" else "unavailable"
      } catch (_: SecurityException) {
        "unavailable"
      }
    }

    AsyncFunction("openPublishedRecipe") { tableId: String, creatorId: String ->
      val positiveId = Regex("[1-9][0-9]{0,15}")
      require(positiveId.matches(tableId) && positiveId.matches(creatorId))
      val uri = Uri.Builder().scheme("xcoffee").authority("xcoffeetest.chisalsoft.co")
        .path("/recipe").appendQueryParameter("tableId", tableId)
        .appendQueryParameter("memberId", creatorId).appendQueryParameter("region", "us").build()
      val intent = Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
        .setPackage(XBLOOM_PACKAGE)
      try {
        appContext.throwingActivity.startActivity(intent)
        true
      } catch (_: ActivityNotFoundException) {
        false
      } catch (_: SecurityException) {
        false
      }
    }

    AsyncFunction("copyAndOpen") { url: String ->
      recipeUri(url)
      val activity = appContext.throwingActivity
      val launcher = activity.packageManager.getLaunchIntentForPackage(XBLOOM_PACKAGE)
        ?: throw ActivityNotFoundException("xBloom is not installed")
      val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      clipboard.setPrimaryClip(ClipData.newPlainText("xBloom recipe", url))
      activity.startActivity(launcher)
    }
  }
}
