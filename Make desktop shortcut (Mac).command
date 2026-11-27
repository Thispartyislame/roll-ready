#!/bin/bash
# Roll Ready: double-click this file (on a Mac) to make a "Roll Ready" app on your desktop that opens
# the app from this folder, with no Terminal needed afterwards. Run "npm install" here once first.
# (If you installed Roll Ready from the .dmg, you don't need this.)
here="$(cd "$(dirname "$0")" && pwd)"
electron="$here/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
if [ ! -x "$electron" ]; then
  osascript -e 'display alert "Roll Ready isn'"'"'t set up in this folder yet." message "Open Terminal in this folder once and run: npm install. Then double-click this file again."'
  exit 1
fi
app="$HOME/Desktop/Roll Ready.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cat > "$app/Contents/MacOS/Roll Ready" <<SH
#!/bin/bash
exec "$electron" "$here"
SH
chmod +x "$app/Contents/MacOS/Roll Ready"
cat > "$app/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Roll Ready</string>
<key>CFBundleExecutable</key><string>Roll Ready</string>
<key>CFBundleIdentifier</key><string>com.rollready.launcher</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>icon.icns</string>
</dict></plist>
PL
# A Mac icon, made from build/icon.png with the tools every Mac has.
set="$(mktemp -d)/icon.iconset"; mkdir -p "$set"
for s in 16 32 128 256 512; do
  sips -z $s $s "$here/build/icon.png" --out "$set/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$here/build/icon.png" --out "$set/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$set" -o "$app/Contents/Resources/icon.icns" 2>/dev/null
touch "$app"
osascript -e 'display notification "There is a Roll Ready app on your desktop now. Drag it to the Dock to keep it there." with title "Roll Ready"'
