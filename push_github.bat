@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================================
echo   CODE CLASH - GitHub へ変更を送信（Netlify自動更新用）
echo ========================================================
echo.

git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
  echo [エラー] まだ Git が初期化されていません。先に初回セットアップを行ってください。
  pause
  exit /b 1
)

git add -A
git status --short
echo.

set /p MSG="更新メモを入力（空欄のままEnterで自動日時）: "
if "%MSG%"=="" set MSG=Update CODE CLASH (%date% %time:~0,5%)

git commit -m "%MSG%"
if errorlevel 1 (
  echo.
  echo 変更がないか、コミット対象がありませんでした。そのまま push を試みます...
)

git push -u origin main
if errorlevel 1 (
  echo.
  echo [確認] GitHub リモートURLの初回登録がまだの場合は、先に以下を実行してください：
  echo   git remote add origin https://github.com/あなたのID/リポジトリ名.git
  echo   git push -u origin main
  pause
  exit /b 1
)

echo.
echo [完了] GitHub への送信が完了しました！
echo Netlify が自動的に検知し、1分ほどでいつもの固定URLが最新状態に更新されます。
pause
