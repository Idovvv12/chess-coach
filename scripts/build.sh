#!/bin/sh
# Usage: sh scripts/build.sh debug|release
export JAVA_HOME="C:/Program Files/Android/Android Studio/jbr"
npx cap copy android >/dev/null && cd android && ./gradlew assemble$(echo $1 | sed 's/^d/D/;s/^r/R/') --console=plain -q 2>&1 | tail -20
