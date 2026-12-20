#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
. scripts/lib.sh
require_macos
inc=$(node_includes)
clang++ -std=c++17 -Wall -Wextra -Werror test/ShiftRouteTests.cpp -o build/ShiftRouteTests
build/ShiftRouteTests
clang++ -std=c++17 -O2 -fobjc-arc -mmacosx-version-min=14.0 -DNAPI_VERSION=8 \
  -I"$inc" -framework AppKit -framework QuartzCore -framework CoreGraphics \
  -Wl,-dead_strip test/NativeInputTests.mm -o build/NativeInputTests
build/NativeInputTests
swiftc -parse-as-library launcher/ProfilePlan.swift test/LaunchTests.swift -o build/LaunchTests
build/LaunchTests
swiftc -parse-as-library native/PanelLayout.swift test/PanelLayoutTests.swift -o build/PanelLayoutTests
build/PanelLayoutTests
swiftc -parse-as-library -import-objc-header native/PairReturn.h \
  native/PairGate.swift test/PairGateTests.swift -o build/PairGateTests
build/PairGateTests
