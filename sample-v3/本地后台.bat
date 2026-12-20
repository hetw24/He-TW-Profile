@echo off
chcp 65001 >nul
cd /d "%~dp0"
git -C .. config core.hooksPath .githooks >nul 2>nul
echo 作品后台：http://127.0.0.1:8001/admin/  （关掉这个窗口就停止）
where python >nul 2>nul && (python "本地后台.py" & goto :eof)
where py >nul 2>nul && (py "本地后台.py" & goto :eof)
echo 没找到 Python，请先安装 Python 3（https://www.python.org/downloads/），安装时勾选 Add to PATH。
pause
