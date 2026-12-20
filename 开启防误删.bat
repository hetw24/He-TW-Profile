@echo off
chcp 65001 >nul
cd /d "%~dp0"
git config core.hooksPath .githooks
echo 已开启防误删博客保护（只需运行一次）。
pause
