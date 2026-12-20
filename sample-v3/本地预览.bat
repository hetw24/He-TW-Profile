@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 本地预览：http://localhost:8000/  （关掉这个窗口就停止）
start "" "http://localhost:8000/gallery/"
where python >nul 2>nul && (python -m http.server 8000 & goto :eof)
where py >nul 2>nul && (py -m http.server 8000 & goto :eof)
where npx >nul 2>nul && (npx --yes serve -l 8000 . & goto :eof)
echo 没找到 Python 或 Node，请先安装其中一个。
pause
