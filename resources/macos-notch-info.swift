// Prints one JSON line describing every screen's top inset and camera housing,
// then exits. The recording island reads it to grow out of the notch.
//
// Each entry: { id, notchWidth, notchHeight, menuBarHeight } in points, where
// id is the CGDirectDisplayID (Electron's Display.id on macOS). Screens without
// a notch report notchWidth 0.
import AppKit
import Foundation

var screens: [[String: Any]] = []

for screen in NSScreen.screens {
    let frame = screen.frame
    let id = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?
        .uint32Value ?? 0
    var notchWidth: CGFloat = 0
    var notchHeight: CGFloat = 0
    if #available(macOS 12.0, *) {
        notchHeight = screen.safeAreaInsets.top
        if notchHeight > 0,
            let left = screen.auxiliaryTopLeftArea,
            let right = screen.auxiliaryTopRightArea
        {
            notchWidth = max(0, frame.width - left.width - right.width)
        }
    }
    let menuBarHeight = max(0, frame.maxY - screen.visibleFrame.maxY)
    screens.append([
        "id": id,
        "notchWidth": Double(notchWidth),
        "notchHeight": Double(notchHeight),
        "menuBarHeight": Double(menuBarHeight),
    ])
}

if let data = try? JSONSerialization.data(withJSONObject: screens),
    let line = String(data: data, encoding: .utf8)
{
    print(line)
}
