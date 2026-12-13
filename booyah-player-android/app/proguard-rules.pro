-keepattributes Signature
-keepattributes *Annotation*
-keep class com.booyaharena.player.data.model.** { *; }
-keepinterface com.booyaharena.player.data.remote.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
