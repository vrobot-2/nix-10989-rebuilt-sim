#!/bin/sh
# FRS Mods installer for Linux and macOS.
#   curl -fsSL https://raw.githubusercontent.com/vrobot-2/nix-10989-rebuilt-sim/master/desktop/install.sh | sh
# Downloads the newest desktop build from GitHub, unpacks it in your home folder and adds a "frs-mods" command.
# No sudo needed. Run it again any time to update. To remove: rm -rf ~/.local/share/frs-mods ~/.local/bin/frs-mods
set -eu

REPO="vrobot-2/nix-10989-rebuilt-sim"
DEST="${HOME}/.local/share/frs-mods"
BIN="${HOME}/.local/bin"

case "$(uname -s)" in
  Linux)  os=linux ;;
  Darwin) os=macos ;;
  *) echo "This installer is for Linux and macOS. On Windows use the PowerShell command from the site." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64)  arch=x64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) echo "Unsupported CPU: $(uname -m)" >&2; exit 1 ;;
esac
if [ "$os" = linux ] && [ "$arch" != x64 ]; then
  echo "Only 64-bit Intel/AMD Linux builds are published (this machine is $(uname -m))." >&2; exit 1
fi
name="frs-mods-desktop-${os}-${arch}.tar.gz"

command -v curl >/dev/null 2>&1 || { echo "curl is required." >&2; exit 1; }
command -v tar  >/dev/null 2>&1 || { echo "tar is required." >&2; exit 1; }

echo "Looking up the latest release..."
url="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases?per_page=15" \
  | grep -o "https://[^\"]*/${name}" | head -n 1 || true)"
[ -n "$url" ] || { echo "Could not find ${name} in the releases of ${REPO}." >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "Downloading ${name}..."
curl -fL --progress-bar -o "${tmp}/${name}" "$url"

mkdir -p "$DEST" "$BIN"
tar -xzf "${tmp}/${name}" -C "$DEST"
chmod +x "${DEST}/frs-mods"
ln -sf "${DEST}/frs-mods" "${BIN}/frs-mods"

if [ "$os" = macos ]; then
  # the build is not notarized; clear the download flag so it opens without the "damaged" prompt
  xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
else
  mkdir -p "${HOME}/.local/share/applications"
  cat > "${HOME}/.local/share/applications/frs-mods.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=FRS Mods
Comment=FRC REBUILT simulator with mods
Exec=${DEST}/frs-mods
Terminal=false
Categories=Game;
EOF
fi

echo
echo "Installed to ${DEST}"
echo "Start it with:  ${DEST}/frs-mods"
case ":${PATH}:" in *":${BIN}:"*) echo "or just:        frs-mods" ;; *) echo "Add ${BIN} to your PATH to start it with just: frs-mods" ;; esac
