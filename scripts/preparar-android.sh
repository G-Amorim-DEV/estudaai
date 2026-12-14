#!/usr/bin/env bash
# Monta o projeto Android a partir do app em www/ (usado pelo GitHub Actions e no computador).
set -euo pipefail
cd "$(dirname "$0")/.."

# 1. Bibliotecas de leitura de PDF e Word
mkdir -p www/lib
cp node_modules/pdfjs-dist/build/pdf.min.mjs        www/lib/pdf.min.js
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs www/lib/pdf.worker.min.js
cp node_modules/mammoth/mammoth.browser.min.js      www/lib/mammoth.browser.min.js

# 2. Ícone do app
python3 scripts/icone.py
cp assets/icon-only.png www/icon.png

# 3. Projeto Android (Capacitor)
[ -d android ] || npx cap add android
npx capacitor-assets generate --android --iconBackgroundColor '#1f3a5f' --splashBackgroundColor '#1f3a5f'

# 4. Chave de assinatura fixa (para o APK novo instalar por cima do antigo)
base64 -d scripts/chave.b64 > android/app/estudaai.keystore
python3 scripts/ajustar-gradle.py

# 5. Copia o app para dentro do projeto Android
npx cap sync android
echo "Projeto Android pronto."
