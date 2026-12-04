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
val generatedSources = layout.buildDirectory.dir("generated/mobile-engine-kotlin")
val syncEngineSources by tasks.registering(Sync::class) {
    from(data.resolve("engine"))
    from(data.resolve("src/main/kotlin")) { exclude("app/nyora/data/runtime/**") }
    from(host.resolve("src/engineMain/kotlin"))
    from(host.resolve("src/engineJvm/kotlin"))
    // Android provides org.json. Its Kotlin/Native replacement exports Objective-C symbols.
    from(host.resolve("src/compatMain/kotlin")) { exclude("app/nyora/compat/json/**") }
    into(generatedSources)
    doLast {
        val staged = generatedSources.get().asFile
        check(staged.resolve("com/nyora/ios/engine/DataDrivenEngine.kt").isFile)
        check(!staged.resolve("app/nyora/compat/json/OrgJson.kt").exists())
        check(!staged.resolve("app/nyora/data/runtime").exists())
    }
}
val bundleCatalogue by tasks.registering(Sync::class) {
    from(project.file("source-policy.json"))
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
    sourceSets.named("main") { kotlin.srcDir(generatedSources.get().asFile) }
}
tasks.named("preBuild") { dependsOn(bundleCatalogue, syncEngineSources) }
tasks.matching { it.name.startsWith("compile") && it.name.contains("Kotlin") }.configureEach {
    dependsOn(syncEngineSources)
}
dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    for (coordinate in runtime["androidDependencies"] as List<*>) api(coordinate.toString())
    coreLibraryDesugaring(runtime["androidDesugaring"].toString())
}
