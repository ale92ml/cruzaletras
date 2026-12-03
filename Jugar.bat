@echo off
chcp 65001 >nul
title CruzaLetras
cd /d "%~dp0"
node server.js
pause
