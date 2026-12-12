# Tuna app

A desktop app for macOS and Linux that shows a [Tuna](https://github.com/tunaverse/tuna) instance. On first launch it asks for the instance's address. The Instances menu switches between saved instances, adds one, or removes the current one. The View menu has Reload, Zoom In and Zoom Out, and on macOS Title Bar, which hides the title bar, shows only the window buttons, or shows it in full. Links open in the default browser.

## Installation

On macOS, download `Tuna.dmg` from the latest release. It is not signed with a Developer ID, so after installing run `xattr -dr com.apple.quarantine /Applications/Tuna.app`.

On Linux, download `Tuna-linux-x64.tar.gz` from the latest release, unpack it and run `Tuna`.

Built on Electron; its licence and Chromium's are in the download.
