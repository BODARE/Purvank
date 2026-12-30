#!/bin/sh
# Builds public/download/Purvank-Setup.exe. For another address: windows/build.sh https://example.com/login
cd "$(dirname "$0")" && makensis -V2 ${1:+-DURL="$1"} purvank.nsi && ls -l ../public/download/Purvank-Setup.exe
