#!/usr/bin/env bash
echo "=== 1/2 Отправка в SourceCraft (РФ) ==="
git push -u sourcecraft main
echo "=== 2/2 Отправка в GitHub ==="
git push -u origin main
echo "=== Готово! Код синхронизирован на обеих платформах. ==="
