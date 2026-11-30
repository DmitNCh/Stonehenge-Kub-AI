#!/usr/bin/env bash
echo "=== 1/2 Отправка в SourceCraft (tch1rckind) ==="
git push -u sourcecraft main
echo "=== 2/2 Отправка в GitHub (DmitNCh) ==="
git push -u origin main
echo "=== Готово! Код синхронизирован на обеих опорах. ==="
