#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

WITH_REF_SKILLS=0
for arg in "$@"; do
  case "$arg" in
    --with-ref-skills) WITH_REF_SKILLS=1 ;;
    -h|--help)
      echo "Usage: ./setup.sh [--with-ref-skills]"
      echo "  Installs npm deps, checks Python audio deps, downloads Stockfish 19,"
      echo "  and regenerates SFX + beat-mapped studio music WAVs."
      exit 0
      ;;
  esac
done

echo "[setup] 1/5 Installing Node dependencies..."
if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi

echo "[setup] 2/5 Checking Python audio & imaging dependencies..."
MISSING_PY=()
for mod in numpy scipy soundfile librosa PIL edge_tts; do
  if ! python3 -c "import ${mod}" 2>/dev/null; then
    MISSING_PY+=("$mod")
  fi
done
if [ "${#MISSING_PY[@]}" -gt 0 ]; then
  echo "[setup] Installing missing Python modules: ${MISSING_PY[*]}"
  PKGS=()
  for m in "${MISSING_PY[@]}"; do
    if [ "$m" = "PIL" ]; then PKGS+=("pillow")
    elif [ "$m" = "edge_tts" ]; then PKGS+=("edge-tts")
    else PKGS+=("$m")
    fi
  done
  python3 -m pip install --quiet "${PKGS[@]}" || pip3 install --break-system-packages --quiet "${PKGS[@]}"
fi

echo "[setup] 3/5 Ensuring Stockfish 19 binary in bin/stockfish19..."
mkdir -p bin
if [ ! -x bin/stockfish19 ]; then
  ARCH="$(uname -m)"
  case "$ARCH" in
    x86_64|amd64)
      TAR_NAME="stockfish-linux-x86-64-universal.tar.gz"
      ;;
    aarch64|arm64)
      TAR_NAME="stockfish-linux-arm64-universal.tar.gz"
      ;;
    *)
      echo "[setup] Unsupported architecture for prebuilt Stockfish 19: $ARCH" >&2
      exit 1
      ;;
  esac
  DL_URL="https://github.com/official-stockfish/Stockfish/releases/download/sf_19/${TAR_NAME}"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  echo "[setup] Downloading ${DL_URL}..."
  curl -fsSL "$DL_URL" -o "${TMP_DIR}/${TAR_NAME}"
  tar -xzf "${TMP_DIR}/${TAR_NAME}" -C "$TMP_DIR"
  SF_BIN="$(find "$TMP_DIR" -type f -name 'stockfish*' ! -name '*.tar.gz' -perm -u+x | head -n 1 || true)"
  if [ -z "$SF_BIN" ]; then
    SF_BIN="$(find "$TMP_DIR" -type f -name 'stockfish*' ! -name '*.tar.gz' | head -n 1)"
  fi
  cp "$SF_BIN" bin/stockfish19
  chmod +x bin/stockfish19
fi
echo "[setup] Verifying Stockfish 19:"
./bin/stockfish19 <<< "uci" | head -n 3

echo "[setup] 4/5 Ensuring studio SFX & beat-mapped music WAVs..."
if [ ! -f assets/sfx_studio/glass_shatter.wav ] || [ ! -f assets/sfx_studio/combo_12.wav ] || [ ! -f assets/sfx_studio/promotion_chime.wav ] || [ ! -f assets/sfx_studio/clock_tick.wav ]; then
  python3 studio/audio/sfx_bank.py
fi
if [ ! -f assets/music/studio/fur_elise_edit.wav ] || [ ! -f assets/music/studio/vivaldi_winter_boss.wav ] || [ ! -f assets/music/studio/dark_phonk_pulse.wav ]; then
  python3 studio/audio/music_studio.py
fi
if [ ! -f assets/music/phonk/favela_bass_48s_scc.wav ]; then
  python3 studio/audio/arrange_phonk_edit.py
fi
if [ ! -f assets/music/phonk/drift_bullet_58s_scc.wav ]; then
  python3 studio/audio/arrange_bullet_edit.py
fi

if [ "$WITH_REF_SKILLS" -eq 1 ]; then
  echo "[setup] 5/5 Cloning optional external reference skills..."
  mkdir -p .agents/skills
  clone_if_missing() {
    local dir="$1"
    local url="$2"
    if [ ! -d ".agents/skills/${dir}" ]; then
      git clone --depth 1 "$url" ".agents/skills/${dir}"
    fi
  }
  clone_if_missing "ai-3d-animator-skill" "https://github.com/matinsizen/ai-3d-animator-skill.git"
  clone_if_missing "claude-animation-skills" "https://github.com/artemnovitckii/claude-animation-skills.git"
  clone_if_missing "gsap-skills" "https://github.com/greensock/gsap-skills.git"
  clone_if_missing "motionboard" "https://github.com/krisyangdev/motionboard.git"
  clone_if_missing "motionmaxxing" "https://github.com/Tejashmakwana/motionmaxxing.git"
  clone_if_missing "threejs-skills" "https://github.com/CloudAI-X/threejs-skills.git"
  clone_if_missing "viral-video-edit-skills" "https://github.com/BusyBee3333/viral-video-edit-skills.git"
else
  echo "[setup] 5/5 Skipping optional external reference skills (pass --with-ref-skills to clone them)."
fi

echo "[setup] Done! Chess Shorts Studio is ready."
