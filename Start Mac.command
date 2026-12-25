#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then
  echo "Es fehlt das kostenlose Programm Node.js. Ich öffne die Download-Seite. Danach diese Datei erneut doppelklicken."
  open "https://nodejs.org/de/download"; read -r -p "Eingabetaste zum Schließen"; exit 1
fi
node server.mjs || read -r -p "Eingabetaste zum Schließen"
