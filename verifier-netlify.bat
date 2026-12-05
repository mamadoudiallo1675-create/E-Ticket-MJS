@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === E-Ticket : verification MongoDB Atlas et Netlify Database ===
where node >nul 2>nul || (echo Node.js est introuvable. Installez la version LTS : https://nodejs.org & pause & exit /b 1)
if not exist node_modules\mongodb (echo Installation des paquets... & call npm install --no-audit --no-fund)
if "%MONGODB_URI%"=="" set /p MONGODB_URI=Adresse MongoDB Atlas (mongodb+srv://...) : 
if "%MONGODB_DB%"=="" set MONGODB_DB=eticket
if "%NETLIFY_DB_URL%"=="" set /p NETLIFY_DB_URL=Adresse de la base Netlify Database (laisser vide pour passer) : 
echo.
call npm run verifier:netlify
echo.
pause
