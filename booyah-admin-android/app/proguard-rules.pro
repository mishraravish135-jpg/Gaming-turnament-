-keepattributes Signature
-keepattributes *Annotation*
-keep class com.booyaharena.admin.data.model.** { *; }
-keepinterface com.booyaharena.admin.data.remote.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
