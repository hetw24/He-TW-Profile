@echo off
chcp 65001 >nul
cd /d "%~dp0"
python "本机AI转发.py"
pause
