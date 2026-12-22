@echo off
setlocal
cd /d "%~dp0"
set "MAIL_MODE=sandbox"
set "MAIL_TO=demo@example.test"
set "MAIL_FROM=sender@example.test"
set "SMTP_PORT=1025"
set "PHARMAGUARD_MODE=demo"
call start.bat
endlocal
