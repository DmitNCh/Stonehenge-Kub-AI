@echo off
chcp 65001 >nul
title СТОУНХЕНДЖ КУБ-СЕТЬ СЕРВЕР ПК (© Чиркин Д.Н.)
start http://localhost:8080
python "%~dp0server_kub_pc.py"
pause
