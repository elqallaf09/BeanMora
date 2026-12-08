package expo.modules.beanmorarecipelinks

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RecipeLinksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BeanMoraRecipeLinks")
    AsyncFunction("openRecipe") { url: String ->
      val uri = Uri.parse(url)
      require(uri.scheme == "https" && uri.host == "share-h5.xbloom.com" &&
        uri.userInfo == null && (uri.port == -1 || uri.port == 443))
      val intent = Intent(Intent.ACTION_VIEW, uri)
        .addCategory(Intent.CATEGORY_BROWSABLE)
        .setPackage("com.xbloom.tbdx")
      try {
        appContext.throwingActivity.startActivity(intent)
        true
      } catch (_: ActivityNotFoundException) {
        false
      } catch (_: SecurityException) {
        false
      }
    }
  }
}
