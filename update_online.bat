@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================================
echo   CODE CLASH - Netlify 本番固定URLへ直接ビルド＆上書き公開
echo   ※GitHub自動デプロイ連携後は push_github.bat の使用を推奨します
echo ========================================================
echo.

echo [1/2] 本番用ビルドを実行しています...
call npm.cmd run build
if errorlevel 1 (
  echo [エラー] ビルドに失敗しました。
  pause
  exit /b 1
)

echo.
echo [2/2] Netlify の固定URL（--prod）へ上書きデプロイしています...
call npx.cmd netlify-cli deploy --prod --dir=dist
if errorlevel 1 (
  echo [エラー] デプロイに失敗しました（初回は npx netlify-cli login が必要な場合があります）。
  pause
  exit /b 1
)

echo.
echo [完了] いつもの固定URLが最新バージョンに更新されました！
pause
