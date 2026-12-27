plugins {
    java
    id("org.jetbrains.intellij.platform") version "2.7.2"
}
group = "com.kazulabs"
version = file("../editor/package.json").readLines()
    .first { it.trim().startsWith("\"version\":") }.split('"')[3]
repositories {
    mavenCentral()
    intellijPlatform { defaultRepositories() }
}
dependencies {
    intellijPlatform { intellijIdeaCommunity("2024.3.5") }
}
java { toolchain.languageVersion.set(JavaLanguageVersion.of(21)) }
intellijPlatform {
    pluginConfiguration {
        ideaVersion { sinceBuild.set("243"); untilBuild.set(provider { null }) }
    }
}
