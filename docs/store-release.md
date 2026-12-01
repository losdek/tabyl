# Tabyl store release

## Build and dependency inventory

| Component | Versions and inputs |
| --- | --- |
| Web/API | Node.js 24, Next.js 16.4.6, React 19.3.0, PGlite 0.5.17, Drizzle 0.45.4, Sharp 0.35.5, Zod 4.6.7 and Arctic 3.7.0. The [manifest](../web/package.json) lists all direct dependencies and the [lockfile](../web/package-lock.json) records their transitive versions. Both stores need the production HTTPS API. |
| Mobile build | JDK 21, Gradle 9.9.2, Android Gradle Plugin 9.5.2, Kotlin 2.4.21, Compose Multiplatform 1.12.2, Material 3 1.9.0 and SQLDelight 2.4.0. See the [Gradle catalog](../mobile/gradle/libs.versions.toml) and [shared build](../mobile/shared/build.gradle.kts) for the exact artifacts. |
| Shared mobile runtime | Ktor 3.6.1, Coil 3.6.3, Kotlin serialization 1.13.0, coroutines 1.11.0, SQLDelight runtime and Compose resources. |
| Android runtime | AndroidX Activity 1.13.0, Browser 1.10.0, ExifInterface 1.4.1, DataStore 1.2.1, Ktor OkHttp engine, Android coroutines and SQLDelight Android driver. Compose UI test, Runner, JUnit and Orchestrator are test dependencies. |
| iOS runtime | Shared Kotlin runtime above, the Ktor Darwin engine and SQLDelight native driver, plus Apple Foundation and UIKit. The device and simulator targets are declared in Gradle. The Xcode app target, photo picker, signing and device validation are pending. |

## Google Play

- The project compiles with Android SDK 37.0, targets API 36 and supports API 26 and later. API 36 meets the current phone-app target requirement. Supply the Play Console account and a release upload key, build a signed AAB, and enroll in Play App Signing. Validate 16 KB page support with a release bundle and an appropriate device or emulator. [Target policy](https://support.google.com/googleplay/android-developer/answer/11926878), [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756), [16 KB page guidance](https://developer.android.com/guide/practices/page-sizes)
- Submit accurate Data Safety answers, a public privacy policy, a content rating, reviewer access and store listing assets. Account deletion requests need to be available from the app and from a public web URL, with deletion of associated data according to the policy. Tabyl still needs these deletion flows. For applicable personal accounts created after November 13, 2023, run a closed test with at least 12 opted-in testers for 14 continuous days before applying for production access. [Developer Program Policy](https://support.google.com/googleplay/android-developer/answer/18265346), [Closed testing](https://support.google.com/googleplay/android-developer/answer/14151465)

## Apple App Store

- Use a Mac with Xcode 26 or newer and the iOS 26 SDK or newer. Create a signed iOS app target with the shared Kotlin framework, bundle identifier, app icons, device photo-picker integration and appropriate usage descriptions. Use an Apple Developer Program account and App Store Connect. Build and test through TestFlight before submitting. [Apple SDK requirements](https://developer.apple.com/news/upcoming-requirements/?id=04282026a)
- Complete App Privacy and age ratings, provide an approved privacy policy and reviewer sign-in instructions, implement in-app account deletion and review user-generated content controls. Audit the finished app and its linked SDKs for required-reason APIs and include accurate privacy manifests where required. [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Privacy manifests](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files), [Reviewer access](https://developer.apple.com/documentation/appstoreconnectapi/app-store-review-details)

## Backend and billing

Use a public HTTPS production host with durable database and photo storage, a working SMS gateway, admin controls, backups, and a support contact. The Android release URL currently points at `https://tabyl.kg`. Verify ownership and HTTPS for that address or change it to the actual deployed API before signing.

Tabyl sells listing boosts displayed in the app. Review those digital purchases against both stores' billing rules before enabling native checkout, and use the applicable store billing integration or disable native purchases pending review. Keep the merchant sandbox separate from the live website. [Apple payments guidelines](https://developer.apple.com/app-store/review/guidelines/#payments), [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)
