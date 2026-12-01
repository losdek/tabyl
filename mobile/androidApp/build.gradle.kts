plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.multiplatform)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "kg.tabyl.app"
    compileSdk = 37
    defaultConfig {
        applicationId = "kg.tabyl"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        testInstrumentationRunnerArguments["clearPackageData"] = "true"
    }
    testBuildType = "qa"
    testOptions.execution = "ANDROIDX_TEST_ORCHESTRATOR"
    buildFeatures { buildConfig = true }
    val distributionSigning = providers.environmentVariable("TABYL_RELEASE_KEYSTORE").orNull?.let { keyStorePath ->
        signingConfigs.create("distribution") {
            storeFile = file(keyStorePath)
            storePassword = providers.environmentVariable("TABYL_RELEASE_STORE_PASSWORD").get()
            keyAlias = providers.environmentVariable("TABYL_RELEASE_KEY_ALIAS").get()
            keyPassword = providers.environmentVariable("TABYL_RELEASE_KEY_PASSWORD").get()
        }
    }
    buildTypes {
        debug {
            // the emulator reaches the PC's localhost as 10.0.2.2
            buildConfigField("String", "API_URL", "\"http://10.0.2.2:3200\"")
        }
        create("qa") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".qa"
            buildConfigField("String", "API_URL", "\"http://10.0.2.2:3210\"")
        }
        release {
            buildConfigField("String", "API_URL", "\"https://tabyl.kg\"")
            signingConfig = distributionSigning
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        create("benchmark") {
            initWith(getByName("release"))
            applicationIdSuffix = ".benchmark"
            signingConfig = signingConfigs.getByName("debug")
            matchingFallbacks += "release"
            buildConfigField("String", "API_URL", "\"http://10.0.2.2:3210\"")
        }
    }
}

dependencies {
    implementation(projects.shared)
    implementation(libs.activity.compose)
    androidTestImplementation(libs.androidx.compose.test.junit4)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestUtil(libs.androidx.test.orchestrator)
}
