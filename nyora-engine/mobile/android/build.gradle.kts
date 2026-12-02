import groovy.json.JsonSlurper

plugins {
    id("com.android.library") version "9.1.1"
    kotlin("android") version "2.2.10"
    kotlin("plugin.serialization") version "2.2.10"
}

val host = file(providers.gradleProperty("host").get())
val data = host.resolve("data")
val runtime = JsonSlurper().parse(file("../runtime.json")) as Map<*, *>
val generatedAssets = layout.buildDirectory.dir("generated/source-assets")
val bundleCatalogue by tasks.registering(Sync::class) {
    from(data.resolve("catalogue.json"), data.resolve("blocked-sources.json"))
    into(generatedAssets.map { it.dir("nyora") })
}
android {
    namespace = "xyz.nyora.mobile.engine"
    compileSdk = 36
    defaultConfig { minSdk = 24 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }
    sourceSets["main"].assets.srcDir(generatedAssets.get().asFile)
}
kotlin {
    jvmToolchain(17)
    sourceSets.named("main") {
        kotlin.srcDirs(data.resolve("engine"), data.resolve("src/main/kotlin"),
            host.resolve("src/engineMain/kotlin"), host.resolve("src/engineJvm/kotlin"), host.resolve("src/compatMain/kotlin"))
        // Android provides org.json. This Kotlin/Native reimplementation carries Objective-C export annotations.
        kotlin.exclude("app/nyora/data/runtime/**", "app/nyora/compat/json/**")
    }
}
tasks.named("preBuild") { dependsOn(bundleCatalogue) }
dependencies {
    for (coordinate in runtime["androidDependencies"] as List<*>) api(coordinate.toString())
    coreLibraryDesugaring(runtime["androidDesugaring"].toString())
}
