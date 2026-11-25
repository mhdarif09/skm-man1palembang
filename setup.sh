#!/usr/bin/env bash
set -Eeuo pipefail

PROJECT="$HOME/Documents/skm-man1"

echo "=== SKM MAN 1 PALembang Setup ==="

command -v node >/dev/null || { echo "Node.js belum terinstall"; exit 1; }
command -v npm >/dev/null || { echo "npm belum tersedia"; exit 1; }

cd "$PROJECT"

if [ -f package.json ] || [ -d apps ]; then
  echo "Folder project sudah berisi file. Hentikan agar tidak menimpa."
  exit 1
fi

echo "Node: $(node -v)"
echo "NPM: $(npm -v)"

git init

mkdir -p apps/api/src apps/api/prisma apps/web packages/shared/src docs scripts

cat > package.json <<'JSON'
{
  "name": "skm-man1-palembang",
  "version": "1.0.0",
  "private": true,
  "workspaces": ["apps/web", "apps/api", "packages/shared"],
  "scripts": {
    "dev": "concurrently -n WEB,API -c green,blue \"npm run dev -w @skm/web\" \"npm run dev -w @skm/api\"",
    "dev:web": "npm run dev -w @skm/web",
    "dev:api": "npm run dev -w @skm/api",
    "build": "npm run build -w @skm/web",
    "lint": "npm run lint --workspaces --if-present",
    "format": "prettier --write ."
  },
  "devDependencies": {
    "concurrently": "^9.2.1",
    "prettier": "^3.6.2"
  }
}
JSON

cat > .gitignore <<'EOF'
node_modules/
dist/
.env
.env.*
!.env.example
*.log
coverage/
.DS_Store
