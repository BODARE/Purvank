#!/bin/sh
# Builds public/download/purvank.apk. Needs: aapt apksigner zipalign dalvik-exchange libandroid-23-java and a JDK (Ubuntu packages).
# KEYSTORE and KEYPASS point to the signing key. Keep that key private and safe: updates must use the same one.
set -e
cd "$(dirname "$0")"; J=/usr/share/java/com.android.android-23.jar; B=$(mktemp -d); mkdir "$B/c"
javac -nowarn -source 8 -target 8 -bootclasspath $J -d "$B/c" src/in/purvank/app/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$B/classes.dex" "$B/c"
aapt package -f -M AndroidManifest.xml -S res -I $J -F "$B/a.apk"
(cd "$B" && aapt add a.apk classes.dex >/dev/null); zipalign -f 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out ../public/download/purvank.apk "$B/b.apk"; rm -f ../public/download/*.idsig; rm -r "$B"
