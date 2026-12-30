#!/bin/zsh -f
# Run beside the matching Ask.swift and Health_Dashboard_Ask.html. No installation or web server.
set -eu
umask 077
cd -P -- "${0:A:h}"

export DEVELOPER_DIR=/Library/Developer/CommandLineTools
compiler="$DEVELOPER_DIR/usr/bin/swiftc"
sdk="$DEVELOPER_DIR/SDKs/MacOSX.sdk"
version=$(/usr/bin/sw_vers -productVersion)
if [[ ${version%%.*} -lt 26 || $(/usr/bin/uname -m) != arm64 || ! -x "$compiler" ||
      ! -d "$sdk/System/Library/Frameworks/FoundationModels.framework" ]]; then
    print -u2 "The Mac viewer needs Apple silicon, macOS 26 or later, and Command Line Tools 26 or later."
    print -u2 "You can also open Health_Dashboard_Ask.html directly in your browser."
    exit 1
fi
if [[ ! -f Ask.swift || ! -f Health_Dashboard_Ask.html ]]; then
    print -u2 "Keep Ask.swift, Open_Ask.command and Health_Dashboard_Ask.html in the same folder."
    exit 1
fi
if (( $# > 1 )) || [[ -n ${1:-} && $1 != --check ]]; then
    print -u2 "Usage: Open_Ask.command [--check]"
    exit 1
fi

# Cache SDK modules in the per-user temporary directory. Remove the executable on exit.
temp=$(/usr/bin/getconf DARWIN_USER_TEMP_DIR)
module_cache="${temp%/}/AWL-Ask-SwiftModules"
[[ -d "$temp" && -O "$temp" && ! -L "$module_cache" ]] || exit 1
/bin/mkdir -p "$module_cache"
[[ -O "$module_cache" && -d "$module_cache" ]] || exit 1
build=$(/usr/bin/mktemp -d "${temp%/}/AWL-Ask.XXXXXXXX")
trap '/bin/rm -rf -- "$build"' EXIT
print "Preparing the Mac viewer locally. The first launch may take a minute."
"$compiler" -swift-version 6 -parse-as-library -sdk "$sdk" -target arm64-apple-macosx26.0 \
    -module-cache-path "$module_cache" Ask.swift -o "$build/HealthDashboard"
"$build/HealthDashboard" "$@"
